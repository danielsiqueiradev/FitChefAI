# FitChef AI

Aplicativo de despensa e nutrição fitness. Você cadastra o que tem em casa e define suas metas de macros e suas restrições alimentares. Um agente de IA (Google Gemini) sugere receitas que usam só o que está na despensa. Ao clicar em **"Fiz essa receita"**, o app dá baixa no estoque automaticamente.

**Demo:** https://fitchefai-mu.vercel.app

## Funcionalidades

### Conta e acesso
- Cadastro e login por e-mail e senha (Supabase Auth), com confirmação por e-mail.
- Telas de login e cadastro em tema escuro, com fontes Geist e Geist Mono, um card de exemplo de receita com macros, botão de mostrar e ocultar a senha e layout em duas colunas no desktop. As animações respeitam a opção "reduzir movimento" do sistema.
- Mensagens em português para e-mail já cadastrado, e-mail ainda não confirmado, senha curta e excesso de tentativas.
- Cada usuário só vê os próprios dados, por meio de Row Level Security nas tabelas.

### Despensa
- Cadastro, edição e remoção de itens com quantidade, unidade (`g`, `kg`, `ml`, `l`, `un`, `colher`, `xícara`) e validade opcional no formato `dd/mm/aaaa`. Tudo acontece num formulário dentro da própria tela.
- Quantidades aceitam vírgula ou ponto decimal e aparecem no formato brasileiro (ex.: `0,85 kg`).
- Busca por nome que ignora maiúsculas e acentos.
- Lista ordenada por validade. Itens vencidos ficam com borda vermelha e "Vencido". Itens que vencem em até 3 dias ficam com borda âmbar e "Vence hoje", "Vence amanhã" ou "Vence em N dias".
- Remover pede confirmação com um segundo toque.
- Atalho **Gerar receita** para a tela de receitas.

### Perfil nutricional
- Card da conta com **foto de perfil**, e-mail e botão **Sair**. Tocar no avatar escolhe uma imagem da galeria (recorte quadrado), que é enviada ao bucket `avatars` do Supabase Storage (cada usuário só mexe na própria pasta; leitura pública para exibir) e a URL fica salva no perfil. Sem foto, aparece a inicial do nome.
- Objetivo (`cutting`, `bulking` ou `maintenance`) em cards selecionáveis.
- Metas diárias de kcal, proteína, carboidrato e gordura.
- **Sugerir metas** a partir do peso atual (30–300 kg). Por kg de peso: cutting usa 26 kcal, 2,2 g de proteína e 0,8 g de gordura; bulking usa 38 kcal, 2,0 g e 1,0 g; manutenção usa 32 kcal, 1,8 g e 0,9 g. O carboidrato fica com as calorias que sobram. O peso é salvo no perfil.
- Resumo ao vivo com a distribuição das calorias entre os macros (proteína e carbo a 4 kcal/g, gordura a 9 kcal/g) e um aviso quando a soma fica mais de 5% acima ou abaixo da meta.
- **Peso e altura** com cálculo de **IMC** (peso ÷ altura²) e a faixa da OMS (abaixo do peso, peso normal, sobrepeso, obesidade).
- **Acompanhamento de peso**: cada vez que você salva o peso, o app registra um ponto no dia (um por dia; salvar de novo no mesmo dia atualiza) e desenha um gráfico de linha da evolução por data.
- Lista de restrições alimentares (alergias, intolerâncias e alimentos rejeitados). Receitas que contêm um item restrito são descartadas.

### Diário
- Aba própria com o seu consumo por dia: as receitas marcadas como feitas aparecem agrupadas pela data em que foram cozinhadas, da mais recente para a mais antiga.
- Cada card de receita tem um **"x" para excluir** a receita num toque. Vale nas telas de Receitas e Diário.
- Cada dia traz o total de macros (kcal, proteína, carboidrato e gordura) somado das receitas feitas naquele dia, e a seção abre e fecha na setinha.
- **Dicas de suplemento**: a partir do que falta das metas de hoje, o Diário sugere suplementos (whey/caseína para proteína, carbo rápido ou aveia, gordura boa, e creatina como dica fixa) com a dose aproximada. São dicas informativas, não substituem nutricionista.

