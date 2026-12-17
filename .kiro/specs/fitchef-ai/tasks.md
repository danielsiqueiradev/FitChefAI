# Implementation Plan

## Overview

Plano de implementação do FitChef AI. As tarefas 1 a 9 formam a base, que já está pronta. A tarefa 10 adiciona as regras de porcionamento do Requirement 7, e a 10.1 já foi feita. A tarefa 12 adiciona o limite de uso da IA do Requirement 8. A tarefa 14 adiciona os avisos em pop-up do Requirement 9. A tarefa 16 adiciona o demonstrativo de uso do Gemini e o alerta por email do Requirement 10. A tarefa 18 adiciona os nomes regionais de alimentos do Requirement 11. A tarefa 20 adiciona a importação da despensa por QR Code de NFC-e do RJ do Requirement 12.

## Tasks

- [x] 1. Configurar o projeto e as ferramentas
  - Criar o app Expo com TypeScript, Expo Router e NativeWind
  - Inicializar o Supabase local (`supabase init`) com as pastas `supabase/migrations` e `supabase/functions`
  - Configurar Vitest e fast-check, com script de teste de execução única
  - Criar as pastas `src/domain`, `src/services` e `supabase/functions/_shared`
  - _Requirements: 1.1, 2.1, 6.1_

- [x] 2. Criar o banco de dados e a função de consumo
  - [x] 2.1 Escrever a migração das tabelas e da RLS
    - Criar `user_nutrition_profiles`, `pantry_items` e `generated_recipes` conforme o design
    - Adicionar `archived_at`, o check de unidades e o check de `meal_type`
    - Habilitar RLS e criar políticas com `USING` e `WITH CHECK` por `user_id`
    - _Requirements: 1.1, 1.2, 2.1, 6.1, 6.2_
  - [x] 2.2 Escrever a função `consume_recipe`
    - Validar `auth.uid()`, rejeitar receita inexistente, de outro usuário ou já cozinhada
    - Bloquear itens com `FOR UPDATE`, subtrair quantidades e ignorar ingredientes com `in_stock` falso
    - Zerar e preencher `archived_at` quando o resultado for menor ou igual a zero
    - Levantar `insufficient_stock` e desfazer tudo quando o estoque não bastar
    - Preencher `cooked_at` e retornar itens atualizados e macros
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 6.3, 6.4_
  - [ ]* 2.3 Escrever testes de integração e smoke do banco
    - Verificar RLS habilitada nas três tabelas em `pg_class`
    - Verificar isolamento entre dois usuários e rejeição de `consume_recipe` sem autenticação ou sobre receita alheia
    - Verificar atomicidade com falha forçada no meio da baixa
    - _Requirements: 5.3, 6.1, 6.2, 6.3, 6.4_

- [x] 3. Implementar a lógica de domínio do app
  - [x] 3.1 Criar tipos e validações de despensa e perfil
    - Definir `Unit`, `PantryItem`, `NutritionProfileInput` e `ValidationResult`
    - Implementar `validatePantryInput` e `validateProfileInput`
    - _Requirements: 1.1, 1.3, 2.1, 2.2, 2.3_
  - [ ]* 3.2 Escrever property test para validação de item da despensa
    - **Property 1: Validação de item da despensa**
    - **Validates: Requirements 1.1, 1.3**
  - [ ]* 3.3 Escrever property test para validação do perfil nutricional
    - **Property 4: Validação do perfil nutricional**
    - **Validates: Requirements 2.2, 2.3**
  - [x] 3.4 Implementar `sortPantry` e `isNearExpiry`
    - Ordenar por `expires_at` crescente com nulos ao final
    - Marcar como próximo do vencimento itens com validade até 3 dias após a data de referência, incluindo vencidos
    - _Requirements: 1.6, 1.7_
  - [ ]* 3.5 Escrever property test para ordenação da despensa
    - **Property 2: Ordenação da despensa**
    - **Validates: Requirements 1.6**
  - [ ]* 3.6 Escrever property test para destaque de vencimento próximo
    - **Property 3: Destaque de vencimento próximo**
    - **Validates: Requirements 1.7**

- [x] 4. Checkpoint - banco e domínio
  - Garantir que todos os testes passam e que as migrações aplicam em um Supabase local limpo. Perguntar ao usuário se houver dúvidas.

