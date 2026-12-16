# Requirements Document

## Introduction

O FitChef AI é um aplicativo de gestão de despensa e nutrição fitness. O sistema lê os ingredientes cadastrados pelo usuário, cruza com suas metas de calorias e macros e com suas restrições alimentares, e usa um Agente de IA para gerar receitas personalizadas. Ao preparar uma receita, o sistema dá baixa automática no estoque e registra os macros consumidos.

Premissas adotadas:
- Itens "próximos do vencimento" são os que vencem em até 3 dias a partir da data atual.
- Ingredientes básicos assumidos como sempre disponíveis: água, sal, pimenta e azeite/óleo.
- Importação via QR Code de NFC-e está fora do escopo desta versão.
- Cada ingrediente de uma receita usa a mesma unidade do item correspondente na despensa, sem conversão de unidades.

## Glossary

- **FitChef_App**: Aplicativo cliente React Native (Expo) com o qual o usuário interage.
- **Pantry**: Conjunto de Pantry_Items ativos de um usuário.
- **Pantry_Item**: Ingrediente cadastrado com nome, quantidade, unidade e data de validade opcional (`expires_at`).
- **Active_Pantry_Item**: Pantry_Item com quantidade maior que zero e `archived_at` nulo.
- **Supported_Unit**: Uma das unidades `g`, `kg`, `ml`, `l`, `un`, `colher`, `xícara`.
- **Near_Expiry_Item**: Active_Pantry_Item com `expires_at` em até 3 dias a partir da data atual.
- **Nutrition_Profile**: Registro do usuário com objetivo (`cutting`, `bulking`, `maintenance`), metas diárias de macros e restrições.
- **Restriction**: Item do Nutrition_Profile que indica alergia, intolerância (lactose, glúten) ou alimento rejeitado.
- **Basic_Staples**: Água, sal, pimenta e azeite/óleo, que podem aparecer em receitas sem constar na Pantry.
- **Recipe_Generator**: Supabase Edge Function `fitchef-generate-recipes` que chama o LLM e valida a resposta.
- **Recipe**: Receita gerada pelo Recipe_Generator conforme o Recipe_Schema.
- **Recipe_Schema**: JSON Schema com `title`, `prep_time_minutes`, `difficulty`, `priority_reason`, `ingredients`, `instructions` e `macros`.
- **Meal_Type**: Um entre `café da manhã`, `almoço`, `lanche`, `jantar`, `pré-treino`, `pós-treino`.
- **Almost_Mode**: Filtro que permite Recipes em que o usuário possui ao menos 80% dos ingredientes.
- **Consumption_Service**: Função transacional no banco (`consume_recipe`) que executa a baixa de estoque.
- **Database**: Banco PostgreSQL do Supabase com Row Level Security.

## Requirements

### Requirement 1: Gestão de Despensa

**User Story:** Como usuário, quero cadastrar, editar e remover os ingredientes que tenho em casa, para que o app conheça meu estoque real.

#### Acceptance Criteria

1. WHEN o usuário envia um Pantry_Item com nome, quantidade maior ou igual a zero e Supported_Unit, THE FitChef_App SHALL persistir o Pantry_Item no Database.
2. WHERE o usuário informa `expires_at`, THE FitChef_App SHALL armazenar a data de validade no Pantry_Item.
3. IF o usuário envia um Pantry_Item com nome vazio, quantidade negativa ou unidade fora das Supported_Units, THEN THE FitChef_App SHALL rejeitar o envio e exibir uma mensagem de validação.
4. WHEN o usuário edita um Pantry_Item existente, THE FitChef_App SHALL atualizar os campos alterados no Database.
5. WHEN o usuário remove um Pantry_Item, THE FitChef_App SHALL excluir o Pantry_Item do Database.
6. WHEN o usuário abre a Pantry, THE FitChef_App SHALL listar os Active_Pantry_Items ordenados por `expires_at` crescente, com itens sem validade ao final.
7. WHILE um Active_Pantry_Item é um Near_Expiry_Item, THE FitChef_App SHALL exibi-lo com destaque visual.

### Requirement 2: Perfil Nutricional e Restrições

**User Story:** Como usuário, quero definir meu objetivo, minhas metas de macros e minhas restrições alimentares, para que as receitas respeitem meu perfil.

#### Acceptance Criteria

1. WHEN o usuário salva o Nutrition_Profile com objetivo, metas diárias de kcal, proteína, carboidrato e gordura e lista de Restrictions, THE FitChef_App SHALL persistir o Nutrition_Profile no Database.
2. IF o objetivo enviado não é `cutting`, `bulking` ou `maintenance`, THEN THE FitChef_App SHALL rejeitar o salvamento e exibir uma mensagem de validação.
3. IF qualquer meta numérica enviada é negativa, THEN THE FitChef_App SHALL rejeitar o salvamento e exibir uma mensagem de validação.
4. WHEN o usuário solicita receitas, THE Recipe_Generator SHALL carregar o Nutrition_Profile do usuário autenticado.

### Requirement 3: Geração de Receitas pelo Agente

**User Story:** Como usuário, quero pedir ideias de refeição baseadas no que tenho na despensa, para cozinhar sem precisar comprar nada.

#### Acceptance Criteria

