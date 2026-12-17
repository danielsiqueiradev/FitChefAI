-- FitChef AI: peso atual no perfil, usado para sugerir metas diárias.
-- Migração aditiva: coluna opcional, linhas existentes ficam com NULL.
ALTER TABLE public.user_nutrition_profiles
  ADD COLUMN IF NOT EXISTS weight_kg NUMERIC(5, 1)
  CHECK (weight_kg IS NULL OR (weight_kg >= 30 AND weight_kg <= 300));
