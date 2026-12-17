-- FitChef AI: novo tipo de refeição "sobremesa".
-- Só amplia a lista aceita pelo CHECK; nenhuma linha existente muda.
ALTER TABLE public.generated_recipes DROP CONSTRAINT IF EXISTS meal_type_check;
ALTER TABLE public.generated_recipes
  ADD CONSTRAINT meal_type_check
  CHECK (meal_type IN ('café da manhã', 'almoço', 'lanche', 'jantar', 'pré-treino', 'pós-treino', 'sobremesa'));