### Geração de receitas com IA
- Nove tipos de refeição: café da manhã, colação, almoço, lanche, jantar, ceia, pré-treino, pós-treino e sobremesa. A colação é a refeição leve entre o café da manhã e o almoço, e a ceia é o lanche leve após o jantar. Em sobremesa, a IA cria doces fitness (porção pequena, pouco açúcar e mais proteína quando possível) e nunca sugere prato salgado.
- Cada pedido gera 3 receitas diferentes entre si, que evitam repetir as últimas 15 já sugeridas.
- As receitas usam só itens da despensa, mais os básicos: água, sal, pimenta e azeite/óleo.
- Itens próximos do vencimento têm prioridade, e o motivo aparece em cada receita.
- Cada receita traz tempo de preparo, dificuldade, ingredientes com quantidades, modo de preparo e macros (kcal, proteína, carboidrato, gordura).
- A resposta da IA é validada no servidor antes de chegar ao app. O servidor descarta receitas com ingredientes que não estão na despensa, com quantidade maior que o estoque ou com unidade incompatível. As unidades `g`↔`kg` e `ml`↔`l` são convertidas.
- A despensa vai para a IA em `g` e `ml` (1 kg de frango vira 1000 g; 1,5 l de leite vira 1500 ml). Assim a IA trabalha com números inteiros, como 150 g, em vez de frações como 0,1 kg. O servidor converte a resposta de volta para a unidade cadastrada antes de salvar e dar baixa no estoque. Na tela, quantidades abaixo de 1 kg ou 1 l aparecem em `g` ou `ml`.

### Tela de receitas
- **Suas receitas:** histórico de tudo o que a IA gerou, do mais recente ao mais antigo.
- **Gerar nova receita:** abre um painel com a refeição e o Modo Quase. As receitas novas entram no topo da lista.
- **Busca e filtros:** busca por nome da receita ou de ingrediente. Filtros: Todas, Salvas, Feitas, Alto em proteína, Low carb e Rápida.
- **Etiquetas automáticas:** a refeição; "Alto em proteína" quando a proteína dá ≥ 30% das kcal ou ≥ 30 g; "Low carb" quando o carboidrato dá ≤ 20% das kcal; "Rápida" quando o preparo leva até 15 min; "Feita" quando a receita já foi preparada.
- **Salvar:** marca a receita como favorita (`is_favorite`) e a mostra no filtro Salvas.
- **Despensa:** cada card mostra quantos ingredientes principais ainda estão na despensa hoje.
- **Detalhe:** macros por porção, ingredientes com quantidade (o que falta aparece como "comprar"), modo de preparo e o botão **Fiz essa receita**.

### Modos de geração
No painel **Gerar nova receita**, escolha o **Modo**. Cada modo tem regras no prompt e também um filtro no servidor, que descarta receitas fora da regra:

| Modo | O que faz | O que o servidor garante |
|---|---|---|
| **Marmita da semana** | Plano de batch cooking para 2 a 7 potes, cozinhando tudo de uma vez. O detalhe mostra a quantidade total e a quantidade por pote | Preparo de até 60 min; porções = número de potes; macros por pote |
| **Fecha macro** | Você digita quanto falta (ou toca em **Usar o que falta hoje**) e a IA monta 1 porção para cravar os números | Cada macro informado fica a no máximo ±5 g ou ±15% do alvo (kcal: ±50) |
| **15 minutos** | Para quem chegou cansado: uma panela, airfryer ou micro-ondas | Preparo de até 15 min e até 4 ingredientes principais |
| **Vence logo** | Usa os itens que vencem em até 3 dias. Na Despensa, o atalho **Usar antes que estrague** gera com um toque | Cada receita usa pelo menos um desses itens |

