-- FitChef AI: administrador único e configuração do LLM editável pelo app.
--
-- app_admins:   quem pode editar a configuração da IA. Cada usuário só consegue ler a
--               própria linha (para o app saber se mostra a tela de administração).
--               Ninguém consegue inserir, alterar ou apagar pelo app.
-- llm_settings: linha única com chave, endpoint e modelos do LLM. RLS ligada e sem
--               nenhuma política: só o service_role (Edge Functions) lê e grava.
--               A chave nunca chega ao app.

CREATE TABLE public.app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own admin flag" ON public.app_admins
  FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.app_admins FROM anon, authenticated;

CREATE TABLE public.llm_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  api_key TEXT,
  api_url TEXT,
  model TEXT,
  fallback_models TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.llm_settings ENABLE ROW LEVEL SECURITY;
-- Sem políticas de propósito: anon e authenticated não leem nem gravam.
REVOKE ALL ON public.llm_settings FROM anon, authenticated;

-- Administrador único: o primeiro usuário cadastrado do projeto.
INSERT INTO public.app_admins (user_id)
SELECT id FROM auth.users WHERE email = 'siqdaniel@gmail.com'
ON CONFLICT DO NOTHING;
