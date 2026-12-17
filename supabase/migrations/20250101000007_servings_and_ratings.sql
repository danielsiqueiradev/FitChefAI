-- FitChef AI: rendimento dinâmico na baixa de estoque e avaliação das receitas.
-- Migração aditiva: colunas novas opcionais; a função consume_recipe ganha o parâmetro de porções.

ALTER TABLE public.generated_recipes
  ADD COLUMN IF NOT EXISTS cooked_servings INT CHECK (cooked_servings IS NULL OR cooked_servings BETWEEN 1 AND 16),
  ADD COLUMN IF NOT EXISTS rating SMALLINT CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS review TEXT CHECK (review IS NULL OR char_length(review) <= 280),
  ADD COLUMN IF NOT EXISTS rated_at TIMESTAMPTZ;

-- A versão antiga (só com o id) é trocada pela nova. Manter as duas deixaria a chamada com um
-- argumento ambígua. Nenhum dado é afetado: só a definição da função muda.
DROP FUNCTION IF EXISTS public.consume_recipe(uuid);

-- Baixa de estoque atômica com rendimento dinâmico.
-- p_servings: porções que o usuário vai fazer (1 a 16). Nulo: o rendimento original.
-- As quantidades de ingredients_used são do rendimento original e são multiplicadas por
-- p_servings / servings, arredondando em 2 casas (o mesmo cálculo de computeConsumption).
-- Erros (MESSAGE): unauthorized, recipe_not_found, already_cooked, insufficient_stock (DETAIL: item), invalid_servings.
CREATE FUNCTION public.consume_recipe(p_recipe_id uuid, p_servings int DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_recipe   public.generated_recipes%ROWTYPE;
  v_need     RECORD;
  v_item     public.pantry_items%ROWTYPE;
  v_new_qty  numeric(10,2);
  v_now      timestamptz := now();
  v_items    jsonb;
  v_base     int;
  v_servings int;
  v_factor   numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  IF p_servings IS NOT NULL AND (p_servings < 1 OR p_servings > 16) THEN
    RAISE EXCEPTION 'invalid_servings' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_recipe
  FROM public.generated_recipes
  WHERE id = p_recipe_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'recipe_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_recipe.cooked_at IS NOT NULL THEN
    RAISE EXCEPTION 'already_cooked' USING ERRCODE = 'P0001';
  END IF;

  v_base := COALESCE(NULLIF(v_recipe.servings, 0), 1);
  v_servings := COALESCE(p_servings, v_base);
  v_factor := v_servings::numeric / v_base;

  FOR v_need IN
    SELECT (ing->>'pantry_item_id')::uuid AS pantry_item_id,
           ing->>'unit'                   AS unit,
           ROUND(SUM((ing->>'quantity')::numeric) * v_factor, 2) AS quantity
    FROM jsonb_array_elements(v_recipe.ingredients_used) AS ing
    WHERE COALESCE((ing->>'in_stock')::boolean, false) = true
      AND ing->>'pantry_item_id' IS NOT NULL
    GROUP BY (ing->>'pantry_item_id')::uuid, ing->>'unit'
    ORDER BY (ing->>'pantry_item_id')::uuid
  LOOP
    SELECT * INTO v_item
    FROM public.pantry_items
    WHERE id = v_need.pantry_item_id
      AND user_id = v_uid
      AND archived_at IS NULL
      AND quantity > 0
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'insufficient_stock'
        USING ERRCODE = 'P0001', DETAIL = v_need.pantry_item_id::text;
    END IF;

    IF v_item.unit IS DISTINCT FROM v_need.unit
       OR v_need.quantity > v_item.quantity THEN
      RAISE EXCEPTION 'insufficient_stock'
        USING ERRCODE = 'P0001', DETAIL = v_item.name;
    END IF;

    v_new_qty := v_item.quantity - v_need.quantity;

    IF v_new_qty <= 0 THEN
      UPDATE public.pantry_items SET quantity = 0, archived_at = v_now WHERE id = v_item.id;
    ELSE
      UPDATE public.pantry_items SET quantity = v_new_qty WHERE id = v_item.id;
    END IF;
  END LOOP;

  UPDATE public.generated_recipes
  SET cooked_at = v_now, cooked_servings = v_servings
  WHERE id = v_recipe.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.name), '[]'::jsonb)
  INTO v_items
  FROM public.pantry_items p
  WHERE p.user_id = v_uid
    AND p.id IN (
      SELECT (ing->>'pantry_item_id')::uuid
      FROM jsonb_array_elements(v_recipe.ingredients_used) AS ing
      WHERE COALESCE((ing->>'in_stock')::boolean, false) = true
        AND ing->>'pantry_item_id' IS NOT NULL
    );

  RETURN jsonb_build_object(
    'recipe_id', v_recipe.id,
    'cooked_at', v_now,
    'servings', v_servings,
    'macros', v_recipe.macros,
    'pantry_items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_recipe(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_recipe(uuid, int) TO authenticated;