O modo fica gravado na receita (`generation_mode`) e vira etiqueta no card. A lista tem o filtro **Marmita**.

### Modo sugestão ("o que você quer comer?")
- No painel **Gerar nova receita**, escolha um desejo: massa, assado, grelhado, sopa ou caldo, salada, bowl, sanduíche ou wrap, com ovos, panela única ou algo doce. Também dá para escrever o prato em **Outro…** (até 60 caracteres, ex.: "strogonoff").
- Todas as receitas geradas passam a ser desse tipo, com o que está na despensa. Se faltar o ingrediente central (ex.: macarrão), a IA adapta (ex.: "macarrão" de abobrinha) e explica em cada receita como ela atende ao desejo.
- Se nada der certo, o app sugere ligar o Modo Quase para a IA indicar o que comprar.
- O texto livre é limpo no servidor (uma linha, sem aspas triplas) e vai para a IA como dado delimitado, sem poder mudar as regras.

### Na hora de cozinhar
- **Rendimento dinâmico:** no detalhe da receita, escolha 1, 2 ou 4 porções (ou o rendimento original). As quantidades são recalculadas na hora, e o **Fiz essa receita** desconta do estoque a quantidade escalada. A função `consume_recipe(p_recipe_id, p_servings)` aplica o fator e arredonda em 2 casas, igual ao modelo `computeConsumption`.
- **Modo Cozinha:** **Começar a preparar** abre um passo por tela, em tela cheia e com letras grandes. A primeira tela lista os ingredientes já escalados. Quando o passo cita um tempo ("asse por 25 minutos", "1 hora e 10 minutos", "de 3 a 4 min"), aparece um timer, e o celular vibra no fim. A tela não apaga enquanto o modo está aberto (`expo-keep-awake`).
- **Ficou bom?:** depois de fazer a receita, dê de 1 a 5 estrelas e deixe um comentário de até 280 caracteres. A nota aparece no card, e no filtro **Salvas** as mais bem avaliadas sobem para o topo.

### Modo "Faltou só um item"
- Aceita receitas em que pelo menos 80% dos ingredientes, sem contar os básicos, estão em estoque.
- Os itens que faltam aparecem em vermelho como **(faltando)**. Os básicos aparecem como **(básico)**.

### "Fiz essa receita"
- Desconta da despensa as quantidades usadas numa única transação no banco, com a função `consume_recipe`.
- Itens que chegam a zero são arquivados. Se o estoque não for suficiente, nada é alterado.
- Mostra os macros consumidos e o estoque atualizado.

### Lista de Compras Automática

- No detalhe de uma receita do Modo Quase, o botão **Jogar o que falta na lista** envia os ingredientes faltantes (sem os básicos) para a lista de compras. Itens que já estão na lista não são duplicados.
- A tela **/shopping** mostra a lista, com marcação de itens comprados.
- **Guardar na despensa** move os itens comprados para a despensa e os tira da lista.

### Substituição Inteligente

- No detalhe da receita, toque num ingrediente e depois em **Trocar**. O app mostra até 3 trocas com itens da sua despensa.
- O servidor valida cada troca (estoque, unidades e restrições) para não quebrar os macros da receita. Ao escolher uma opção, a receita salva é atualizada com o novo ingrediente e os novos macros.

### Tela inicial
- Saudação pelo horário e data do dia.
- Quanto falta de kcal e proteína para a meta, calculado a partir das receitas marcadas como feitas hoje.
- Card **Macros de hoje** com consumido, meta e barra de progresso de kcal, proteína, carboidrato e gordura.
- Atalho **Gerar receita** com a contagem de itens da despensa. Se a despensa estiver vazia, o atalho leva ao cadastro de itens.
- Acesso rápido a Despensa (itens e quantos estão vencendo), Receitas (quantas foram geradas), Perfil e, para o administrador, Configurar IA.
- Última receita gerada, com tempo de preparo, há quanto tempo foi gerada e macros.
- Os dados são recarregados sempre que você volta para a tela.

