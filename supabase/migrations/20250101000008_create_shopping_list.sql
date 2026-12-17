-- FitChef AI: lista de compras (itens que faltam nas receitas do Modo Quase, ou adicionados à mão).
-- Migração aditiva: tabela nova com RLS por usuário.
CREATE TABLE public.shopping_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) > 0),
  quantity NUMERIC(10, 2) CHECK (quantity IS NULL OR quantity > 0),
  unit VARCHAR(20),
  recipe_id UUID REFERENCES public.generated_recipes(id) ON DELETE SET NULL,
  checked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX shopping_list_items_user_idx ON public.shopping_list_items (user_id, checked, created_at);

ALTER TABLE public.shopping_list_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own shopping list" ON public.shopping_list_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