- [x] 5. Implementar a lógica compartilhada de receitas
  - [x] 5.1 Definir tipos de `Recipe` e implementar `parseRecipes`
    - Validar o Recipe_Schema, incluindo a consistência entre `in_stock` e `pantry_item_id`
    - Expor o JSON Schema usado em Structured Outputs
    - _Requirements: 3.1, 3.2, 3.3, 3.9, 4.2, 4.3_
  - [ ]* 5.2 Escrever property test para conformidade com o Recipe_Schema
    - **Property 5: Conformidade com o Recipe_Schema**
    - **Validates: Requirements 3.1, 3.2, 3.3, 4.2, 4.3**
  - [x] 5.3 Implementar `filterRecipes`
    - Aplicar regras de estoque, unidade, quantidade, Basic_Staples, restrições e limiar de 80% no Almost_Mode
    - Normalizar caixa e acentos na comparação de restrições
    - _Requirements: 3.4, 3.5, 3.6, 3.7, 4.1, 4.4, 4.5_
  - [ ]* 5.4 Escrever property test para respeito ao estoque
    - **Property 6: Recipes aceitas respeitam o estoque**
    - **Validates: Requirements 3.4, 3.5, 3.7**
  - [ ]* 5.5 Escrever property test para respeito às restrições
    - **Property 7: Recipes aceitas respeitam as restrições**
    - **Validates: Requirements 3.6, 4.5**
  - [ ]* 5.6 Escrever property test para o limiar de 80%
    - **Property 8: Limiar de 80% no Almost_Mode**
    - **Validates: Requirements 4.1, 4.4**
  - [x] 5.7 Implementar `computeConsumption` como modelo de referência
    - Subtrair quantidades, zerar e arquivar quando menor ou igual a zero, ignorar ingredientes `in_stock` falso
    - Retornar `insufficient_stock` sem modificar a despensa
    - _Requirements: 5.1, 5.4, 5.5, 5.8_
  - [ ]* 5.8 Escrever property test para baixa de estoque correta
    - **Property 9: Baixa de estoque correta**
    - **Validates: Requirements 5.1, 5.4, 5.8**
  - [ ]* 5.9 Escrever property test para estoque insuficiente
    - **Property 10: Estoque insuficiente não altera nada**
    - **Validates: Requirements 5.5**

- [x] 6. Implementar a Edge Function `fitchef-generate-recipes`
  - [x] 6.1 Implementar `buildPrompt` e o cliente do LLM
    - Incluir Active_Pantry_Items, Near_Expiry_Items, Restrictions, metas de macros, Meal_Type e Almost_Mode no prompt
    - Chamar o LLM com `temperature: 0.0` e Structured Outputs, lendo a chave de uma variável de ambiente
    - _Requirements: 2.4, 3.8, 3.11_
  - [x] 6.2 Implementar o handler da função
    - Responder 401 sem usuário autenticado
    - Carregar perfil e Active_Pantry_Items; retornar `empty_pantry` sem chamar o LLM quando vazia
    - Chamar o LLM, aplicar `parseRecipes` e `filterRecipes`, e retornar erros estruturados conforme o design
    - Gravar as Recipes aceitas em `generated_recipes`
    - _Requirements: 2.4, 3.1, 3.9, 3.10, 6.3_
  - [ ]* 6.3 Escrever testes de exemplo e de borda da função
    - Verificar `temperature` 0.0 e Structured Outputs no payload
    - Verificar que o prompt contém os Near_Expiry_Items
    - Verificar 401 sem JWT, despensa vazia sem chamada ao LLM e JSON inválido do LLM
    - _Requirements: 3.8, 3.9, 3.10, 3.11, 6.3_

- [x] 7. Checkpoint - backend de receitas
  - Garantir que todos os testes passam. Perguntar ao usuário se houver dúvidas.