### Navegação
- Barra superior com **‹ Voltar**, o título da tela e **⌂ Início** nas telas internas. A tela inicial tem cabeçalho próprio, com **Sair** e o avatar.
- Menu inferior em pílula escura com Início, Despensa, Receitas, Perfil e IA.

### Configurar IA (cada usuário)
- Tela **Seu chef de IA**, aberta pelo item **IA** do menu. As preferências valem para todas as gerações e ficam na tabela `ai_preferences`, com RLS por usuário.
- **Modelo:** Rápido (`LLM_MODEL_FAST`, padrão `gemini-3.5-flash-lite`), Equilibrado (o modelo configurado pelo administrador) ou Avançado (`LLM_MODEL_ADVANCED`, padrão `gemini-3.5-flash`, com até 90 s de espera). O modelo configurado continua como reserva.
- **Restrições prontas:** sem lactose, sem glúten, vegetariano, vegano, sem frutos do mar e sem amendoim. Além de irem para a IA, cada uma bloqueia no servidor uma lista de ingredientes, comparando por palavra inteira (ex.: "mel" não bloqueia "melão").
- **Tempo máximo de preparo** (10 a 90 min): receitas mais longas são descartadas no servidor.
- **Porções** (1 a 8): as quantidades são da receita inteira e os macros são por porção.
- **Criatividade:** clássica, equilibrada ou ousada. Muda só as instruções; a `temperature` continua 0.
- **Usar só o que tenho na despensa:** desligado, a tela de receitas abre com o Modo Quase ligado.
- **Priorizar minhas metas:** a IA recebe o que falta de kcal e macros hoje, descontando as receitas marcadas como feitas.
- **Instruções extras** (até 280 caracteres): vão para a IA como preferência delimitada, sem poder anular as regras.
- Resumo ao vivo "Como a IA vai cozinhar" e botão **Restaurar padrão**.

### Chave da IA (somente administrador)
- Link **Chave da API e modelos** dentro de Configurar IA, só para o administrador. Troca a chave do Gemini, o modelo e os modelos reserva sem novo deploy. Use quando os tokens da chave acabarem.
- A chave é testada no Gemini antes de ser salva. Se o teste falhar, a tela informa o motivo: cota esgotada, chave inválida, modelo não encontrado ou serviço instável.
- A chave fica numa tabela que só o servidor lê. A tela mostra apenas os 4 últimos caracteres.
- A permissão é conferida no servidor, pela tabela `app_admins`.

### Uso da IA (admin)

- A tela de administração da IA mostra, para cada modelo, as requisições, o limite, o que resta e os tokens do dia, além do histórico dos últimos 7 dias.
- O administrador define o limite diário de cada modelo.
- Um alerta por e-mail (via Resend) é enviado para siqdaniel@gmail.com quando o restante chega a 10% do limite ou menos, ou quando o provedor responde 429.
- Os números de cota são contados pelo próprio app, não vêm do Google. Podem diferir do painel do provedor.
- O e-mail só é enviado se o segredo `RESEND_API_KEY` estiver configurado nas Edge Functions. Sem ele, o alerta fica desligado e o restante continua funcionando.

### Resiliência da IA
- Quando o Gemini responde 429 ou 5xx, a função tenta de novo após 1 s e após 3 s. Se continuar falhando, usa o modelo reserva.

### Porções de verdade
- A IA recebe a despensa em g/ml e deve usar apenas números inteiros.
- Cada categoria tem uma faixa de porção: proteína de 120 a 200 g, carboidrato seco de 30 a 50 g, carboidrato cozido de 100 a 150 g, líquidos com no mínimo 50 ml e ovos em unidades inteiras.
- Ingredientes que não são temperos têm no mínimo 5 g/ml.
- O servidor descarta receitas com porções irreais, mesmo que a IA as devolva.
- O padrão agora é 1 porção.

