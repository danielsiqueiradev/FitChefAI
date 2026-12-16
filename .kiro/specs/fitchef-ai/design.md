# Design Document

## Overview

O FitChef AI usa um app React Native (Expo) com TypeScript e NativeWind, e o Supabase como backend (PostgreSQL, Auth, RLS e Edge Functions). O app grava despensa e perfil direto no banco, protegido por RLS. A geração de receitas passa pela Edge Function `fitchef-generate-recipes`. A baixa de estoque roda numa função PostgreSQL transacional.

Decisões principais:
- **Validação determinística depois do LLM.** O LLM não é confiável para garantir restrições, então a Edge Function valida cada Recipe contra a Pantry e as Restrictions e descarta as que violam regras. Isso transforma os requisitos 3 e 4 em lógica pura e testável.
- **Lógica pura isolada.** Validação, ordenação, filtros e cálculo de consumo ficam em módulos TypeScript sem I/O, testados com property-based tests.
- **Baixa de estoque em SQL.** A função `consume_recipe` roda numa única transação e usa `SELECT ... FOR UPDATE` para evitar corrida. Um modelo de referência em TypeScript (`computeConsumption`) define o comportamento esperado e é comparado ao SQL em teste de integração.
- **Sem conversão de unidades.** O ingrediente da Recipe usa a unidade do Pantry_Item. A validação rejeita Recipes com unidade divergente.
- **Arquivamento por coluna.** A migração adiciona `archived_at` em `pantry_items`. Active_Pantry_Items são os que têm `quantity > 0` e `archived_at IS NULL`.

## Architecture

```mermaid
flowchart LR
  App[FitChef_App<br/>Expo + NativeWind] -->|CRUD + RLS| DB[(PostgreSQL)]
  App -->|POST /fitchef-generate-recipes| EF[Edge Function<br/>Recipe_Generator]
  EF -->|lê perfil e despensa| DB
  EF -->|Structured Outputs, temp 0.0| LLM[LLM]
  EF -->|valida e filtra| EF
  App -->|rpc consume_recipe| FN[consume_recipe<br/>transação]
  FN --> DB
```

```mermaid
sequenceDiagram
  participant U as Usuário
  participant A as App
  participant E as Edge Function
  participant L as LLM
  participant D as Database
  U->>A: Pede receitas (meal_type, almost_mode)
  A->>E: POST com JWT
  E->>D: Carrega perfil e Active_Pantry_Items
  alt despensa vazia
    E-->>A: { recipes: [], reason: "empty_pantry" }
  else
    E->>L: Prompt + schema, temperature 0.0
    L-->>E: JSON
    E->>E: Valida schema, estoque, restrições, 80%
    E->>D: Salva Recipes aceitas em generated_recipes
    E-->>A: Recipes
  end
  U->>A: "Fiz essa receita"
  A->>D: rpc consume_recipe(recipe_id)
  D-->>A: estoque atualizado ou erro
```

Estrutura de pastas:

```
app/                          # telas Expo Router
src/domain/                   # lógica pura do app (validação, ordenação, near-expiry)
src/services/                 # acesso ao Supabase
supabase/migrations/          # SQL (tabelas, RLS, archived_at, consume_recipe)
supabase/functions/fitchef-generate-recipes/
supabase/functions/_shared/   # recipe-schema, recipe-filter, consumption (lógica pura)
```

## Components and Interfaces

### Validação de despensa e perfil (`src/domain`)

```ts
type Unit = 'g' | 'kg' | 'ml' | 'l' | 'un' | 'colher' | 'xícara';
type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

validatePantryInput(input: unknown): ValidationResult<PantryItemInput>;
validateProfileInput(input: unknown): ValidationResult<NutritionProfileInput>;
sortPantry(items: PantryItem[]): PantryItem[];            // expires_at asc, nulos ao final
isNearExpiry(expiresAt: string | null, today: Date): boolean; // 0..3 dias; vencidos também destacados
```

Itens já vencidos (`expires_at` anterior a hoje) também retornam `true` em `isNearExpiry`, pois exigem prioridade máxima.

### Recipe_Generator (`supabase/functions`)

Requisição:

```ts
interface GenerateRequest { meal_type: MealType; almost_mode?: boolean }
```

Resposta:

```ts
interface GenerateResponse {
  recipes: Recipe[];
  reason?: 'empty_pantry';
}
interface ErrorResponse { error: { code: 'unauthorized' | 'invalid_llm_output' | 'llm_unavailable'; message: string } }
```

Funções puras em `_shared`:

```ts
parseRecipes(raw: unknown): ValidationResult<Recipe[]>;   // Recipe_Schema
filterRecipes(recipes: Recipe[], ctx: {
  pantry: PantryItem[]; restrictions: string[]; almostMode: boolean;
}): Recipe[];
buildPrompt(ctx): { system: string; user: string };       // inclui Near_Expiry_Items e Restrictions
```

Regras de `filterRecipes` para cada Recipe:
1. Cada ingrediente é Basic_Staple, ou tem `in_stock: true` com `pantry_item_id` de um Active_Pantry_Item na mesma unidade e quantidade menor ou igual ao estoque.
2. Fora do Almost_Mode, nenhum ingrediente pode ter `in_stock: false`.
3. Com Almost_Mode, a proporção de ingredientes não básicos com `in_stock: true` deve ser maior ou igual a 0,8, e `in_stock: false` exige `pantry_item_id: null`.
4. Nenhum ingrediente, em estoque ou não, casa com uma Restriction. A comparação normaliza caixa e acentos e testa se o nome contém o termo da restrição.

### Consumption_Service

```sql
create function consume_recipe(p_recipe_id uuid) returns jsonb
language plpgsql security invoker;
```

Passos: verificar `auth.uid()`; carregar a Recipe do usuário; rejeitar se `cooked_at` já existe; bloquear os Pantry_Items envolvidos com `FOR UPDATE`; se algum estoque for insuficiente, levantar exceção `insufficient_stock`; subtrair; zerar e preencher `archived_at` quando o resultado for menor ou igual a zero; preencher `cooked_at`; retornar os itens atualizados e os macros. Por ser `security invoker`, a RLS continua valendo.

Modelo de referência em TypeScript:

```ts
computeConsumption(pantry: PantryItem[], ingredients: RecipeIngredient[]):
  { ok: true; pantry: PantryItem[] } | { ok: false; error: 'insufficient_stock' };
```

### Telas do app

Despensa (lista, formulário, destaque de vencimento), Perfil Nutricional, Gerar Receitas (seletor de Meal_Type, toggle Almost_Mode, cartões de Recipe com botão "Fiz essa receita") e Resumo de consumo.

## Data Models

As tabelas `user_nutrition_profiles`, `pantry_items` e `generated_recipes` seguem o SQL fornecido. Alterações:

```sql
alter table pantry_items add column archived_at timestamptz;
alter table pantry_items add constraint pantry_items_unit_check
  check (unit in ('g','kg','ml','l','un','colher','xícara'));
alter table generated_recipes add constraint meal_type_check
  check (meal_type in ('café da manhã','almoço','lanche','jantar','pré-treino','pós-treino'));
```

As políticas `FOR ALL USING (auth.uid() = user_id)` ganham `WITH CHECK (auth.uid() = user_id)` para impedir inserção em nome de outro usuário.

Recipe (JSON retornado e gravado em `generated_recipes`):

```ts
interface Recipe {
  title: string;
  prep_time_minutes: number;                 // inteiro > 0
  difficulty: 'easy' | 'medium' | 'hard';
  priority_reason: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  macros: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }; // >= 0
}
interface RecipeIngredient {
  name: string;
  pantry_item_id: string | null;
  in_stock: boolean;
  quantity: number;                          // > 0
  unit: Unit;
  is_staple?: boolean;                       // água, sal, pimenta, azeite/óleo
}
```

`ingredients_used` guarda `ingredients`, `instructions` guarda `instructions` e `macros` guarda `macros`. Os campos `title`, `meal_type` e `prep_time_minutes` ficam nas colunas próprias.

## Error Handling

| Situação | Tratamento |
|---|---|
| Sem JWT ou JWT inválido | Edge Function responde 401 `unauthorized`; `consume_recipe` levanta exceção |
| Despensa vazia | 200 com `recipes: []` e `reason: 'empty_pantry'`, sem chamar o LLM |
| LLM retorna JSON fora do schema | 502 `invalid_llm_output`, sem Recipes |
| LLM indisponível ou timeout | 503 `llm_unavailable`; o app oferece tentar de novo |
| Todas as Recipes descartadas pelos filtros | 200 com `recipes: []`; o app sugere ativar o Almost_Mode ou cadastrar mais itens |
| Estoque insuficiente na baixa | Transação desfeita, erro `insufficient_stock` com o nome do item |
| Receita já cozinhada | Erro `already_cooked`, estoque inalterado |
| Receita de outro usuário | RLS oculta a linha; a função retorna `recipe_not_found` |
| Entrada inválida em formulários | Mensagens de validação no app, sem chamada ao banco |

