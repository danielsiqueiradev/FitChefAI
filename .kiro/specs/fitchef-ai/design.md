# Design Document

## Overview

O FitChef AI usa um app React Native (Expo) com TypeScript e NativeWind, e o Supabase como backend (PostgreSQL, Auth, RLS e Edge Functions). O app grava despensa e perfil direto no banco, protegido por RLS. A geração de receitas passa pela Edge Function `fitchef-generate-recipes`. A baixa de estoque roda numa função PostgreSQL transacional.

Decisões principais:
- **Validação determinística depois do LLM.** O LLM não é confiável para garantir restrições, então a Edge Function valida cada Recipe contra a Pantry e as Restrictions e descarta as que violam regras. Isso transforma os requisitos 3 e 4 em lógica pura e testável.
- **Lógica pura isolada.** Validação, ordenação, filtros e cálculo de consumo ficam em módulos TypeScript sem I/O, testados com property-based tests.
- **Baixa de estoque em SQL.** A função `consume_recipe` roda numa única transação e usa `SELECT ... FOR UPDATE` para evitar corrida. Um modelo de referência em TypeScript (`computeConsumption`) define o comportamento esperado e é comparado ao SQL em teste de integração.
- **Small_Unit no prompt e conversão na volta.** O LLM recebe a despensa em `g` e `ml` (`toSmallUnits`), então responde com números inteiros como 150 g. `normalizeUnits` converte a resposta para a unidade do Pantry_Item (`g`↔`kg`, `ml`↔`l`) antes do filtro de estoque. A validação rejeita outras unidades divergentes. O banco e o `consume_recipe` não mudam.
- **Porções conferidas no servidor.** O prompt traz as Portion_Rules, mas o LLM não é confiável para cumpri-las. Um filtro puro (`filterByPortion`) descarta Recipes com frações ou com Portion_Amount fora das faixas por categoria. Como no resto do filtro, o servidor descarta a Recipe e não corrige a quantidade.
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
  reason?: 'empty_pantry' | 'no_expiring' | 'insufficient_portion_stock';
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

### Regras de porcionamento (`_shared/portion-rules.ts`)

Módulo puro, usado pela Edge Function depois de `parseRecipes` e antes de `normalizeUnits`. Nesse ponto as quantidades ainda estão na Small_Unit que o LLM recebeu.

```ts
type PortionCategory = 'protein' | 'egg' | 'carb_dry' | 'carb_cooked' | 'liquid' | 'seasoning' | 'other';

/** Mínimo em g ou ml para qualquer ingrediente que não seja Seasoning_Ingredient. */
const MINIMUM_AMOUNT = 5;

const PORTION_RANGES = {
  protein:     { unit: 'g',  min: 120, max: 200 },
  carb_dry:    { unit: 'g',  min: 30,  max: 50 },
  carb_cooked: { unit: 'g',  min: 100, max: 150 },
  liquid:      { unit: 'ml', min: 50,  max: null },   // aceita g também (iogurte)
  egg:         { unit: 'un', min: 1,   max: null },   // inteiro, mínimo na receita inteira
};

portionCategory(name: string): PortionCategory;
toSmallUnits<T extends { quantity: number; unit: Unit }>(items: T[]): T[];   // unit-normalize.ts
portionViolations(recipe: Recipe, servings: number): string[];              // vazio = aceita
filterByPortion(recipes: Recipe[], servings: number): { accepted: Recipe[]; rejectedByPortion: number };
insufficientForPortion(pantry: PromptPantryItem[], servings: number): Set<string>; // ids
portionRules(): string[];                                                    // linhas do prompt
```

Classificação por termos no nome normalizado (sem acentos, em minúsculas, por palavra inteira ou prefixo):
- `egg`: ovo, ovos, clara, claras.
- `carb_cooked`: nome com "cozido"/"cozida", batata, batata-doce, mandioca, inhame. Essa checagem vem antes de `carb_dry`.
- `carb_dry`: arroz, macarrao, massa, espaguete, penne, aveia, quinoa, cuscuz.
- `protein`: frango, peito, coxa, sobrecoxa, carne, patinho, alcatra, acem, musculo, file, porco, lombo, peixe, tilapia, salmao, atum, sardinha, camarao, peru.
- `liquid`: leite, iogurte, kefir, bebida vegetal.
- `seasoning`: alho, ervas (salsa, cebolinha, coentro, manjericao, oregano, alecrim, tomilho), especiarias (cominho, paprica, curcuma, acafrao, canela, noz-moscada, gengibre em po, colorau), molho de soja/shoyu, vinagre, mostarda, fermento, bicarbonato, essencia, adocante, limao (raspas ou suco).
- Os Basic_Staples (água, sal, pimenta, azeite/óleo) são sempre `seasoning`, para o Minimum_Amount não barrar "2 g de sal".
- `seasoning` é checado primeiro, para "alho" não cair em outra categoria.

Regras de `portionViolations` para cada ingrediente, incluindo os de categoria `other`:
1. Em `g`, `ml` ou `un`, a quantidade precisa passar em `Number.isInteger(quantity)` (Req. 7.5, 7.17). Em `un`, "0.5 un" de qualquer ingrediente é recusado. Basic_Staples ficam fora dessa regra. Ovo exige inteiro maior ou igual a 1 (Req. 7.7).
2. Em `g` ou `ml`, um ingrediente que não é `seasoning` precisa de `quantity >= MINIMUM_AMOUNT` (5). Isso barra "2 g de frango" ou "3 ml de leite", mas aceita "3 g de alho" (Req. 7.16, 7.17).
3. Portion_Amount = `quantity / servings`. Em `protein`, `carb_dry`, `carb_cooked` e `liquid`, ele deve estar na faixa da categoria quando a unidade é a da faixa (`liquid` também aceita `g`). Em outras unidades a faixa não se aplica (Req. 7.15).
4. Ingrediente ausente (Almost_Mode) passa pelas mesmas regras: a quantidade a comprar também deve ser uma porção real.

