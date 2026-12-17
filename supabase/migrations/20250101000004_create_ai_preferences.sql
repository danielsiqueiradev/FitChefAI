-- FitChef AI: preferências de IA por usuário (tela "Configurar IA") e porções por receita.
-- Migração aditiva: tabela nova e coluna opcional; nenhum dado existente muda.

CREATE TABLE public.ai_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  model_tier TEXT NOT NULL DEFAULT 'balanced' CHECK (model_tier IN ('fast', 'balanced', 'advanced')),
  diet_tags TEXT[] NOT NULL DEFAULT '{}'
    CHECK (diet_tags <@ ARRAY['lactose_free', 'gluten_free', 'vegetarian', 'vegan', 'no_seafood', 'no_peanut']::TEXT[]),
  max_prep_minutes INT NOT NULL DEFAULT 30 CHECK (max_prep_minutes BETWEEN 10 AND 90 AND max_prep_minutes % 5 = 0),
  servings INT NOT NULL DEFAULT 2 CHECK (servings BETWEEN 1 AND 8),
  creativity TEXT NOT NULL DEFAULT 'balanced' CHECK (creativity IN ('classic', 'balanced', 'bold')),
  only_pantry BOOLEAN NOT NULL DEFAULT TRUE,
  use_macros BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 280),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own ai preferences" ON public.ai_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.generated_recipes
  ADD COLUMN IF NOT EXISTS servings INT CHECK (servings IS NULL OR servings BETWEEN 1 AND 8);
