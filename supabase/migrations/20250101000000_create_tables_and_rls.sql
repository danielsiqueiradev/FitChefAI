-- FitChef AI: tabelas, constraints e Row Level Security.
-- Requirements: 1.1, 1.2, 2.1, 6.1, 6.2

-- Perfil nutricional (um por usuário)
CREATE TABLE public.user_nutrition_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  goal VARCHAR(20) CHECK (goal IN ('cutting', 'bulking', 'maintenance')),
  daily_kcal_target INT,
  protein_target_g INT,
  carbs_target_g INT,
  fat_target_g INT,
  restrictions JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Despensa
CREATE TABLE public.pantry_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  quantity NUMERIC(10,2) NOT NULL CHECK (quantity >= 0),
  unit VARCHAR(20) NOT NULL,
  category VARCHAR(50),
  expires_at DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  -- Adições do design
  archived_at TIMESTAMPTZ,
  CONSTRAINT pantry_items_unit_check
    CHECK (unit IN ('g', 'kg', 'ml', 'l', 'un', 'colher', 'xícara'))
);

CREATE INDEX pantry_items_user_id_idx ON public.pantry_items (user_id);
CREATE INDEX pantry_items_user_active_idx ON public.pantry_items (user_id)
  WHERE archived_at IS NULL AND quantity > 0;

-- Receitas geradas
CREATE TABLE public.generated_recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  meal_type VARCHAR(30),
  prep_time_minutes INT,
  ingredients_used JSONB NOT NULL,
  instructions JSONB NOT NULL,
  macros JSONB NOT NULL,
  is_favorite BOOLEAN DEFAULT FALSE,
  cooked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT meal_type_check
    CHECK (meal_type IN ('café da manhã', 'almoço', 'lanche', 'jantar', 'pré-treino', 'pós-treino'))
);

CREATE INDEX generated_recipes_user_id_idx ON public.generated_recipes (user_id);
CREATE INDEX generated_recipes_user_cooked_idx ON public.generated_recipes (user_id, cooked_at)
  WHERE cooked_at IS NOT NULL;

-- Row Level Security
ALTER TABLE public.user_nutrition_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pantry_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_recipes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own profile" ON public.user_nutrition_profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own pantry" ON public.pantry_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own recipes" ON public.generated_recipes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