- [x] 8. Implementar os serviços e as telas do app
  - [x] 8.1 Configurar cliente Supabase e autenticação
    - Criar o cliente com variáveis de ambiente do Expo e telas de login e cadastro
    - _Requirements: 6.2, 6.3_
  - [x] 8.2 Implementar serviço e telas de despensa
    - CRUD de Pantry_Items usando `validatePantryInput`
    - Lista ordenada com `sortPantry` e destaque visual com `isNearExpiry`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_
  - [x] 8.3 Implementar serviço e tela de perfil nutricional
    - Formulário de objetivo, metas e restrições com `validateProfileInput`
    - _Requirements: 2.1, 2.2, 2.3_
  - [x] 8.4 Implementar a tela de geração de receitas
    - Seletor de Meal_Type, toggle do Almost_Mode e chamada à Edge Function
    - Cartões de Recipe com macros, ingredientes e itens faltantes sinalizados
    - Mensagens para despensa vazia, nenhuma receita aceita e falha do LLM
    - _Requirements: 3.1, 3.9, 3.10, 4.1, 4.2_
  - [x] 8.5 Implementar o botão "Fiz essa receita" e o resumo de consumo
    - Chamar `consume_recipe`, exibir macros consumidos e estoque atualizado
    - Tratar `insufficient_stock` e `already_cooked`
    - _Requirements: 5.1, 5.2, 5.5, 5.6, 5.7_
  - [ ]* 8.6 Escrever testes de integração do consumo e das telas
    - Comparar `consume_recipe` com `computeConsumption` em cenários gerados
    - Testar com React Native Testing Library o fluxo de "Fiz essa receita" e o destaque de vencimento
    - _Requirements: 1.7, 5.1, 5.4, 5.7_

- [x] 9. Checkpoint final
  - Garantir que todos os testes passam e que o fluxo completo funciona contra o Supabase local. Perguntar ao usuário se houver dúvidas.

- [ ] 10. Implementar as regras de porcionamento
  - [x] 10.1 Enviar a despensa ao LLM em Small_Unit
    - `toSmallUnits` em `unit-normalize.ts` converte kg→g e l→ml com inteiros; o handler aplica antes de `buildPrompt`
    - `normalizeUnits` converte a resposta de volta; a tela mostra abaixo de 1 kg/1 l em g/ml
    - _Requirements: 7.1, 7.2_
  - [ ]* 10.2 Escrever property test da ida e volta da Small_Unit
    - **Property 11: Ida e volta da Small_Unit**
    - **Validates: Requirements 7.1, 7.2**
  - [ ] 10.3 Criar `portion-rules.ts` com `portionCategory` e `PORTION_RANGES`
    - Termos por categoria conforme o design, com nome normalizado; `seasoning` primeiro e `carb_cooked` antes de `carb_dry`; Basic_Staples como `seasoning`
    - Exportar `MINIMUM_AMOUNT = 5`
    - _Requirements: 7.14, 7.16_
  - [ ]* 10.4 Escrever property test da classificação
    - **Property 14: Classificação independente de caixa e acentos**
    - **Validates: Requirements 7.14**
  - [ ] 10.5 Implementar `portionViolations` e `filterByPortion`
    - `Number.isInteger(quantity)` em g, ml e un para todo ingrediente que não é Basic_Staple, incluindo os de categoria `other`
    - Em g ou ml, barrar quantidade menor que `MINIMUM_AMOUNT` quando o ingrediente não é `seasoning`
    - Ovo inteiro maior ou igual a 1; Portion_Amount dentro da faixa por categoria e unidade; sem faixa em un, colher e xícara
    - Retornar a contagem de Recipes descartadas pelas regras
    - _Requirements: 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.15, 7.16, 7.17_
  - [ ]* 10.6 Escrever property test do filtro de porções
    - **Property 12: Filtro de porções igual ao modelo de referência**
    - **Validates: Requirements 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.15, 7.16, 7.17**
  - [ ] 10.7 Implementar `insufficientForPortion` e `portionRules` no prompt
    - Marcar no item da despensa "insuficiente para ingrediente principal"
    - Adicionar as Portion_Rules com os exemplos certo e errado e a instrução de tratar como cru quando o nome não diz o estado
    - _Requirements: 7.4, 7.11_
  - [ ]* 10.8 Escrever property test da marcação de estoque insuficiente
    - **Property 13: Marcação de estoque insuficiente**
    - **Validates: Requirements 7.11**
  - [ ] 10.9 Integrar no handler e mudar o Default_Servings
    - Aplicar `filterByPortion` depois de `parseRecipes` e antes de `normalizeUnits`
    - Retornar `reason: 'insufficient_portion_stock'` quando tudo for descartado e ao menos uma Recipe falhar nas Portion_Rules
    - Mudar `DEFAULT_AI_PREFERENCES.servings` para 1
    - _Requirements: 7.3, 7.12_
  - [ ] 10.10 Exibir o aviso no app
    - Tratar o novo `reason` em `generateRecipes` e na tela de receitas, com sugestão de comprar ou usar o Almost_Mode
    - _Requirements: 7.13_
  - [ ]* 10.11 Escrever testes de exemplo do porcionamento
    - Default_Servings 1, texto das regras no prompt, `reason` no handler com dependências falsas, mensagem do app, ingredientes em un, colher e xícara
    - Exemplos: "0.5 un" de tomate recusado, "2 g de frango" recusado, "3 g de alho" e "2 g de sal" aceitos
    - _Requirements: 7.3, 7.4, 7.12, 7.13, 7.15, 7.16, 7.17_

