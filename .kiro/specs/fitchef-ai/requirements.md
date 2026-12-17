# Requirements Document

## Introduction

O FitChef AI é um aplicativo de gestão de despensa e nutrição fitness. O sistema lê os ingredientes cadastrados pelo usuário, cruza com suas metas de calorias e macros e com suas restrições alimentares, e usa um Agente de IA para gerar receitas personalizadas. Ao preparar uma receita, o sistema dá baixa automática no estoque e registra os macros consumidos.

Premissas adotadas:
- Itens "próximos do vencimento" são os que vencem em até 3 dias a partir da data atual.
- Ingredientes básicos assumidos como sempre disponíveis: água, sal, pimenta e azeite/óleo.
- A importação por QR Code de NFC-e cobre apenas o Rio de Janeiro (UF 33) nesta versão.
- A despensa vai para o LLM em `g` e `ml` (1 kg vira 1000 g; 1,5 l vira 1500 ml). O Recipe_Generator converte a resposta de volta para a unidade do Pantry_Item antes de validar, salvar e dar baixa. O banco guarda sempre a unidade cadastrada pelo usuário.
- As faixas de porção do Requirement 7 valem por porção, ou seja, a quantidade do ingrediente dividida pelo número de porções da Recipe.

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
- **Meal_Type**: Um entre `café da manhã`, `colação`, `almoço`, `lanche`, `jantar`, `ceia`, `pré-treino`, `pós-treino`, `sobremesa`.
- **Almost_Mode**: Filtro que permite Recipes em que o usuário possui ao menos 80% dos ingredientes.
- **Consumption_Service**: Função transacional no banco (`consume_recipe`) que executa a baixa de estoque.
- **Database**: Banco PostgreSQL do Supabase com Row Level Security.
- **Small_Unit**: Unidade enviada ao LLM: `g` no lugar de `kg` e `ml` no lugar de `l`. As demais Supported_Units não mudam.
- **Portion_Rules**: Regras de porcionamento do Requirement 7, enviadas ao LLM no prompt e conferidas pelo Recipe_Generator depois da resposta.
- **Portion_Category**: Categoria de um ingrediente para as Portion_Rules, deduzida do nome normalizado (sem acentos, em minúsculas). Os valores são `protein`, `egg`, `carb_dry`, `carb_cooked`, `liquid`, `seasoning` e `other`.
- **Seasoning_Ingredient**: Ingrediente usado em pouca quantidade para dar sabor: um Basic_Staple ou um ingrediente com Portion_Category `seasoning`. Exemplos: alho, ervas, especiarias, molho de soja, vinagre, fermento e essência.
- **Minimum_Amount**: Menor quantidade aceita, em `g` ou `ml`, para um ingrediente que não é Seasoning_Ingredient. O valor é 5.
- **Protein_Ingredient**: Ingrediente com Portion_Category `protein`: proteína sólida, como frango, carne ou peixe.
- **Egg_Ingredient**: Ingrediente com Portion_Category `egg`.
- **Carb_Base_Ingredient**: Ingrediente com Portion_Category `carb_dry` (arroz, macarrão ou aveia crus) ou `carb_cooked` (nome com "cozido" ou "cozida", batata, batata-doce, mandioca).
- **Liquid_Base_Ingredient**: Ingrediente com Portion_Category `liquid`, como leite ou iogurte. A água não entra porque é Basic_Staple.
- **Portion_Amount**: Quantidade de um ingrediente dividida pelo número de porções (`servings`) da Recipe.
- **Substitution_Service**: Supabase Edge Function `suggest-substitute`, que pede ao LLM trocas de um ingrediente por itens da despensa.
- **AI_Call**: Uma chamada do usuário que chega ao LLM, contada uma vez mesmo quando o cliente do LLM repete a tentativa ou passa para um modelo reserva.
- **AI_Quota_Guard**: Verificação de cota no servidor (função SQL `reserve_ai_call`, executada só pelas Edge Functions), que registra e limita as AI_Calls de cada usuário.
- **Quota_Day**: Dia do calendário no fuso `America/Sao_Paulo`. A contagem recomeça à meia-noite desse fuso.
- **Daily_Limit**: Máximo de AI_Calls por usuário em um Quota_Day. O valor é 20.
- **Cooldown**: Intervalo mínimo entre duas AI_Calls do mesmo usuário. O valor é 10 segundos.
- **Admin_User**: Usuário cadastrado em `app_admins`.
- **Prompt_Pantry_Cap**: Máximo de Active_Pantry_Items enviados ao LLM em um prompt. O valor é 80.
- **Notice_Dialog**: Pop-up modal do FitChef_App com título, mensagem, tom (`error` ou `warn`), botão "Entendi" e, quando houver, um botão de ação.
- **Notice_Catalog**: Tabela do FitChef_App que liga cada Notice_Source e cada Handled_Code a título, mensagem, tom e ação.
- **Notice_Source**: Operação que gerou o aviso: `generate` (gerar receitas), `substitute` (trocar ingrediente), `consume` ("Fiz essa receita"), `shopping` (lista de compras) ou `rating` (avaliação).
- **Handled_Code**: Código de erro ou motivo de resposta vazia que o FitChef_App trata.
  - Erros: `quota_exceeded`, `cooldown`, `quota_unavailable`, `llm_unavailable`, `invalid_llm_output`, `unauthorized`, `not_found`, `insufficient_stock`, `already_cooked`, `recipe_not_found`, `network`.
  - Motivos: `empty_pantry`, `no_expiring`, `insufficient_portion_stock`, `no_recipes`, `no_candidates`.