O servidor não sabe se o arroz cadastrado é cru ou cozido. Ele usa a faixa seca, a menos que o nome diga "cozido". Por isso o prompt pede para o LLM tratar o item como cru quando o nome não indicar o estado.

`insufficientForPortion` marca no prompt os itens cuja quantidade em Small_Unit é menor que `min × servings` da categoria. A linha do item ganha "| insuficiente para ingrediente principal" (Req. 7.11).

Ordem no handler:

```
parseRecipes → filterByPortion(servings) → normalizeUnits → filterRecipes → withoutDietTerms → withinPrepTime → filterByMode
```

Se `accepted` termina vazio e `rejectedByPortion > 0`, a resposta é `{ recipes: [], reason: 'insufficient_portion_stock' }` (Req. 7.12). Fecha Macro usa 1 porção. Se o alvo de proteína for muito baixo, as faixas podem descartar todas as Recipes, e o motivo devolvido é esse mesmo.

Default_Servings: `DEFAULT_AI_PREFERENCES.servings` passa de 2 para 1 (Req. 7.3). Quem já salvou preferências mantém o valor salvo.

### Limite de uso da IA (AI_Quota_Guard)

O limite é contado no servidor. Assim, o usuário não consegue burlá-lo pelo app. A contagem fica numa tabela que o usuário só pode ler. As Edge Functions reservam a AI_Call com o cliente `service_role` antes de chamar o LLM.

```mermaid
sequenceDiagram
  participant A as App
  participant E as Edge Function
  participant D as Database
  participant L as LLM
  A->>E: POST (JWT)
  E->>E: valida pedido, carrega dados
  alt sem chamada ao LLM (vazia, no_expiring, no_candidates)
    E-->>A: 200 sem gastar cota
  else
    E->>D: rpc reserve_ai_call(user, 20, 10, is_admin)
    alt recusado
      E-->>A: 429 quota_exceeded | cooldown
    else
      E->>L: chamada (com novas tentativas e modelos reserva)
      alt llm_unavailable
        E->>D: rpc refund_ai_call(user, day)
        E-->>A: 503
      else
        E-->>A: 200
      end
    end
  end
```

Migração aditiva `20250101000009_create_ai_usage.sql`:

```sql
create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  calls int not null default 0 check (calls >= 0),
  last_call_at timestamptz,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
create policy "Users read own ai usage" on public.ai_usage
  for select using (auth.uid() = user_id);           -- sem políticas de escrita
```

Funções SQL `security invoker`. O `EXECUTE` é revogado de `public`, `anon` e `authenticated` e concedido só a `service_role`:
- `reserve_ai_call(p_user uuid, p_limit int, p_cooldown_s int, p_exempt bool) returns jsonb`. Calcula `v_day := (now() at time zone 'America/Sao_Paulo')::date` e faz `insert ... on conflict (user_id, day) do update`. A linha fica bloqueada durante a operação. Recusa com `cooldown` quando `now() - last_call_at < p_cooldown_s`. Recusa com `quota_exceeded` quando `not p_exempt and calls >= p_limit`. Quando aceita, incrementa `calls` e grava `last_call_at`. Devolve `{ ok, reason?, day, used, limit, remaining, retry_after_s?, resets_at }`.
- `refund_ai_call(p_user uuid, p_day date)`. Faz `calls = greatest(calls - 1, 0)` e não mexe em `last_call_at`, então o Cooldown continua valendo.

Lógica pura em `_shared/ai-quota.ts`, que serve de modelo de referência do SQL e é usada pelo app para o texto:

```ts
const AI_DAILY_LIMIT = 20;
const AI_COOLDOWN_S = 10;
const PROMPT_PANTRY_CAP = 80;
type QuotaState = { calls: number; lastCallAt: number | null };       // ms
type QuotaDecision = { ok: true; state: QuotaState } | { ok: false; reason: 'quota_exceeded' | 'cooldown'; retryAfterS?: number };
quotaDecision(state: QuotaState, now: number, opts: { limit: number; cooldownS: number; exempt: boolean }): QuotaDecision;
refund(state: QuotaState): QuotaState;
quotaDay(now: Date): string;                       // AAAA-MM-DD em America/Sao_Paulo
capPantryForPrompt<T extends { expires_at: string | null }>(items: T[], today: Date, cap?: number): T[];
remainingLabel(used: number, limit: number): string;   // "17 de 20 gerações hoje"
```

Integração nos handlers. As dependências ganham `reserveAiCall(userId)` e `refundAiCall(userId, day)`:
- O `Recipe_Generator` reserva depois dos atalhos `empty_pantry` e `no_expiring` e logo antes de `deps.callLlm`. O `Substitution_Service` reserva depois do atalho `no_candidates`.
- `callLlmJson` já faz as novas tentativas e usa os modelos reserva internamente. Por isso há uma única reserva por pedido (Req. 8.6).
- Quando o erro é `llm_unavailable`, a função chama `refundAiCall`. Uma falha ao devolver é só registrada em log. Quando o erro é `invalid_llm_output`, a AI_Call não é devolvida, porque os tokens foram gastos.
- Uma falha ao reservar (erro do banco) responde 503 `quota_unavailable`, sem chamar o LLM. O servidor recusa, para que um erro do banco não libere chamadas sem limite.
- O Admin_User é identificado por uma consulta a `app_admins` com o cliente `service_role`.