- [ ] 11. Checkpoint - porcionamento
  - Rodar vitest e os dois `tsc`, testar ao vivo com o Gemini, publicar `fitchef-generate-recipes`, atualizar o README e fazer commit. Perguntar ao usuário se houver dúvidas.

- [ ] 12. Implementar o limite de uso da IA
  - [ ] 12.1 Criar `_shared/ai-quota.ts`
    - Constantes `AI_DAILY_LIMIT = 20`, `AI_COOLDOWN_S = 10`, `PROMPT_PANTRY_CAP = 80`
    - `quotaDecision`, `refund`, `quotaDay` (America/Sao_Paulo), `capPantryForPrompt` e `remainingLabel`
    - _Requirements: 8.2, 8.3, 8.5, 8.9, 8.11, 8.12_
  - [ ]* 12.2 Escrever property test da cota diária
    - **Property 15: A cota diária nunca é ultrapassada**
    - **Validates: Requirements 8.2, 8.9**
  - [ ]* 12.3 Escrever property test do cooldown
    - **Property 16: Cooldown entre chamadas aceitas**
    - **Validates: Requirements 8.3**
  - [ ]* 12.4 Escrever property test de reservar e devolver
    - **Property 17: Reservar e devolver não muda a contagem**
    - **Validates: Requirements 8.5**
  - [ ]* 12.5 Escrever property test da despensa limitada no prompt
    - **Property 18: Despensa do prompt limitada e com vencimento primeiro**
    - **Validates: Requirements 8.11**
  - [ ] 12.6 Escrever a migração `20250101000009_create_ai_usage.sql`
    - Tabela `ai_usage` com RLS só de leitura da própria linha
    - Funções `reserve_ai_call` (upsert atômico com bloqueio da linha) e `refund_ai_call`, executáveis só por `service_role`
    - _Requirements: 8.4, 8.8_
  - [ ] 12.7 Adicionar `max_tokens` ao cliente do LLM
    - Parâmetro em `buildLlmRequestBody`/`callLlmJson`; 8192 nas receitas e 2048 nas trocas
    - _Requirements: 8.10_
  - [ ] 12.8 Integrar o AI_Quota_Guard no Recipe_Generator
    - Dependências `reserveAiCall` e `refundAiCall` no handler; reservar logo antes de `callLlm`, depois dos atalhos sem LLM
    - Responder 429 `quota_exceeded`/`cooldown` e 503 `quota_unavailable`; devolver a AI_Call em `llm_unavailable`
    - Aplicar `capPantryForPrompt` à despensa do prompt; checar Admin_User em `app_admins`
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 8.9, 8.11_
  - [ ] 12.9 Integrar o AI_Quota_Guard no Substitution_Service
    - Reservar depois do atalho `no_candidates`; mesmos códigos e devolução
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7_
  - [ ]* 12.10 Escrever testes de exemplo dos handlers
    - Reserva antes do LLM, uma reserva com novas tentativas, nenhuma nos atalhos, 429, devolução e `max_tokens` no payload
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 8.10_
  - [ ] 12.11 Mostrar a cota no app
    - `getAiUsageToday()` e "N de 20 gerações hoje" no painel de gerar
    - Mapear `quota_exceeded` (mensagem com horário de volta) e `cooldown` (botão desabilitado com contagem regressiva) em `generateRecipes` e `suggestSubstitutes`
    - _Requirements: 8.12, 8.13, 8.14_
  - [ ]* 12.12 Escrever testes de integração do banco
    - 20 chamadas paralelas de `reserve_ai_call` sem passar do limite; usuário sem permissão de escrita nem de executar as funções; SQL igual a `quotaDecision`
    - _Requirements: 8.4, 8.8_