- **LLM_Client**: Cliente do LLM nas Edge Functions (`callLlmJson`), que faz as novas tentativas e usa os modelos reserva.
- **LLM_Usage_Event**: Registro de uma tentativa HTTP enviada ao provedor do LLM, com horário, modelo, função de origem, status HTTP e tokens (`prompt_tokens`, `completion_tokens`, `total_tokens`) lidos do campo `usage` da resposta.
- **Provider_Day**: Dia do calendário no fuso `America/Los_Angeles`, em que o Gemini zera as cotas diárias do plano gratuito.
- **Model_Daily_Limit**: Limite de requisições por dia (RPD) de um modelo no plano gratuito, informado pelo Admin_User. O Gemini não informa esse valor por API.
- **Low_Quota_Threshold**: 10% do Model_Daily_Limit.
- **Usage_Dashboard**: Seção "Uso da IA" na tela de administração da IA.
- **Usage_Alerter**: Parte das Edge Functions que decide e envia os alertas de cota por email.
- **Alert_Recipient**: Email que recebe os alertas. O padrão é `siqdaniel@gmail.com`, editável pelo Admin_User.
- **Email_Provider**: Serviço de envio de email (Resend), acessado com o segredo `RESEND_API_KEY`.
- **Synonym_Group**: Conjunto de nomes que se referem ao mesmo alimento em regiões diferentes do Brasil (ex.: `mandioca`, `aipim`, `macaxeira`). Cada grupo tem um nome canônico.
- **Ingredient_Synonyms**: Tabela do FitChef_App que lista os Synonym_Groups e, para cada um, o nome canônico, a lista de sinônimos e a Portion_Category.
- **Canonical_Name**: Nome canônico de um Synonym_Group, usado na classificação e nas mensagens.
- **NFCe_QR**: Conteúdo do QR Code impresso em um cupom de NFC-e.
- **NFCe_Key**: Chave de acesso de 44 dígitos da NFC-e. Os dois primeiros dígitos são o código da UF emissora (33 é o Rio de Janeiro).
- **Allowed_Host**: Domínio da Sefaz do Rio de Janeiro autorizado para a consulta: `consultadfe.fazenda.rj.gov.br` ou `www4.fazenda.rj.gov.br`.
- **NFCe_Import_Service**: Supabase Edge Function `import-nfce`, que valida o NFCe_QR, consulta a Sefaz e devolve os itens do cupom.
- **NFCe_Item**: Item lido do cupom, com descrição, quantidade e unidade.
- **Review_Item**: NFCe_Item que o usuário revisa (nome, quantidade, unidade e validade) antes de virar Pantry_Item.
- **Default_Servings**: Número de porções usado quando o usuário não configurou porções na tela "Configurar IA". O valor é 1.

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

### Requirement 7: Regras de Porcionamento

**User Story:** Como usuário, quero que as receitas usem porções reais para uma pessoa comer, para não receber "0,1 kg de frango" nem receitas que gastam mais do que o necessário.

#### Acceptance Criteria

