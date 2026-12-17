---
inclusion: always
---

# Acordo de trabalho: autonomia

O dono do projeto autorizou o agente a fazer ajustes sem pedir confirmação a cada passo.

## Pode fazer sem perguntar
- Editar, criar, mover e apagar arquivos de código, testes, estilos e documentação.
- Instalar dependências compatíveis com o Expo (`npx expo install`) e atualizar o `package.json`.
- Rodar testes, `tsc`, builds e servidores locais.
- Fazer commit e push na `main` a cada mudança, com mensagem descritiva.
- Atualizar o `README.md` no mesmo commit de cada funcionalidade nova.
- Publicar as Edge Functions (`supabase functions deploy`) e aplicar migrações novas que só criam ou alteram estruturas sem perder dados.
- Corrigir bugs encontrados durante o trabalho e tomar decisões de design razoáveis. Explicar no resumo final o que foi decidido.

## Ainda precisa perguntar antes
- Apagar ou sobrescrever dados de usuários no banco, remover tabelas ou colunas com dados, ou rodar migrações destrutivas.
- `git push --force`, reescrever histórico ou apagar branches.
- Afrouxar segurança: RLS, permissões de administrador, exposição de chaves ou segredos.
- Mexer em segredos de produção (`supabase secrets`), variáveis do Vercel ou contas de terceiros.
- Ações com custo financeiro ou que afetem outros usuários do app.
- Quando o pedido for ambíguo a ponto de mudar o resultado de forma importante.

## Sempre
- Nunca gravar chaves ou senhas em arquivos versionados nem exibi-las no chat.
- Editar arquivos com as ferramentas de edição, não com o PowerShell, para preservar o UTF-8.
- Remover arquivos temporários (previews, testes ao vivo) antes do commit.
