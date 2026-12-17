-- FitChef AI: registro de notas importadas por QR Code (NFCe_Import_Service). Migração aditiva.
-- Requirements: 12.9 (aviso quando a mesma NFC-e é importada de novo)
--
-- Guarda a chave de 44 dígitos de cada nota já importada por usuário.
-- A chave é registrada pelo app junto com a gravação dos itens revisados,
-- com INSERT ... ON CONFLICT DO NOTHING. A Edge Function import-nfce lê a
-- tabela para devolver already_imported.

CREATE TABLE public.nfce_imports (
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nfce_key    text        NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, nfce_key)
);

ALTER TABLE public.nfce_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own nfce imports" ON public.nfce_imports
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