1. WHEN o usuário solicita receitas para um Meal_Type, THE Recipe_Generator SHALL retornar Recipes que seguem o Recipe_Schema.
2. THE Recipe_Generator SHALL incluir em cada ingrediente da Recipe o `pantry_item_id`, o nome, a quantidade e a unidade.
3. THE Recipe_Generator SHALL incluir em `macros` de cada Recipe os campos `kcal`, `protein_g`, `carbs_g` e `fat_g`.
4. WHEN a Recipe é gerada fora do Almost_Mode, THE Recipe_Generator SHALL usar somente Active_Pantry_Items e Basic_Staples como ingredientes.
5. IF a resposta do LLM contém um ingrediente com `pantry_item_id` que não pertence aos Active_Pantry_Items do usuário e que não é Basic_Staple, THEN THE Recipe_Generator SHALL descartar essa Recipe.
6. IF a resposta do LLM contém um ingrediente que corresponde a uma Restriction do usuário, THEN THE Recipe_Generator SHALL descartar essa Recipe.
7. IF a quantidade de um ingrediente na Recipe excede a quantidade do Active_Pantry_Item correspondente, THEN THE Recipe_Generator SHALL descartar essa Recipe.
8. WHEN existem Near_Expiry_Items na Pantry, THE Recipe_Generator SHALL instruir o LLM a priorizá-los e SHALL preencher `priority_reason` com o motivo da priorização.
9. IF a resposta do LLM não é um JSON válido conforme o Recipe_Schema, THEN THE Recipe_Generator SHALL retornar um erro estruturado sem Recipes.
10. IF a Pantry não contém Active_Pantry_Items, THEN THE Recipe_Generator SHALL retornar uma resposta vazia indicando despensa vazia, sem chamar o LLM.
11. THE Recipe_Generator SHALL chamar o LLM com `temperature` igual a 0.0 e com Structured Outputs.

### Requirement 4: Modo "Faltou Só Um Item"

**User Story:** Como usuário, quero ativar um filtro que sugira receitas em que falte pouco, para saber o que comprar.

#### Acceptance Criteria

1. WHERE o Almost_Mode está ativo, THE Recipe_Generator SHALL aceitar Recipes em que ao menos 80% dos ingredientes não básicos estão em estoque.
2. WHERE o Almost_Mode está ativo, THE Recipe_Generator SHALL marcar cada ingrediente ausente com `"in_stock": false` e `"pantry_item_id": null`.
3. WHERE o Almost_Mode está ativo, THE Recipe_Generator SHALL marcar cada ingrediente presente com `"in_stock": true` e um `pantry_item_id` válido.
4. WHERE o Almost_Mode está ativo, IF a proporção de ingredientes em estoque de uma Recipe é menor que 80%, THEN THE Recipe_Generator SHALL descartar essa Recipe.
5. WHERE o Almost_Mode está ativo, IF um ingrediente ausente corresponde a uma Restriction, THEN THE Recipe_Generator SHALL descartar essa Recipe.

### Requirement 5: Consumo e Baixa Automática no Estoque

**User Story:** Como usuário, quero marcar "Fiz essa receita" para que o estoque seja atualizado e meus macros consumidos sejam registrados.

#### Acceptance Criteria

1. WHEN o usuário aciona "Fiz essa receita", THE Consumption_Service SHALL subtrair de cada Pantry_Item a quantidade usada na Recipe.
2. WHEN o usuário aciona "Fiz essa receita", THE Consumption_Service SHALL registrar `cooked_at` na Recipe com o horário atual.
3. THE Consumption_Service SHALL executar todas as subtrações e o registro de `cooked_at` em uma única transação.
4. IF a quantidade restante de um Pantry_Item é menor ou igual a zero após a subtração, THEN THE Consumption_Service SHALL definir a quantidade como zero e preencher `archived_at`.
5. IF a quantidade usada de qualquer ingrediente excede a quantidade em estoque, THEN THE Consumption_Service SHALL desfazer a transação e retornar um erro de estoque insuficiente.
6. IF a Recipe já possui `cooked_at` preenchido, THEN THE Consumption_Service SHALL rejeitar a operação sem alterar o estoque.
7. WHEN a baixa é concluída, THE FitChef_App SHALL exibir os macros consumidos da Recipe e o estoque atualizado.
8. THE Consumption_Service SHALL ignorar ingredientes com `in_stock` igual a `false` ao subtrair o estoque.

### Requirement 6: Isolamento de Dados por Usuário

**User Story:** Como usuário, quero que meus dados sejam privados, para que ninguém acesse minha despensa ou meu perfil.

#### Acceptance Criteria

1. THE Database SHALL aplicar Row Level Security em `user_nutrition_profiles`, `pantry_items` e `generated_recipes`.
2. WHEN um usuário autenticado consulta ou altera dados, THE Database SHALL restringir o acesso a linhas cujo `user_id` é igual ao identificador desse usuário.
3. IF uma requisição ao Recipe_Generator ou ao Consumption_Service não tem usuário autenticado, THEN THE Recipe_Generator SHALL responder com erro 401 e THE Consumption_Service SHALL rejeitar a operação.
4. IF o usuário tenta consumir uma Recipe de outro usuário, THEN THE Consumption_Service SHALL rejeitar a operação sem alterar nenhum dado.