## Testing Strategy

Biblioteca: **Vitest** com **fast-check** para property-based tests, no mínimo 100 iterações por propriedade. Cada teste leva o comentário `Feature: fitchef-ai, Property N: <texto>`.

- **Property-based tests** (lógica pura): validação de despensa e perfil, ordenação, near-expiry, schema de Recipe, filtros de estoque, restrições, limiar de 80% e cálculo de consumo.
- **Testes de exemplo:** payload ao LLM com `temperature: 0.0` e Structured Outputs; prompt contém Near_Expiry_Items; erros 401 sem JWT; telas principais com React Native Testing Library.
- **Casos de borda:** despensa vazia sem chamada ao LLM; JSON inválido do LLM; receita já cozinhada.
- **Integração (Supabase local):** CRUD de despensa e perfil; atomicidade de `consume_recipe` com falha forçada no meio; comparação do SQL com `computeConsumption` em cenários gerados; isolamento entre dois usuários.
- **Smoke:** RLS habilitada nas três tabelas, consultada em `pg_class`.

## Correctness Properties

*Uma propriedade é uma característica que deve valer em todas as execuções válidas do sistema. Ela liga a especificação legível a garantias verificáveis por máquina.*

### Property 1: Validação de item da despensa

*For any* entrada de item da despensa, `validatePantryInput` aceita a entrada se e somente se o nome não é vazio, a quantidade é maior ou igual a zero e a unidade é uma Supported_Unit.

**Validates: Requirements 1.1, 1.3**

### Property 2: Ordenação da despensa

*For any* lista de Active_Pantry_Items, `sortPantry` devolve uma permutação da lista em que os itens com `expires_at` aparecem em ordem crescente e os itens sem `expires_at` aparecem depois de todos os demais.

**Validates: Requirements 1.6**

### Property 3: Destaque de vencimento próximo

*For any* data de validade e data de referência, `isNearExpiry` retorna verdadeiro se e somente se a validade é menor ou igual a 3 dias após a data de referência.

**Validates: Requirements 1.7**

### Property 4: Validação do perfil nutricional

*For any* entrada de perfil, `validateProfileInput` aceita a entrada se e somente se o objetivo é `cutting`, `bulking` ou `maintenance` e todas as metas numéricas são maiores ou iguais a zero.

**Validates: Requirements 2.2, 2.3**

### Property 5: Conformidade com o Recipe_Schema

*For any* valor JSON, `parseRecipes` aceita o valor se e somente se cada Recipe contém todos os campos obrigatórios com os tipos corretos, `macros` com os quatro campos numéricos não negativos e, em cada ingrediente, `in_stock: false` implica `pantry_item_id: null` e `in_stock: true` implica `pantry_item_id` não nulo.

**Validates: Requirements 3.1, 3.2, 3.3, 4.2, 4.3**

### Property 6: Recipes aceitas respeitam o estoque

*For any* despensa e conjunto de Recipes, toda Recipe retornada por `filterRecipes` tem cada ingrediente não básico em estoque referenciando um Active_Pantry_Item existente, com a mesma unidade e quantidade menor ou igual à disponível. Fora do Almost_Mode, nenhum ingrediente tem `in_stock: false`.

**Validates: Requirements 3.4, 3.5, 3.7**

### Property 7: Recipes aceitas respeitam as restrições

*For any* lista de Restrictions e conjunto de Recipes, nenhuma Recipe retornada por `filterRecipes` contém um ingrediente, em estoque ou ausente, que casa com uma Restriction.

**Validates: Requirements 3.6, 4.5**

### Property 8: Limiar de 80% no Almost_Mode

*For any* Recipe avaliada com Almost_Mode ativo, e supondo que ela passa nas demais regras, `filterRecipes` a aceita se e somente se a proporção de ingredientes não básicos com `in_stock: true` é maior ou igual a 0,8.

**Validates: Requirements 4.1, 4.4**

### Property 9: Baixa de estoque correta

*For any* despensa e Recipe com estoque suficiente, `computeConsumption` produz, para cada Pantry_Item usado, quantidade igual à anterior menos a usada. Quando o resultado é menor ou igual a zero, a quantidade é zero e o item é marcado como arquivado. Itens não usados e ingredientes com `in_stock: false` não alteram a despensa.

**Validates: Requirements 5.1, 5.4, 5.8**

### Property 10: Estoque insuficiente não altera nada

*For any* despensa e Recipe em que algum ingrediente excede o estoque, `computeConsumption` retorna `insufficient_stock` e nenhum Pantry_Item é modificado.

**Validates: Requirements 5.5**