1. THE Recipe_Generator SHALL enviar ao LLM cada Pantry_Item em `kg` ou `l` convertido para a Small_Unit, com a quantidade arredondada para número inteiro.
2. WHEN o Recipe_Generator recebe um ingrediente em Small_Unit que referencia um Pantry_Item em `kg` ou `l`, THE Recipe_Generator SHALL converter a quantidade para a unidade do Pantry_Item antes de validar o estoque e salvar a Recipe.
3. WHERE o usuário não configurou porções, THE Recipe_Generator SHALL gerar Recipes com Default_Servings porções.
4. THE Recipe_Generator SHALL incluir as Portion_Rules no prompt, com o exemplo errado ("Frango: 0.1 kg", "Ovo: 0.5 un") e o exemplo certo ("Frango: 150 g", "Ovo: 2 un").
5. IF um ingrediente não básico da resposta do LLM em `g`, `ml` ou `un` tem quantidade que não é número inteiro, THEN THE Recipe_Generator SHALL descartar essa Recipe. Em `un`, por exemplo, "0.5 un" de qualquer ingrediente é recusado.
6. IF o Portion_Amount de um Protein_Ingredient em `g` é menor que 120 ou maior que 200, THEN THE Recipe_Generator SHALL descartar essa Recipe.
7. IF a quantidade de um Egg_Ingredient não é um número inteiro ou é menor que 1, THEN THE Recipe_Generator SHALL descartar essa Recipe.
8. IF o Portion_Amount de um Carb_Base_Ingredient com Portion_Category `carb_dry` em `g` é menor que 30 ou maior que 50, THEN THE Recipe_Generator SHALL descartar essa Recipe.
9. IF o Portion_Amount de um Carb_Base_Ingredient com Portion_Category `carb_cooked` em `g` é menor que 100 ou maior que 150, THEN THE Recipe_Generator SHALL descartar essa Recipe.
10. IF o Portion_Amount de um Liquid_Base_Ingredient em `ml` ou `g` é menor que 50, THEN THE Recipe_Generator SHALL descartar essa Recipe.
11. WHEN um Active_Pantry_Item com Portion_Category diferente de `other` tem quantidade menor que a porção mínima da categoria multiplicada pelo número de porções, THE Recipe_Generator SHALL marcar o item no prompt como insuficiente para ingrediente principal.
12. IF nenhuma Recipe é aceita e ao menos uma foi descartada pelas Portion_Rules, THEN THE Recipe_Generator SHALL retornar uma resposta vazia com `reason` igual a `insufficient_portion_stock`.
13. WHEN o FitChef_App recebe `reason` igual a `insufficient_portion_stock`, THE FitChef_App SHALL exibir um aviso de que a despensa não tem estoque suficiente para uma porção real.
14. THE Recipe_Generator SHALL definir a Portion_Category pelo nome do ingrediente normalizado, sem diferenciar maiúsculas, minúsculas e acentos.
15. WHERE um ingrediente com Portion_Category `protein`, `carb_dry`, `carb_cooked` ou `liquid` usa a unidade `un`, `colher` ou `xícara`, THE Recipe_Generator SHALL dispensar esse ingrediente das faixas dos critérios 6, 8, 9 e 10.
16. IF um ingrediente que não é Seasoning_Ingredient tem, na resposta do LLM, quantidade em `g` ou `ml` menor que o Minimum_Amount, THEN THE Recipe_Generator SHALL descartar essa Recipe.
17. THE Recipe_Generator SHALL aplicar os critérios 5 e 16 também aos ingredientes com Portion_Category `other`.

### Requirement 8: Limite de Uso da IA

**User Story:** Como dono do app, quero limitar quantas vezes cada usuário chama a IA, para que ninguém gaste todos os tokens da chave do Gemini de uma vez.

#### Acceptance Criteria