Teto de tokens: `buildLlmRequestBody` ganha `max_tokens` (8192 para receitas, 2048 para trocas). Se a resposta for cortada, o JSON fica inválido e cai em `invalid_llm_output`. `capPantryForPrompt` limita a despensa enviada a 80 itens, com os Near_Expiry_Items primeiro e depois os demais por validade. O filtro de estoque continua usando a despensa inteira.

App: `getAiUsageToday()` lê a linha de hoje em `ai_usage` (a RLS deixa ler só a própria) e mostra "N de 20 gerações hoje" no painel de gerar. Os códigos 429 viram mensagens. `quota_exceeded` mostra "Você usou as 20 gerações de hoje. Volta à meia-noite." `cooldown` desabilita o botão com uma contagem regressiva.

### Avisos em pop-up (Notice_Dialog)

Hoje cada tela mostra erros em texto solto (`resultMessage` em `recipes.tsx`, `CookButton`, `ShoppingButton`, `RatingBox`). Esses textos passam para um catálogo único e um pop-up único. As confirmações de sucesso e a validação de formulário continuam na tela (Req. 9.10, 9.11).

Lógica pura em `src/domain/notices.ts`:

```ts
type NoticeSource = 'generate' | 'substitute' | 'consume' | 'shopping' | 'rating';
type NoticeAction =
  | { kind: 'navigate'; label: string; href: string; params?: Record<string, string> }
  | { kind: 'retry'; label: string }
  | { kind: 'signOut'; label: string }
  | { kind: 'enableAlmostMode'; label: string }
  | { kind: 'showSaved'; label: string };
interface Notice { tone: 'error' | 'warn'; title: string; body: string; action?: NoticeAction }

noticeFor(source: NoticeSource, code: string, ctx?: { item?: string; used?: number; limit?: number;
  resetsAt?: string; retryAfterS?: number; mode?: GenerationModeId; craving?: string | null; almostMode?: boolean },
  now?: Date): Notice;                              // código fora do catálogo → genérico + retry
quotaNotice(used: number, limit: number, resetsAt: string, now: Date): Notice;
untilReset(resetsAt: string, now: Date): string;    // "5 h 12 min", "menos de 1 min"
```

Notice_Catalog (resumo; os textos dos modos e do desejo vêm de `resultMessage`, que passa a devolver `Notice | null`):

| Código | Tom | Título | Ação |
|---|---|---|---|
| `quota_exceeded` | warn | Limite diário atingido | Ver receitas salvas |
| `cooldown` | warn | Calma, chef | Tentar de novo (habilitado depois de `retryAfterS`) |
| `quota_unavailable` | error | Não foi possível checar seu limite | Tentar de novo |
| `llm_unavailable` | error | IA indisponível | Tentar de novo |
| `invalid_llm_output` | error | A IA se confundiu | Tentar de novo |
| `unauthorized` | error | Sessão expirada | Entrar novamente |
| `network` | error | Sem conexão | Tentar de novo |
| `not_found` / `recipe_not_found` | error | Receita não encontrada | — |
| `insufficient_stock` | error | Estoque insuficiente (cita o item) | Abrir despensa |
| `already_cooked` | warn | Receita já feita | — |
| `empty_pantry` | warn | Despensa vazia | Cadastrar itens |
| `no_expiring` | warn | Nada vencendo | Abrir despensa |
| `insufficient_portion_stock` | warn | Estoque curto para uma porção real | Ativar Modo Quase |
| `no_recipes` | warn | Nenhuma receita passou (texto por modo ou desejo) | Ativar Modo Quase, quando desligado |
| `no_candidates` | warn | Nada para trocar | Abrir despensa |

Texto do limite: "Você usou 20 de 20 gerações de hoje. O limite volta em 5 h 12 min (meia-noite, horário de Brasília). Enquanto isso, suas receitas salvas continuam disponíveis."

O código `network` é deduzido no app. O serviço marca assim o erro do `functions.invoke` sem `context` (falha de fetch). Os serviços `generateRecipes`, `suggestSubstitutes`, `consumeRecipe` e os da lista de compras passam a devolver `code` dentro do tipo de cada um. Os campos extras (`used`, `limit`, `resets_at`, `retry_after_s`) são lidos do corpo da resposta 429.

Componente `src/components/NoticeDialog.tsx` e hook `useNotice()`:
- `useNotice()` devolve `{ notice, show(n), close() }`. Chamar `show` com o pop-up aberto troca o conteúdo (Req. 9.9).
- O componente usa `Modal` transparente, com `onRequestClose` (voltar no Android) e `Pressable` no fundo. Na web, fecha com Esc por um listener de `keydown`. Todas essas saídas chamam `close()` sem executar a ação (Req. 9.7).
- A caixa tem `accessibilityViewIsModal`, o título tem `accessibilityRole="header"` e a mensagem tem `accessibilityLiveRegion="assertive"` (Req. 9.8).
- O visual segue o tema: borda `danger` ou `warn`, ícone, botão primário `mint` para a ação e "Entendi" com borda.
- O hook recebe os handlers das ações da tela: `retry` refaz a última operação, `signOut` chama `signOut()` e abre `/login`, `navigate` usa o router, `enableAlmostMode` liga o toggle e `showSaved` aplica o filtro "Salvas".

Botão de gerar: com `remaining === 0` e usuário que não é admin, o botão fica desabilitado com o texto "Limite de hoje atingido" (Req. 9.13). O app sabe se o usuário é admin pela mesma consulta já usada na tela de admin.