- [ ] 13. Checkpoint - limite de IA
  - Rodar vitest e os dois `tsc`, aplicar a migração 0009, publicar `fitchef-generate-recipes` e `suggest-substitute`, atualizar o README e fazer commit. Perguntar ao usuário se houver dúvidas.

- [ ] 14. Implementar os avisos em pop-up
  - [ ] 14.1 Criar `src/domain/notices.ts`
    - Tipos `NoticeSource`, `NoticeAction` e `Notice`; `noticeFor` com o Notice_Catalog do design; `quotaNotice` e `untilReset`
    - Mover para lá os textos de `resultMessage`, `consumeErrorMessage` e dos erros de lista de compras e avaliação
    - _Requirements: 9.1, 9.3, 9.4, 9.5, 9.6_
  - [ ]* 14.2 Escrever property test do catálogo completo
    - **Property 19: Catálogo de avisos completo**
    - **Validates: Requirements 9.3, 9.4**
  - [ ]* 14.3 Escrever property test do aviso genérico
    - **Property 20: Código desconhecido vira aviso genérico**
    - **Validates: Requirements 9.6**
  - [ ]* 14.4 Escrever property test do pop-up do limite
    - **Property 21: Pop-up do limite com uso e tempo até a volta**
    - **Validates: Requirements 9.1**
  - [ ] 14.5 Padronizar os códigos nos serviços
    - `generateRecipes`, `suggestSubstitutes`, `consumeRecipe` e serviços da lista de compras devolvem Handled_Code, incluindo `network` e os campos do 429
    - _Requirements: 9.3, 9.4, 9.6_
  - [ ] 14.6 Criar `NoticeDialog` e `useNotice`
    - Modal com tom, título, mensagem, "Entendi" e botão de ação; fechar por botão, fundo, Esc e voltar sem executar a ação
    - `accessibilityViewIsModal`, título como header e mensagem em live region; novo aviso substitui o aberto
    - _Requirements: 9.5, 9.7, 9.8, 9.9_
  - [ ] 14.7 Usar o pop-up na tela de receitas
    - Gerar, trocar, "Fiz essa receita", "Jogar o que falta na lista" e avaliação abrem o Notice_Dialog em erro ou motivo; sucesso continua na tela
    - Ações: tentar de novo, entrar novamente (signOut e login), abrir despensa, cadastrar itens, ativar Modo Quase e ver salvas
    - Botão de gerar desabilitado com "Limite de hoje atingido" quando a cota zerar (exceto admin)
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.11, 9.12, 9.13_
  - [ ] 14.8 Usar o pop-up na lista de compras
    - Erros ao adicionar, marcar, remover e guardar na despensa abrem o Notice_Dialog com a origem `shopping`
    - Validação dos formulários da despensa e do perfil continua inline
    - _Requirements: 9.3, 9.10, 9.11_
  - [ ]* 14.9 Escrever testes de exemplo do pop-up
    - Ações do pop-up de limite, fechar sem executar a ação, acessibilidade, troca de conteúdo, "Entrar novamente", sucesso sem pop-up e botão desabilitado
    - _Requirements: 9.2, 9.5, 9.7, 9.8, 9.9, 9.11, 9.12, 9.13_
  - [ ] 14.10 Pré-visualizar e conferir
    - Rota temporária com api falsa para o pop-up de limite e de erro, captura de tela, e remover a rota antes do commit
    - _Requirements: 9.1, 9.3_

- [ ] 15. Checkpoint - avisos
  - Rodar vitest e `tsc`, gerar o build web, atualizar o README e fazer commit. Perguntar ao usuário se houver dúvidas.