1. WHEN o Recipe_Generator ou o Substitution_Service vai chamar o LLM, THE AI_Quota_Guard SHALL registrar uma AI_Call para o usuário no Quota_Day atual antes da chamada.
2. IF o usuário já tem Daily_Limit AI_Calls no Quota_Day atual, THEN THE AI_Quota_Guard SHALL recusar a AI_Call, e a Edge Function SHALL responder 429 com código `quota_exceeded` e o horário do próximo Quota_Day, sem chamar o LLM.
3. IF a última AI_Call do usuário aconteceu há menos que o Cooldown, THEN THE AI_Quota_Guard SHALL recusar a AI_Call, e a Edge Function SHALL responder 429 com código `cooldown` e os segundos que faltam, sem chamar o LLM.
4. THE AI_Quota_Guard SHALL checar o limite e registrar a AI_Call numa única operação atômica, de modo que pedidos simultâneos do mesmo usuário não passem do Daily_Limit.
5. IF a chamada ao LLM termina com `llm_unavailable`, THEN THE AI_Quota_Guard SHALL devolver a AI_Call registrada ao usuário.
6. THE AI_Quota_Guard SHALL contar como uma única AI_Call as novas tentativas e os modelos reserva de um mesmo pedido.
7. IF o pedido termina sem chamar o LLM (pedido inválido, despensa vazia, `no_expiring` ou `no_candidates`), THEN THE AI_Quota_Guard SHALL não registrar AI_Call.
8. THE Database SHALL permitir que o usuário autenticado leia apenas as próprias linhas de `ai_usage`, e SHALL impedir que ele insira, altere ou apague linhas dessa tabela.
9. WHERE o usuário é Admin_User, THE AI_Quota_Guard SHALL não aplicar o Daily_Limit.
10. THE Recipe_Generator SHALL enviar ao LLM `max_tokens` igual a 8192, e THE Substitution_Service SHALL enviar `max_tokens` igual a 2048.
11. IF a Pantry tem mais Active_Pantry_Items que o Prompt_Pantry_Cap, THEN THE Recipe_Generator SHALL enviar ao LLM só Prompt_Pantry_Cap itens, com os Near_Expiry_Items primeiro e os demais por `expires_at` crescente.
12. WHEN o usuário abre a tela de receitas, THE FitChef_App SHALL exibir quantas AI_Calls restam no Quota_Day atual.
13. WHEN o FitChef_App recebe o código `quota_exceeded`, THE FitChef_App SHALL exibir que o limite diário foi atingido e o horário em que ele volta.
14. WHEN o FitChef_App recebe o código `cooldown`, THE FitChef_App SHALL desabilitar o botão de gerar e mostrar uma contagem regressiva dos segundos que faltam.

### Requirement 9: Avisos em Pop-up

**User Story:** Como usuário, quero ver um pop-up claro quando atingir o limite diário da IA ou quando algo der errado, para entender o que aconteceu e o que fazer em seguida.

#### Acceptance Criteria

1. WHEN o FitChef_App recebe o código `quota_exceeded`, THE FitChef_App SHALL abrir o Notice_Dialog com o título "Limite diário atingido", as AI_Calls usadas sobre o Daily_Limit (ex.: "20 de 20") e o tempo até o próximo Quota_Day.
2. WHEN o Notice_Dialog de `quota_exceeded` está aberto, THE FitChef_App SHALL oferecer a ação "Ver receitas salvas", que fecha o pop-up e aplica o filtro de receitas salvas.
3. WHEN uma Notice_Source termina com um Handled_Code de erro, THE FitChef_App SHALL abrir o Notice_Dialog com tom `error` e com o título e a mensagem do Notice_Catalog.
4. WHEN uma Notice_Source termina com um Handled_Code de motivo, THE FitChef_App SHALL abrir o Notice_Dialog com tom `warn` e com o título e a mensagem do Notice_Catalog.
5. WHERE o Notice_Catalog define uma ação para o Handled_Code, THE Notice_Dialog SHALL exibir um botão com essa ação ao lado de "Entendi".
6. IF a Notice_Source termina com um código que não é Handled_Code, THEN THE FitChef_App SHALL abrir o Notice_Dialog com uma mensagem genérica da Notice_Source e a ação "Tentar de novo".
7. WHEN o usuário toca em "Entendi", no fundo escurecido, na tecla Esc ou no botão voltar do Android, THE Notice_Dialog SHALL fechar sem executar a ação.
8. WHILE o Notice_Dialog está aberto, THE FitChef_App SHALL marcá-lo como modal para leitores de tela e anunciar o título e a mensagem.
9. IF um novo aviso chega enquanto o Notice_Dialog está aberto, THEN THE FitChef_App SHALL substituir o conteúdo pelo aviso novo.
10. THE FitChef_App SHALL manter dentro do formulário, sem Notice_Dialog, as mensagens de validação de campos da Pantry e do Nutrition_Profile.
11. WHEN uma Notice_Source termina com sucesso, THE FitChef_App SHALL exibir a confirmação na própria tela, sem Notice_Dialog.
12. WHEN o usuário toca na ação "Entrar novamente" do aviso `unauthorized`, THE FitChef_App SHALL encerrar a sessão e abrir a tela de login.
13. WHILE o usuário não tem AI_Calls restantes no Quota_Day atual e não é Admin_User, THE FitChef_App SHALL exibir o botão de gerar desabilitado com o texto "Limite de hoje atingido".

