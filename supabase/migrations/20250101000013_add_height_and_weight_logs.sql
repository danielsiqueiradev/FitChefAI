-- FitChef AI: altura no perfil (para o IMC) e histórico de peso. Migração aditiva.
--
-- 1) Altura em cm, opcional: linhas existentes ficam com NULL.
-- 2) weight_logs guarda um peso por usuário por dia (o último registro do dia vale).

ALTER TABLE public.user_nutrition_profiles
  ADD COLUMN IF NOT EXISTS height_cm NUMERIC(5, 1)
  CHECK (height_cm IS NULL OR (height_cm >= 100 AND height_cm <= 250));

CREATE TABLE public.weight_logs (
  user_id     uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day         date          NOT NULL,
  weight_kg   numeric(5, 1) NOT NULL CHECK (weight_kg >= 30 AND weight_kg <= 300),
  recorded_at timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.weight_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own weight logs" ON public.weight_logs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