- [ ] 16. Implementar o demonstrativo de uso do Gemini e o alerta por email
  - [ ] 16.1 Criar `_shared/llm-usage.ts`
    - `providerDay`, `providerResetAt`, `readUsage`, `summarizeUsage`, `validateDailyLimit`, `alertDecision` e `alertEmail`
    - _Requirements: 10.2, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.13, 10.17_
  - [ ]* 16.2 Escrever property test do resumo de uso
    - **Property 23: Resumo de uso igual à soma dos eventos**
    - **Validates: Requirements 10.5, 10.6**
  - [ ]* 16.3 Escrever property test da validação do limite diário
    - **Property 24: Validação do limite diário**
    - **Validates: Requirements 10.7, 10.8**
  - [ ]* 16.4 Escrever property test da decisão de alerta
    - **Property 25: Decisão de alerta**
    - **Validates: Requirements 10.9, 10.10**
  - [ ]* 16.5 Escrever property test do conteúdo do email
    - **Property 26: Email sem segredos e com os dados da cota**
    - **Validates: Requirements 10.13**
  - [ ]* 16.6 Escrever property test do Provider_Day
    - **Property 27: Provider_Day no fuso do Pacífico**
    - **Validates: Requirements 10.17**
  - [ ] 16.7 Escrever a migração `20250101000010_create_llm_usage.sql`
    - Tabelas `llm_usage_events` e `llm_usage_alerts` com RLS sem políticas e grants revogados de `anon` e `authenticated`
    - Colunas `model_daily_limits` e `alert_email` em `llm_settings`
    - _Requirements: 10.4, 10.7, 10.16, 10.18_
  - [ ] 16.8 Adicionar `onAttempt` ao LLM_Client
    - Chamar em cada tentativa HTTP (sucesso, erro HTTP e falha de rede) com modelo, status e `usage`; erro em `onAttempt` não muda a resposta
    - _Requirements: 10.1, 10.2, 10.3_
  - [ ]* 16.9 Escrever property test dos eventos por tentativa
    - **Property 22: Um evento por tentativa HTTP**
    - **Validates: Requirements 10.1**
  - [ ] 16.10 Implementar `recordUsage` e o envio pelo Resend
    - Inserir o evento, contar o dia do modelo, decidir o alerta, deduplicar com `insert ... on conflict do nothing` e apagar a linha se o envio falhar
    - Pular o envio sem `RESEND_API_KEY`; usar `EdgeRuntime.waitUntil` nas funções `fitchef-generate-recipes`, `suggest-substitute` e no teste do admin
    - _Requirements: 10.1, 10.9, 10.10, 10.11, 10.12, 10.13, 10.16_
  - [ ] 16.11 Adicionar as ações `usage`, `save_limits` e `save_alert_email` em `admin-llm-config`
    - Resumo do dia, últimos 7 dias, `email_configured` e `alert_email`; validação dos limites e do email; 403 para quem não é admin
    - _Requirements: 10.5, 10.6, 10.7, 10.8, 10.12, 10.15, 10.18_
  - [ ] 16.12 Criar a seção "Uso da IA" na tela `admin-ai.tsx`
    - Cartão por modelo com barra (warn com 10% ou menos, danger em 0), tokens do dia, campo de limite e horário de volta em Brasília
    - Últimos 7 dias, campo do destinatário, aviso de que os números são do app e "Alerta por email não configurado" quando faltar a chave
    - _Requirements: 10.5, 10.6, 10.7, 10.8, 10.12, 10.14, 10.18_
  - [ ]* 16.13 Escrever testes de exemplo do uso e do alerta
    - Sem `usage`, falha ao registrar, 429, Resend falhando, sem `RESEND_API_KEY`, aviso do demonstrativo, 403 e salvar destinatário
    - _Requirements: 10.2, 10.3, 10.10, 10.11, 10.12, 10.14, 10.15, 10.18_
  - [ ]* 16.14 Escrever testes de integração do banco
    - Grants das tabelas de uso e deduplicação com alertas simultâneos
    - _Requirements: 10.4, 10.16_

- [ ] 17. Checkpoint - uso do Gemini
  - Rodar vitest e os dois `tsc`, aplicar a migração 0010, publicar as Edge Functions, conferir a tela de admin com uma prévia, atualizar o README e fazer commit
  - Pedir ao administrador para criar a conta no Resend e definir `RESEND_API_KEY` com `supabase secrets set`, e testar um alerta com limite baixo. Perguntar ao usuário se houver dúvidas.