### Requirement 10: Demonstrativo de Uso do Gemini e Alerta por Email

**User Story:** Como administrador, quero ver quanto da cota gratuita do Gemini já foi usada hoje e receber um email quando faltar 10% ou menos, para não ser pego de surpresa com a IA parada.

#### Acceptance Criteria

1. WHEN o LLM_Client recebe a resposta de uma tentativa HTTP ao provedor, THE LLM_Client SHALL registrar um LLM_Usage_Event com o modelo, a função de origem, o status HTTP e os tokens do campo `usage`.
2. IF a resposta do provedor não traz o campo `usage`, THEN THE LLM_Client SHALL registrar o LLM_Usage_Event com os tokens nulos.
3. IF o registro do LLM_Usage_Event falha, THEN THE LLM_Client SHALL devolver ao usuário a mesma resposta que devolveria sem a falha.
4. THE Database SHALL bloquear a leitura e a escrita das tabelas de uso e de alertas para os papéis `anon` e `authenticated`.
5. WHEN o Admin_User abre o Usage_Dashboard, THE FitChef_App SHALL exibir, para cada modelo usado no Provider_Day atual, as requisições feitas, o Model_Daily_Limit, as requisições restantes, a porcentagem restante e os tokens de entrada e de saída.
6. WHERE um modelo não tem Model_Daily_Limit configurado, THE Usage_Dashboard SHALL exibir as requisições e os tokens com o texto "limite não configurado", sem porcentagem.
7. WHEN o Admin_User salva um Model_Daily_Limit inteiro entre 1 e 1.000.000, THE FitChef_App SHALL persistir o valor para o modelo.
8. IF o Admin_User envia um Model_Daily_Limit que não é inteiro entre 1 e 1.000.000, THEN THE FitChef_App SHALL rejeitar o valor e exibir uma mensagem de validação.
9. WHEN um LLM_Usage_Event deixa as requisições restantes de um modelo menores ou iguais ao Low_Quota_Threshold, THE Usage_Alerter SHALL enviar um email de cota baixa ao Alert_Recipient, uma vez por modelo e por Provider_Day.
10. WHEN o provedor responde 429 a uma tentativa, THE Usage_Alerter SHALL enviar um email de cota esgotada ao Alert_Recipient, uma vez por modelo e por Provider_Day.
11. IF o envio do email falha, THEN THE Usage_Alerter SHALL manter o alerta como não enviado, para nova tentativa no próximo LLM_Usage_Event.
12. IF o segredo `RESEND_API_KEY` não está definido, THEN THE Usage_Alerter SHALL não enviar emails, e THE Usage_Dashboard SHALL exibir "Alerta por email não configurado".
13. THE Usage_Alerter SHALL incluir no email o modelo, as requisições usadas sobre o Model_Daily_Limit, a porcentagem restante e o horário de Brasília em que a cota volta, sem incluir chaves ou segredos.
14. THE Usage_Dashboard SHALL informar que os números são contados pelo app e podem diferir do Google AI Studio quando a mesma chave é usada fora do app.
15. IF quem pede os dados do Usage_Dashboard não é Admin_User, THEN THE FitChef_App SHALL responder 403 sem dados de uso.
16. THE Usage_Alerter SHALL marcar o alerta como enviado numa operação atômica, de modo que pedidos simultâneos enviem no máximo um email por modelo, tipo de alerta e Provider_Day.
17. THE Usage_Alerter SHALL calcular o Provider_Day no fuso `America/Los_Angeles`, inclusive nas trocas de horário de verão.
18. WHEN o Admin_User salva um Alert_Recipient em formato de email válido, THE FitChef_App SHALL persistir o novo destinatário.