### Nomes regionais
- O app entende nomes regionais de alimentos: mandioca, aipim e macaxeira; abóbora e jerimum; tangerina, mexerica e bergamota; amendoim e mendoim, entre outros.
- Restrições, categorias de porção e substituições funcionam com o nome que você usa. Se você restringe "mandioca", receitas com "aipim" também são descartadas.
- No Modo Quase, um ingrediente que falta mas é sinônimo regional de um item da despensa conta como em estoque.

## Stack

| Camada | Tecnologia |
|---|---|
| App | React Native com Expo (Expo Router), TypeScript, NativeWind (Tailwind CSS) |
| Backend | Supabase: PostgreSQL, Auth, Row Level Security e Edge Functions (Deno) |
| IA | Google Gemini pela API compatível com OpenAI, com Structured Outputs e `temperature: 0` |
| Hospedagem web | Vercel |
| Testes | Vitest e fast-check |

## Arquitetura

```mermaid
flowchart LR
  App[App Expo<br/>web e mobile] -->|CRUD com RLS| DB[(PostgreSQL)]
  App -->|fitchef-generate-recipes| EF[Edge Function]
  EF -->|perfil, despensa, histórico| DB
  EF -->|chave e modelo| CFG[(llm_settings)]
  EF -->|Structured Outputs| LLM[Gemini]
  EF -->|valida e filtra| EF
  App -->|rpc consume_recipe| FN[Função SQL transacional]
  FN --> DB
  Admin[Administrador] -->|admin-llm-config| EA[Edge Function]
  EA --> CFG
```

A IA não é a última palavra. Toda resposta passa por validação de schema e por um filtro determinístico de estoque, unidades, restrições e regra de 80% antes de ser salva e mostrada.

## Estrutura

```
app/                               Telas (Expo Router)
  (auth)/                          Login e cadastro
  (app)/                           Área logada: início, despensa, receitas, perfil, admin
src/
  components/                      AuthForm e navegação (AppNav)
  domain/                          Lógica pura: validação, ordenação, vencimento
  services/                        Acesso ao Supabase
supabase/
  migrations/                      Tabelas, RLS, consume_recipe, admin e llm_settings
  functions/
    fitchef-generate-recipes/      Geração de receitas
    admin-llm-config/              Configuração da IA (somente admin)
    _shared/                       Prompt, schema, filtro, cliente do LLM, conversão de unidades
.kiro/specs/fitchef-ai/            Requisitos, design e plano de tarefas
```

## Como rodar localmente

Pré-requisitos: Node.js 22.13 ou mais novo e um projeto no Supabase.

```bash
npm install
cp .env.example .env    # preencha a URL e a chave anon do Supabase
npm run web             # ou: npx expo start
```

### Variáveis de ambiente

**App** (`.env` na raiz e no Vercel). São públicas e vão dentro do app:

| Variável | Valor |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | chave **anon** do projeto |

**Edge Functions** (`supabase/functions/.env` e `supabase secrets`). Ficam só no servidor:

| Variável | Valor |
|---|---|
| `LLM_API_KEY` | chave do Gemini (aistudio.google.com/apikey) |
| `LLM_API_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` |
| `LLM_MODEL` | ex.: `gemini-3.5-flash-lite` |
| `LLM_FALLBACK_MODELS` | ex.: `gemini-3.5-flash` (opcional, separados por vírgula) |
| `LLM_MODEL_FAST` | modelo do nível Rápido (opcional, padrão `gemini-3.5-flash-lite`) |
| `LLM_MODEL_ADVANCED` | modelo do nível Avançado (opcional, padrão `gemini-3.5-flash`) |

Depois do primeiro deploy, o administrador pode trocar esses valores pela tela **Configurar IA**. Os valores salvos ali têm prioridade sobre os segredos.

Nunca coloque a chave do Gemini ou a `service_role` em variáveis `EXPO_PUBLIC_`.

## Deploy

