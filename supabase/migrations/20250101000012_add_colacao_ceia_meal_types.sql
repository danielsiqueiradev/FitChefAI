-- FitChef AI: novos tipos de refeição "colação" (entre o café da manhã e o almoço) e "ceia" (lanche leve após o jantar).
-- Só amplia a lista aceita pelo CHECK; nenhuma linha existente muda.
ALTER TABLE public.generated_recipes DROP CONSTRAINT IF EXISTS meal_type_check;
ALTER TABLE public.generated_recipes
  ADD CONSTRAINT meal_type_check
  CHECK (meal_type IN ('café da manhã', 'colação', 'almoço', 'lanche', 'jantar', 'ceia', 'pré-treino', 'pós-treino', 'sobremesa'));