- [ ] 18. Implementar os nomes regionais de alimentos
  - [ ] 18.1 Criar `_shared/synonyms.ts`
    - `SYNONYM_GROUPS` com os grupos do design, `synonymCanonical`, `sameFood` e `expandTerms`, com nomes normalizados
    - _Requirements: 11.7_
  - [ ] 18.2 Usar sinônimos no filtro de restrições e nas restrições prontas
    - `matchesRestriction` casa por Synonym_Group; `dietBlockedTerms` passa por `expandTerms`
    - _Requirements: 11.1, 11.2_
  - [ ]* 18.3 Escrever property test da restrição invariante a sinônimos
    - **Property 28: Restrição invariante a sinônimos**
    - **Validates: Requirements 11.1, 11.2, 11.7**
  - [ ] 18.4 Usar sinônimos na Portion_Category
    - `portionCategory` consulta o Synonym_Group antes das listas de termos
    - _Requirements: 11.4_
  - [ ]* 18.5 Escrever property test da categoria por sinônimo
    - **Property 29: Categoria de porção igual para sinônimos**
    - **Validates: Requirements 11.4, 11.7**
  - [ ] 18.6 Implementar `resolveSynonymMissing` no Almost_Mode e a frase do prompt
    - Reescrever o faltante que é sinônimo de um item em estoque, com unidade compatível e quantidade até o estoque; rodar antes de `filterRecipes`
    - Pedir no prompt o nome do ingrediente exatamente como está na despensa
    - _Requirements: 11.5, 11.6_
  - [ ]* 18.7 Escrever property test do Almost_Mode com sinônimo
    - **Property 30: Almost_Mode reconhece sinônimo em estoque**
    - **Validates: Requirements 11.6**
  - [ ] 18.8 Usar sinônimos nos candidatos à troca
    - O `Substitution_Service` descarta candidatos do mesmo grupo de uma restrição ou termo pronto
    - _Requirements: 11.3_
  - [ ]* 18.9 Escrever testes de exemplo dos nomes regionais
    - Troca respeitando sinônimo de restrição, frase do prompt e faltante reescrito no Almost_Mode
    - _Requirements: 11.3, 11.5, 11.6_

- [ ] 19. Checkpoint - nomes regionais
  - Rodar vitest e os dois `tsc`, publicar `fitchef-generate-recipes` e `suggest-substitute`, atualizar o README e fazer commit. Perguntar ao usuário se houver dúvidas.

- [ ] 20. Implementar a importação por QR Code de NFC-e do RJ
  - [ ] 20.1 Criar `_shared/nfce.ts`
    - `ALLOWED_HOSTS`, `parseNfceQr` (https, host do RJ, path, chave de 44 dígitos, UF 33), `parseNfceItems` e `normalizeNfceUnit`
    - _Requirements: 12.2, 12.3, 12.5, 12.6_
  - [ ]* 20.2 Escrever property test da validação do QR
    - **Property 31: Validação do QR da NFC-e do RJ**
    - **Validates: Requirements 12.2, 12.3, 12.4**
  - [ ]* 20.3 Escrever property test da normalização de unidade
    - **Property 32: Normalização de unidade do cupom**
    - **Validates: Requirements 12.6**
  - [ ]* 20.4 Escrever testes de exemplo de `parseNfceItems`
    - Páginas de consulta salvas, com itens, quantidades e unidades; página sem itens devolve vazio
    - _Requirements: 12.5, 12.11_
  - [ ] 20.5 Escrever a migração `20250101000011_create_nfce_imports.sql`
    - Tabela `nfce_imports` com chave `(user_id, nfce_key)` e RLS por `user_id`
    - _Requirements: 12.9_
  - [ ] 20.6 Implementar a Edge Function `import-nfce`
    - Autenticar (401 sem JWT, antes de qualquer fetch); `parseNfceQr`; fetch só no Allowed_Host com timeout; `parseNfceItems`; dedup por `nfce_key`
    - Códigos `invalid_qr`, `other_state`, `sefaz_unavailable`, `no_items` e `already_imported`
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.9, 12.10, 12.11, 12.12_
  - [ ]* 20.7 Escrever testes de exemplo do handler
    - Fetch preso ao Allowed_Host, QR de outro estado, Sefaz fora do ar, timeout, HTML sem itens, 401 e chave repetida
    - _Requirements: 12.4, 12.9, 12.10, 12.11, 12.12_
  - [ ] 20.8 Criar o serviço e a tela de importação no app
    - Instalar `expo-camera`; tela `import-nfce.tsx` com scanner de QR e tratamento de permissão negada
    - `importNfce(qr)` em `src/services/nfce.ts`; lista de Review_Items editáveis; salvar com `validatePantryInput` e `createPantryItem`; botão "Importar nota (RJ)" na Despensa
    - Mapear os erros no Notice_Dialog com a origem `nfce`
    - _Requirements: 12.1, 12.7, 12.8, 12.13_
  - [ ]* 20.9 Escrever testes de exemplo da tela
    - Revisão antes de salvar, gravação só dos válidos, permissão de câmera negada e aviso de chave repetida
    - _Requirements: 12.7, 12.8, 12.9, 12.13_