### Uso do Gemini e alerta por email

O plano gratuito do Gemini não informa por API quanto da cota resta. Não há endpoint nem cabeçalho de resposta com esse dado para chaves do AI Studio ([fórum do Google AI](https://discuss.ai.google.dev/t/official-way-to-check-own-usage-limits-gemini-subscription-ai-studio-api-key-for-a-read-only-widget/206986/1)). Os limites do plano gratuito valem por projeto e por modelo, e as requisições por dia zeram à meia-noite do Pacífico ([Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)). Por isso o app conta o próprio uso, e o Admin_User informa o limite diário de cada modelo, copiado do AI Studio.

```mermaid
flowchart LR
  EF[Edge Functions] -->|cada tentativa HTTP| C[LLM_Client]
  C -->|onAttempt| R[recordUsage]
  R -->|service_role| T[(llm_usage_events)]
  R --> A{Usage_Alerter}
  A -->|"insert ... on conflict do nothing"| AL[(llm_usage_alerts)]
  A -->|se inseriu| M[Resend API]
  ADM[Tela admin-ai] -->|action: usage| F[admin-llm-config]
  F --> T
```

Migração aditiva `20250101000010_create_llm_usage.sql`:

```sql
create table public.llm_usage_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  provider_day date not null,               -- America/Los_Angeles
  model text not null,
  source text not null check (source in ('generate', 'substitute', 'admin_test', 'vision')),
  http_status int,                          -- null = falha de rede/timeout
  prompt_tokens int, completion_tokens int, total_tokens int
);
create index on public.llm_usage_events (provider_day, model);
create table public.llm_usage_alerts (
  provider_day date not null, model text not null,
  kind text not null check (kind in ('low', 'exhausted')),
  sent_at timestamptz not null default now(),
  primary key (provider_day, model, kind)
);
alter table public.llm_usage_events enable row level security;   -- sem políticas: só service_role
alter table public.llm_usage_alerts enable row level security;
revoke all on public.llm_usage_events, public.llm_usage_alerts from anon, authenticated;
alter table public.llm_settings
  add column if not exists model_daily_limits jsonb not null default '{}'::jsonb,  -- { "gemini-3.5-flash-lite": 1000 }
  add column if not exists alert_email text default 'siqdaniel@gmail.com';
```

Lógica pura em `_shared/llm-usage.ts`:

```ts
const LOW_QUOTA_RATIO = 0.1;
providerDay(now: Date): string;                                   // AAAA-MM-DD em America/Los_Angeles (Intl)
providerResetAt(now: Date): Date;                                 // próxima meia-noite de Los Angeles
readUsage(body: unknown): { prompt: number | null; completion: number | null; total: number | null };
summarizeUsage(events: UsageEvent[], limits: Record<string, number>, day: string): ModelUsage[];
  // por modelo: requests, prompt/completion tokens, limit | null, remaining | null, remainingPct | null
validateDailyLimit(v: unknown): ValidationResult<number>;         // inteiro 1..1_000_000
alertDecision(u: { used: number; limit: number | null; status: number | null; sent: Set<'low' | 'exhausted'> }):
  'low' | 'exhausted' | null;                                     // 429 → exhausted; restante <= 10% → low
alertEmail(kind, model, used, limit, resetAt: Date): { subject: string; text: string; html: string };
```

Integração:
- `callLlmJson` ganha o parâmetro opcional `onAttempt(event)`, chamado em cada tentativa HTTP: sucesso, erro HTTP e falha de rede (com `http_status` nulo). O `usage` é lido do corpo nas respostas 200. `onAttempt` roda em `try/catch` e não bloqueia a resposta: as Edge Functions o passam para `EdgeRuntime.waitUntil` (Req. 10.3).
- `recordUsage(event)` faz três passos:
  1. insere o evento com o cliente `service_role`;
  2. conta as requisições do modelo no Provider_Day;
  3. chama `alertDecision`.
  Se a decisão não é nula, o servidor faz `insert into llm_usage_alerts ... on conflict do nothing returning`. O email só sai se a linha foi inserida (Req. 10.16). Se o Resend falhar, a linha é apagada, para uma nova tentativa no próximo evento (Req. 10.11).
- Se `RESEND_API_KEY` estiver ausente, o servidor não envia nem grava o alerta (Req. 10.12).
- O email é enviado por `POST https://api.resend.com/emails` com `from` padrão do Resend (`onboarding@resend.dev`) enquanto não houver domínio próprio. O texto não leva a chave (Req. 10.13).
- `admin-llm-config` ganha três ações, todas atrás da checagem de admin que já existe (403 para quem não é admin, Req. 10.15):
  - `usage` devolve `summarizeUsage` do Provider_Day atual, os totais dos últimos 7 dias, `email_configured` e `alert_email`;
  - `save_limits` grava `model_daily_limits`;
  - `save_alert_email` valida e grava `alert_email` (Req. 10.18).

Tela `admin-ai.tsx`, seção "Uso da IA":
- Cada modelo tem um cartão com uma barra de uso, por exemplo "812 de 1000 requisições hoje (19% restante)", e os tokens de entrada e de saída do dia.
- A barra fica `warn` com 10% ou menos e `danger` quando chega a 0.
- Ao lado de cada cartão há um campo para o limite diário.
- A seção mostra a lista dos últimos 7 dias, o horário de Brasília em que a cota volta e o aviso de que os números são contados pelo app (Req. 10.14).
- Sem email configurado, aparece "Alerta por email não configurado".

Dependência externa: o administrador cria a conta no Resend e define `RESEND_API_KEY` com `supabase secrets set`. O agente não mexe em segredos de produção.

### Nomes regionais de alimentos (Ingredient_Synonyms)

Um mesmo alimento tem nomes diferentes pelo Brasil: mandioca/aipim/macaxeira, tangerina/mexerica/bergamota/pocã, abóbora/jerimum, entre outros. Sem isso, uma restrição a "aipim" não pega uma receita com "mandioca", e as faixas de porção não classificam o item. O módulo resolve isso por um dicionário de sinônimos, usado tanto no filtro de restrições quanto na classificação de porção e na troca.

Lógica pura em `_shared/synonyms.ts`:

```ts
interface SynonymGroup { canonical: string; category: PortionCategory; terms: string[] }
const SYNONYM_GROUPS: SynonymGroup[];                 // dicionário fixo, nomes normalizados
synonymCanonical(name: string): string | null;       // Canonical_Name do grupo, ou null
sameFood(a: string, b: string): boolean;              // a e b no mesmo grupo (ou iguais como palavra)
expandTerms(terms: string[]): string[];               // acrescenta os sinônimos de cada termo
```

Grupos iniciais (lista extensível; termos normalizados, sem acento):
- `mandioca`: mandioca, aipim, macaxeira — `carb_cooked`
- `tangerina`: tangerina, mexerica, mimosa, bergamota, pocan, vergamota — `other`
- `abobora`: abobora, jerimum, moranga — `carb_cooked`
- `amendoim`: amendoim, mendoim — `other` (importa para a restrição de amendoim)
- `maracuja`: maracuja, maracuja-azedo — `other`
- `beterraba`: beterraba — `other`
- `mexilhao`: mexilhao, marisco — `other`
- `carne_bovina`: carne, carne de vaca, carne de boi, bife — `protein`
- `farinha_mandioca`: farinha de mandioca, farofa — `other`

Como entra no que já existe:
- **Restrições (`recipe-filter.ts`).** `matchesRestriction` passa a aceitar como match quando o nome do ingrediente e o termo da restrição estão no mesmo Synonym_Group, além da checagem de substring atual. Assim, "aipim" na restrição derruba uma receita com "mandioca" (Req. 11.1).
- **Restrições prontas (`ai-preferences.ts`).** `dietBlockedTerms` passa por `expandTerms`, então "amendoim" também bloqueia "mendoim" (Req. 11.2). A mesma expansão vale para o `Substitution_Service`, que já usa `dietBlockedTerms` e `matchesDietTerm` (Req. 11.3).
- **Porção (`portion-rules.ts`).** `portionCategory` consulta o Synonym_Group antes das listas de termos: se o nome pertence a um grupo, usa a categoria dele (Req. 11.4). "aipim" vira `carb_cooked` como "mandioca".
- **Almost_Mode (`recipe-filter.ts`).** Novo passo `resolveSynonymMissing(recipe, pantry)` roda antes de `filterRecipes`: um ingrediente com `in_stock: false` cujo nome está no mesmo grupo de um Active_Pantry_Item é reescrito para `in_stock: true` com o `pantry_item_id`, a unidade e o nome desse item, quando a unidade é compatível e a quantidade cabe. Assim, o usuário com "macaxeira" cadastrada não vê a receita pedir para comprar "aipim" (Req. 11.6).
- **Prompt (`prompt.ts`).** A regra de unidades já pede o `pantry_item_id` exato; uma frase a mais pede para usar o nome do ingrediente exatamente como aparece na lista da despensa (Req. 11.5). O dicionário fica no servidor, não no prompt, porque a conferência é determinística.

O dicionário é a única fonte dos grupos e é reusado pelo app e pelas Edge Functions, como os outros módulos de `_shared`. Novos grupos entram só adicionando linhas em `SYNONYM_GROUPS`.

### Importação por QR Code de NFC-e do RJ (NFCe_Import_Service)

O QR Code da NFC-e do RJ aponta para a consulta da Sefaz. Desde 19/12/2023 o host é `consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode` ([NDD](https://ndd.tech/fiscal-blog/sefaz-rj-alteracao-na-url-do-qrcode-da-nfce-impacta-nas-operacoes-fiscais-das-empresas/)); cupons antigos usam `www4.fazenda.rj.gov.br/consultaNFCe/QRCode` ([Projeto ACBr](https://www.projetoacbr.com.br/forum/topic/75299-leitura-do-qrcode/)). O parâmetro é `?p=<chave44>|<versao>|<ambiente>|<...>`, e os dois primeiros dígitos da chave são a UF (33 = RJ). A leitura e a consulta rodam numa Edge Function, por dois motivos: o HTML da Sefaz muda e não deve ficar preso ao app, e a validação do destino evita que um QR forjado faça o servidor buscar uma URL arbitrária (SSRF).

```mermaid
flowchart LR
  CAM[Câmera expo-camera] -->|texto do QR| APP[Tela import-nfce]
  APP -->|POST qr| EF[import-nfce]
  EF -->|parseNfceQr valida host + UF 33| EF
  EF -->|fetch só em Allowed_Host| SEFAZ[(Sefaz RJ)]
  EF -->|parseNfceItems| APP
  APP -->|usuário revisa e confirma| DB[(pantry_items + nfce_imports)]
```

Lógica pura em `_shared/nfce.ts`:

```ts
const ALLOWED_HOSTS = ['consultadfe.fazenda.rj.gov.br', 'www4.fazenda.rj.gov.br'];
const RJ_UF = '33';
parseNfceQr(raw: string): { ok: true; url: string; key: string } | { ok: false; reason: 'invalid_qr' | 'other_state' };
  // aceita só https, host em ALLOWED_HOSTS, path /consultaNFCe/QRCode, p com chave de 44 dígitos; UF != 33 → other_state
parseNfceItems(html: string): { description: string; quantity: number; unit: string }[];
normalizeNfceUnit(raw: string): Unit;      // kg, g, l, ml, un...; "UN","UNID","PC" → un; "KG" → kg; "L" → l; desconhecido → un
```

`parseNfceQr` reconstrói a URL a partir das partes validadas, em vez de confiar na string recebida. Só `https` passa; qualquer outro host, caminho ou chave malformada dá `invalid_qr`. Isso mantém o fetch preso ao domínio da Sefaz do RJ.

`parseNfceItems` lê a tabela de itens da página de consulta: para cada linha, a descrição, a quantidade (`Qtde`) e a unidade (`UN`). Como o HTML é um formato externo e instável, essa função é coberta por testes de exemplo com páginas reais salvas, não por property tests, e o design assume que o layout pode mudar; nesse caso o retorno é vazio e o serviço responde `no_items`.

Edge Function `import-nfce/index.ts` e `handler.ts` (dependências injetáveis, como as outras):
- Autentica pelo JWT (401 sem usuário, Req. 12.12) antes de qualquer fetch.
- `parseNfceQr`. Em `invalid_qr` responde 400 `invalid_qr`; em `other_state` responde 422 `other_state`.
- `fetch(url, { signal: AbortSignal.timeout(12000) })` só com a URL validada. Timeout ou status não-OK → 502 `sefaz_unavailable` (Req. 12.10).
- `parseNfceItems`. Lista vazia → 422 `no_items` (Req. 12.11).
- Dedup: tabela `nfce_imports (user_id, nfce_key, imported_at, primary key (user_id, nfce_key))`. O serviço devolve `already_imported: true` quando a chave já consta, e o app avisa (Req. 12.9). A gravação dos itens é feita pelo app, com o cliente do usuário, depois da revisão; o registro da chave acontece junto, numa inserção com `on conflict do nothing`.
- O NFCe_Import_Service não chama o LLM, então não gasta AI_Call (Req. 8.7 continua valendo).

App:
- Dependência nova `expo-camera` (compatível com o Expo, instalada com `npx expo install`). Tela `app/(app)/import-nfce.tsx` com o scanner (`CameraView` com `barcodeScannerSettings` para `qr`). Sem permissão, a tela explica e oferece `Linking.openSettings()` (Req. 12.13).
- Lido o QR, chama `importNfce(qr)` em `src/services/nfce.ts`. O resultado vira uma lista de Review_Items editáveis (nome, quantidade, unidade num seletor das Supported_Units, validade opcional). O usuário ajusta e remove itens antes de salvar (Req. 12.7).
- "Salvar na despensa" valida cada Review_Item com `validatePantryInput` e insere os válidos via `createPantryItem` (Req. 12.8). Os inválidos ficam destacados para correção.
- Um botão "Importar nota (RJ)" entra na tela da Despensa, ao lado de "Adicionar item".
- Os erros `invalid_qr`, `other_state`, `sefaz_unavailable`, `no_items` e `already_imported` entram no Notice_Catalog do Requirement 9, com a origem `nfce`.

Migração aditiva `20250101000011_create_nfce_imports.sql`: tabela `nfce_imports` com RLS `for all using (auth.uid() = user_id) with check (auth.uid() = user_id)`.

Limites conhecidos: o layout do cupom da Sefaz pode mudar e quebrar `parseNfceItems`; por isso a revisão do usuário é obrigatória e o app nunca grava direto. Alguns cupons trazem a quantidade em peso variável (ex.: granel), e nesses casos a unidade cai para a do cupom ou `un`.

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
| Todas descartadas, ao menos uma pelas Portion_Rules | 200 com `recipes: []` e `reason: 'insufficient_portion_stock'`; o app avisa que falta estoque para uma porção real e sugere comprar ou usar o Almost_Mode |
| Limite diário de IA atingido | 429 `quota_exceeded` com `resets_at`, sem chamar o LLM |
| Pedido de IA antes de 10 s | 429 `cooldown` com `retry_after_s`, sem chamar o LLM |
| Falha ao reservar a cota | 503 `quota_unavailable`, sem chamar o LLM |
| LLM indisponível depois da reserva | AI_Call devolvida; 503 `llm_unavailable` |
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
- **Limite de IA:** os Properties 15 a 18 rodam com fast-check sobre `ai-quota.ts`. Os testes de exemplo dos handlers, com dependências falsas, cobrem estes casos:
  - a reserva acontece antes do LLM (8.1);
  - há uma reserva por pedido, mesmo com novas tentativas (8.6);
  - não há reserva nos atalhos sem LLM (8.7);
  - os códigos 429 são devolvidos (8.2, 8.3);
  - a AI_Call é devolvida em `llm_unavailable` (8.5);
  - o payload tem `max_tokens` (8.10).

  Os testes de integração no Supabase cobrem 20 chamadas paralelas de `reserve_ai_call` sem passar do limite (8.4), o usuário sem permissão de escrever em `ai_usage` nem de executar as funções (8.8) e o SQL igual a `quotaDecision` em cenários gerados. Os testes de exemplo do app cobrem o texto das chamadas restantes e as mensagens (8.12 a 8.14).
- **Uso do Gemini:** os Properties 22 a 27 rodam com fast-check sobre `llm-usage.ts` e sobre `callLlmJson` com fetch falso. Os testes de exemplo cobrem estes casos:
  - resposta sem `usage` (10.2);
  - falha ao registrar sem mudar a resposta (10.3);
  - alerta por 429 (10.10);
  - Resend falhando e o alerta liberado de novo (10.11);
  - sem `RESEND_API_KEY` (10.12);
  - o aviso do demonstrativo (10.14);
  - 403 para quem não é admin (10.15);
  - salvar o destinatário (10.18).

  Os testes de integração cobrem os grants das tabelas (10.4) e a deduplicação com alertas simultâneos (10.16).
- **Importação de NFC-e:** os Properties 31 e 32 rodam com fast-check sobre `nfce.ts`. Como o HTML da Sefaz é um formato externo, `parseNfceItems` é coberta por testes de exemplo com páginas salvas. Os testes de exemplo cobrem o fetch preso ao Allowed_Host (12.4), a extração de itens (12.5), o fluxo de revisão e a gravação validada (12.7, 12.8), os erros tratados (12.9 a 12.11), a permissão de câmera negada (12.11) e o timeout (12.12). Um teste de integração cobre 401 sem JWT e a dedup por usuário (12.10).
- **Nomes regionais:** os Properties 28 a 30 rodam com fast-check sobre `synonyms.ts`, `recipe-filter.ts` e `portion-rules.ts`. Os testes de exemplo cobrem a troca que respeita o sinônimo de uma restrição (11.3), a frase do prompt sobre o nome cadastrado (11.5) e o Almost_Mode que reescreve o faltante (11.6).
- **Avisos:** os Properties 19 a 21 rodam com fast-check sobre `notices.ts`. Os testes com React Native Testing Library cobrem estes casos:
  - as ações do pop-up de limite (9.2) e a tabela de ações (9.5);
  - fechar pelo botão, pelo fundo, por Esc e pelo voltar sem executar a ação (9.7);
  - as props de acessibilidade (9.8);
  - a troca de conteúdo com o pop-up aberto (9.9);
  - "Entrar novamente" (9.12);
  - o botão desabilitado sem cota (9.13).
- **Porcionamento:** os Properties 11 a 14 rodam com fast-check. Os testes de exemplo cobrem o Default_Servings (7.3), o texto das Portion_Rules no prompt (7.4), o `reason` `insufficient_portion_stock` no handler com dependências falsas (7.12) e a mensagem do app (7.13). O caso de borda dos ingredientes em `un`, `colher` ou `xícara` (7.15) tem testes de exemplo. Um teste ao vivo com o Gemini, que não é commitado, confere se as quantidades geradas são inteiras e ficam nas faixas.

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

### Property 11: Ida e volta da Small_Unit

*For any* Pantry_Item em `kg` ou `l` e quantidade inteira `q` em Small_Unit, com `q` menor ou igual ao estoque convertido, `toSmallUnits` devolve o item em `g` ou `ml` com quantidade `round(estoque × 1000)`. `normalizeUnits` devolve o ingrediente na unidade do Pantry_Item com quantidade `round2(q / 1000)`, e `filterRecipes` aceita esse ingrediente. Itens em outras unidades saem de `toSmallUnits` sem mudança.

**Validates: Requirements 7.1, 7.2**

### Property 12: Filtro de porções igual ao modelo de referência

*For any* Recipe e número de porções entre 1 e 8, `filterByPortion` aceita a Recipe se e somente se cada ingrediente cumpre as regras abaixo:
- Fora os Basic_Staples, `Number.isInteger(quantity)` é verdadeiro quando a unidade é `g`, `ml` ou `un`.
- Um ingrediente que não é `seasoning` tem `quantity >= 5` quando a unidade é `g` ou `ml`.
- Um ovo tem quantidade inteira maior ou igual a 1.
- O Portion_Amount fica dentro da faixa de `PORTION_RANGES` da categoria quando a unidade é a da faixa.

O resultado é comparado a um modelo de referência escrito à parte no teste.

**Validates: Requirements 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.15, 7.16, 7.17**

### Property 13: Marcação de estoque insuficiente

*For any* despensa em Small_Unit e número de porções, `insufficientForPortion` contém o id de um item se e somente se a categoria dele tem faixa, a unidade é a da faixa e a quantidade é menor que `min × servings`.

**Validates: Requirements 7.11**

### Property 14: Classificação independente de caixa e acentos

*For any* nome de ingrediente, `portionCategory` devolve a mesma categoria para o nome original, para ele em maiúsculas e para ele sem acentos.

**Validates: Requirements 7.14**

### Property 15: A cota diária nunca é ultrapassada

*For any* sequência de pedidos num mesmo Quota_Day, com horários crescentes, aplicada a `quotaDecision` com `exempt: false`, o número de pedidos aceitos é no máximo o Daily_Limit. Todo pedido recusado com `calls >= limit` tem motivo `quota_exceeded`. Com `exempt: true`, nenhum pedido é recusado por `quota_exceeded`.

**Validates: Requirements 8.2, 8.9**

### Property 16: Cooldown entre chamadas aceitas

*For any* sequência de pedidos com horários crescentes, quaisquer dois pedidos aceitos seguidos por `quotaDecision` estão separados por pelo menos o Cooldown. Todo pedido recusado por `cooldown` traz `retryAfterS` entre 1 e o Cooldown.

**Validates: Requirements 8.3**

### Property 17: Reservar e devolver não muda a contagem

*For any* QuotaState aceito por `quotaDecision`, aplicar `refund` ao estado resultante devolve um estado com `calls` igual ao original. `calls` nunca fica negativo, mesmo com `refund` repetido.

**Validates: Requirements 8.5**

### Property 18: Despensa do prompt limitada e com vencimento primeiro

*For any* despensa e data, `capPantryForPrompt` devolve no máximo Prompt_Pantry_Cap itens, todos da despensa original e sem repetição. Todo Near_Expiry_Item aparece antes de qualquer item que não vence logo. Quando a despensa cabe no limite, todos os itens são mantidos.

**Validates: Requirements 8.11**

### Property 19: Catálogo de avisos completo

*For any* Notice_Source e Handled_Code, `noticeFor` devolve um Notice com título e mensagem não vazios. O tom é `error` para os códigos de erro e `warn` para os motivos e para `quota_exceeded`, `cooldown` e `already_cooked`.

**Validates: Requirements 9.3, 9.4**

### Property 20: Código desconhecido vira aviso genérico

*For any* string que não é Handled_Code, `noticeFor` devolve a mensagem genérica da Notice_Source, com tom `error` e ação `retry`.

**Validates: Requirements 9.6**

### Property 21: Pop-up do limite com uso e tempo até a volta

*For any* `used`, `limit` com `used >= limit > 0` e `resetsAt` entre `now` e `now + 24 h`, `quotaNotice` devolve o título "Limite diário atingido". A mensagem contém "`used` de `limit`" e o texto de `untilReset`, que representa uma duração entre 0 e 24 h e nunca é negativa.

**Validates: Requirements 9.1**

### Property 22: Um evento por tentativa HTTP

*For any* sequência de respostas falsas do provedor (200, 429, 5xx, 4xx e falha de rede) e qualquer lista de modelos reserva, `callLlmJson` chama `onAttempt` exatamente uma vez por tentativa HTTP feita. Cada evento traz o modelo e o status daquela tentativa.

**Validates: Requirements 10.1**

### Property 23: Resumo de uso igual à soma dos eventos

*For any* lista de LLM_Usage_Events e mapa de limites, `summarizeUsage(events, limits, day)` devolve, para cada modelo, `requests` e tokens iguais às somas dos eventos desse modelo com `provider_day === day`, tratando tokens nulos como 0. Com limite, `remaining = max(0, limit - requests)` e `remainingPct = remaining / limit`. Sem limite, `remaining` e `remainingPct` são nulos.

**Validates: Requirements 10.5, 10.6**

### Property 24: Validação do limite diário

*For any* valor, `validateDailyLimit` aceita o valor se e somente se ele é um número inteiro entre 1 e 1.000.000.

**Validates: Requirements 10.7, 10.8**

### Property 25: Decisão de alerta

*For any* `used >= 0`, `limit` (nulo ou positivo), status e conjunto de alertas já enviados, `alertDecision` devolve:
- `exhausted` se e somente se o status é 429 e `exhausted` ainda não foi enviado;
- senão, `low` se e somente se o limite existe, `limit - used <= 0.1 × limit` e `low` ainda não foi enviado;
- senão, nulo.

**Validates: Requirements 10.9, 10.10**

### Property 26: Email sem segredos e com os dados da cota

*For any* modelo, uso, limite, horário de reset e chave de API, o texto e o HTML de `alertEmail` contêm o nome do modelo, "`used` de `limit`" e o horário de Brasília do reset, e não contêm a chave de API.

**Validates: Requirements 10.13**

### Property 27: Provider_Day no fuso do Pacífico

*For any* instante entre 2020 e 2035, `providerDay` devolve a mesma data que `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })`. `providerResetAt` é sempre posterior ao instante, por no máximo 25 horas, e cai na meia-noite de Los Angeles.

**Validates: Requirements 10.17**

### Property 28: Restrição invariante a sinônimos

*For any* Recipe, lista de Restrictions e par de nomes do mesmo Synonym_Group, trocar o nome de um ingrediente ou de uma restrição por outro nome do mesmo grupo não muda a decisão de `filterRecipes` sobre aceitar ou descartar a Recipe.

**Validates: Requirements 11.1, 11.2, 11.7**

### Property 29: Categoria de porção igual para sinônimos

*For any* par de nomes do mesmo Synonym_Group, `portionCategory` devolve a mesma categoria para os dois, igual à categoria do grupo.

**Validates: Requirements 11.4, 11.7**

### Property 30: Almost_Mode reconhece sinônimo em estoque

*For any* Recipe em Almost_Mode e despensa, todo ingrediente ausente cujo nome está no mesmo Synonym_Group de um Active_Pantry_Item, com unidade compatível e quantidade até o estoque, é reescrito por `resolveSynonymMissing` para `in_stock: true` com o `pantry_item_id` desse item. Os demais ingredientes ficam inalterados.

**Validates: Requirements 11.6**

### Property 31: Validação do QR da NFC-e do RJ

*For any* string, `parseNfceQr` devolve `ok: true` se e somente se a string é uma URL `https` com host em `ALLOWED_HOSTS`, caminho `/consultaNFCe/QRCode` e um parâmetro `p` cujo primeiro campo é uma chave de 44 dígitos. Quando a chave começa com UF diferente de `33`, o motivo é `other_state`; nos demais casos inválidos, `invalid_qr`. A `url` devolvida tem host em `ALLOWED_HOSTS`.

**Validates: Requirements 12.2, 12.3, 12.4**

### Property 32: Normalização de unidade do cupom

*For any* sigla de unidade, `normalizeNfceUnit` devolve uma Supported_Unit. Siglas conhecidas mapeiam para a unidade correspondente e qualquer sigla fora da lista devolve `un`.

**Validates: Requirements 12.6**