### Supabase

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy fitchef-generate-recipes
npx supabase functions deploy admin-llm-config
```

Em **Authentication → URL Configuration**, coloque a URL do site em **Site URL** e em **Redirect URLs**.

### Android (EAS Build)

O app Android é gerado na nuvem pelo [EAS Build](https://docs.expo.dev/build/introduction/), sem precisar do Android SDK local. Pacote: `com.danielsiqueira.fitchefai`.

```bash
npx eas-cli login
npx eas-cli init                      # vincula o projeto à sua conta Expo (uma vez)
npx eas-cli env:create --environment preview --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<project-ref>.supabase.co --visibility plaintext
npx eas-cli env:create --environment preview --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <chave-anon> --visibility plaintext
npx eas-cli build --platform android --profile preview     # APK para instalar direto no celular
npx eas-cli build --platform android --profile production  # AAB para a Play Store
```

O `.env` não vai para o build na nuvem (está no `.gitignore`), por isso as duas variáveis públicas ficam nas variáveis de ambiente do EAS. No primeiro build, o EAS pergunta se deve gerar a chave de assinatura do Android; responda que sim e ele guarda a chave na sua conta.

### Vercel

O `vercel.json` já define o build (`npx expo export --platform web`) e a pasta de saída (`dist`). No painel do Vercel:
1. Deixe **Framework Preset** como **Other**.
2. Cadastre `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. Faça **Redeploy** sempre que mudar essas variáveis, porque elas entram no código durante o build.

Cada push na `main` gera um deploy novo.

## Administrador

O administrador é definido na tabela `app_admins`. Para trocar, use o SQL Editor do Supabase:

```sql
delete from public.app_admins;
insert into public.app_admins (user_id)
select id from auth.users where email = 'novo-admin@exemplo.com';
```

## Limite de uso da IA

Para controlar o custo, cada usuário tem um limite de uso da IA:

- 20 gerações por dia por usuário. A contagem é feita no servidor e zera à meia-noite de Brasília.
- Espera de 10 segundos entre chamadas.
- Teto de tokens por resposta (`max_tokens`).
- O app mostra "N de 20 gerações hoje".
- O administrador (siqdaniel@gmail.com) não tem limite diário.

## Avisos em pop-up

Um único diálogo mostra o aviso do limite diário da IA (com a informação de quando ele volta) e os outros erros tratados, sempre com uma ação clara: tentar de novo, entrar novamente, abrir despensa, ativar Modo Quase ou ver salvas. Mensagens de sucesso e validação de campos continuam inline.

## Importar nota fiscal (NFC-e do RJ)

Na despensa, o botão de importar nota abre a câmera para ler o QR code do cupom fiscal (NFC-e).

- Por enquanto só há suporte ao Rio de Janeiro (UF 33). QR codes de outros estados são recusados.
- **A leitura do cupom é feita no próprio aparelho do usuário**, não no servidor. A Sefaz do RJ bloqueia acessos vindos de servidores/datacenter (como as Edge Functions), então o app valida o QR localmente, baixa o cupom do celular (IP residencial, que a Sefaz aceita) e extrai os itens no cliente. O servidor (Edge Function `import-nfce`) só confere e registra a chave para não duplicar importações.
- Antes de salvar na despensa, você revisa e edita os itens encontrados na nota.
- Importar a mesma nota de novo é detectado e sinalizado.
- O layout da página do cupom pode mudar. Se a Sefaz RJ alterar o HTML, a leitura dos itens pode falhar até o parser ser atualizado.
- A leitura funciona no app nativo (Android/iOS). No navegador, a Sefaz costuma bloquear a consulta por CORS, então a tela avisa que a importação é melhor pelo aplicativo.

## Testes

```bash
npm test             # Vitest: domínio, schema, filtro, consumo, cliente do LLM e admin
npx tsc --noEmit     # checagem de tipos
```

## Especificação

Os requisitos, o design técnico e o plano de implementação ficam em [`.kiro/specs/fitchef-ai/`](.kiro/specs/fitchef-ai/).