- [ ] 21. Checkpoint - importação de NFC-e
  - Rodar vitest e os dois `tsc`, aplicar a migração 0011, publicar `import-nfce`, testar com um QR real de um cupom do RJ, atualizar o README e fazer commit. Perguntar ao usuário se houver dúvidas.

## Notes

- Só o RJ (UF 33) é aceito nesta versão. O layout do cupom da Sefaz pode mudar, então a revisão do usuário antes de salvar é obrigatória.
- `expo-camera` precisa das permissões de câmera no `app.json` (iOS `NSCameraUsageDescription`, Android `CAMERA`).

- A tarefa 18.8 depende do Substitution_Service da Entrega 3.
- O dicionário de sinônimos é extensível: novos grupos entram só adicionando linhas em `SYNONYM_GROUPS`.

- A tarefa 16 precisa do segredo `RESEND_API_KEY`, que só o administrador pode criar. Sem ele, o demonstrativo funciona e o email fica desligado.

- A tarefa 14 depende das tarefas 12.11 (códigos de cota no app) e da Entrega 3 (troca e lista de compras).

- O limite de IA (tarefa 12) depende do Substitution_Service da Entrega 3 só na 12.9; as demais subtarefas não dependem dela.

- Tarefas com `*` são opcionais (testes).
- As faixas de porção valem por porção e são conferidas antes de `normalizeUnits`, quando as quantidades ainda estão em `g`, `ml` ou `un`.
- A Entrega 3 (lista de compras e Substituição Inteligente) segue sem commit e fica fora deste plano.

## Task Dependency Graph

```json
{
"waves": [
  { "id": 0, "tasks": ["1"] },
  { "id": 1, "tasks": ["2.1", "3.1", "5.1"] },
  { "id": 2, "tasks": ["2.2", "3.2", "3.3", "3.4", "5.2", "5.3", "5.7"] },
  { "id": 3, "tasks": ["2.3", "3.5", "3.6", "5.4", "5.5", "5.6", "5.8", "5.9", "6.1"] },
  { "id": 4, "tasks": ["4", "6.2"] },
  { "id": 5, "tasks": ["6.3", "7", "8.1"] },
  { "id": 6, "tasks": ["8.2", "8.3", "8.4"] },
  { "id": 7, "tasks": ["8.5"] },
  { "id": 8, "tasks": ["8.6", "9"] },
  { "id": 9, "tasks": ["10.1", "10.3"] },
  { "id": 10, "tasks": ["10.2", "10.4", "10.5", "10.7"] },
  { "id": 11, "tasks": ["10.6", "10.8", "10.9"] },
  { "id": 12, "tasks": ["10.10"] },
  { "id": 13, "tasks": ["10.11"] },
  { "id": 14, "tasks": ["11", "12.1", "12.6", "12.7"] },
  { "id": 15, "tasks": ["12.2", "12.3", "12.4", "12.5", "12.8", "12.9"] },
  { "id": 16, "tasks": ["12.10", "12.11", "12.12"] },
  { "id": 17, "tasks": ["13", "14.1"] },
  { "id": 18, "tasks": ["14.2", "14.3", "14.4", "14.5", "14.6"] },
  { "id": 19, "tasks": ["14.7", "14.8"] },
  { "id": 20, "tasks": ["14.9", "14.10"] },
  { "id": 21, "tasks": ["15", "16.1", "16.7", "16.8"] },
  { "id": 22, "tasks": ["16.2", "16.3", "16.4", "16.5", "16.6", "16.9", "16.10"] },
  { "id": 23, "tasks": ["16.11"] },
  { "id": 24, "tasks": ["16.12"] },
  { "id": 25, "tasks": ["16.13", "16.14"] },
  { "id": 26, "tasks": ["17", "18.1"] },
  { "id": 27, "tasks": ["18.2", "18.3", "18.4", "18.5", "18.6", "18.8"] },
  { "id": 28, "tasks": ["18.7", "18.9"] },
  { "id": 29, "tasks": ["19", "20.1", "20.5"] },
  { "id": 30, "tasks": ["20.2", "20.3", "20.4", "20.6", "20.8"] },
  { "id": 31, "tasks": ["20.7", "20.9"] },
  { "id": 32, "tasks": ["21"] }
]
}
```
