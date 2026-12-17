-- FitChef AI: guarda o modo em que cada receita foi gerada (Marmita, Fecha Macro, 15 Minutos, Vence Logo).
-- Migração aditiva: receitas antigas ficam como 'normal'.
ALTER TABLE public.generated_recipes
  ADD COLUMN IF NOT EXISTS generation_mode TEXT NOT NULL DEFAULT 'normal'
  CHECK (generation_mode IN ('normal', 'mealprep', 'macro', 'quick', 'expiring'));