### Requirement 11: Nomes Regionais de Alimentos

**User Story:** Como usuário, quero que o app entenda que "aipim", "macaxeira" e "mandioca" são o mesmo alimento, para que minhas restrições e as regras de porção funcionem com o nome que eu uso na minha região.

#### Acceptance Criteria

1. IF um ingrediente de uma Recipe pertence ao mesmo Synonym_Group de uma Restriction, THEN THE Recipe_Generator SHALL descartar essa Recipe, mesmo quando os nomes escritos são diferentes.
2. IF um ingrediente de uma Recipe pertence ao mesmo Synonym_Group de um termo de uma restrição pronta marcada, THEN THE Recipe_Generator SHALL descartar essa Recipe.
3. WHEN o Substitution_Service filtra os candidatos à troca, THE Substitution_Service SHALL descartar os itens que pertencem ao mesmo Synonym_Group de uma Restriction ou de um termo de restrição pronta.
4. WHEN o Recipe_Generator define a Portion_Category de um ingrediente, THE Recipe_Generator SHALL atribuir a Portion_Category do Synonym_Group quando o nome pertence a um.
5. THE Recipe_Generator SHALL instruir o LLM a usar o nome do ingrediente exatamente como está cadastrado no Pantry_Item correspondente.
6. WHERE o Almost_Mode está ativo, IF um ingrediente ausente pertence ao mesmo Synonym_Group de um Active_Pantry_Item, THEN THE Recipe_Generator SHALL tratar esse ingrediente como em estoque, referenciando esse Active_Pantry_Item.
7. THE FitChef_App SHALL reconhecer os nomes de um Synonym_Group sem diferenciar maiúsculas, minúsculas e acentos.

### Requirement 12: Importação da Despensa por QR Code de NFC-e do RJ

**User Story:** Como usuário do Rio de Janeiro, quero escanear o QR Code do cupom do mercado para importar os itens da compra, para não cadastrar tudo à mão.

#### Acceptance Criteria

1. WHEN o usuário aponta a câmera para um NFCe_QR, THE FitChef_App SHALL ler o conteúdo do QR Code e enviá-lo ao NFCe_Import_Service.
2. IF o conteúdo do NFCe_QR não tem um Allowed_Host, o caminho de consulta de NFC-e e uma NFCe_Key de 44 dígitos com UF igual a 33, THEN THE NFCe_Import_Service SHALL rejeitar a importação com um erro de QR inválido, sem buscar nenhuma URL.
3. IF a NFCe_Key tem UF diferente de 33, THEN THE NFCe_Import_Service SHALL rejeitar a importação informando que só o Rio de Janeiro é aceito nesta versão.
4. THE NFCe_Import_Service SHALL buscar o cupom somente em um Allowed_Host, usando a URL validada a partir do NFCe_QR.
5. WHEN a Sefaz responde o cupom, THE NFCe_Import_Service SHALL extrair a descrição, a quantidade e a unidade de cada NFCe_Item.
6. THE NFCe_Import_Service SHALL converter a unidade de cada NFCe_Item para uma Supported_Unit, usando `un` quando a unidade do cupom não corresponder a nenhuma.
7. WHEN o NFCe_Import_Service devolve os NFCe_Items, THE FitChef_App SHALL exibi-los como Review_Items editáveis antes de qualquer gravação.
8. WHEN o usuário confirma os Review_Items, THE FitChef_App SHALL validar cada um com as regras de Pantry_Item e persistir os válidos como Pantry_Items do usuário.
9. IF o usuário já importou a mesma NFCe_Key, THEN THE NFCe_Import_Service SHALL não duplicar os itens dessa importação.
10. IF a Sefaz não responde dentro do tempo limite ou responde com erro, THEN THE NFCe_Import_Service SHALL retornar um erro que informa a indisponibilidade, sem gravar nada.
11. IF a resposta da Sefaz não contém itens reconhecíveis, THEN THE NFCe_Import_Service SHALL retornar um erro informando que não foi possível ler os itens do cupom.
12. IF a requisição ao NFCe_Import_Service não tem usuário autenticado, THEN THE NFCe_Import_Service SHALL responder 401 sem buscar nenhuma URL.
13. IF o usuário nega a permissão de câmera, THEN THE FitChef_App SHALL explicar que a permissão é necessária e oferecer abrir as configurações.
