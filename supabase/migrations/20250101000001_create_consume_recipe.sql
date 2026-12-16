-- FitChef AI: função consume_recipe (baixa de estoque atômica).
-- Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 6.3, 6.4
--
-- Erros (MESSAGE):
--   unauthorized       sem auth.uid()
--   recipe_not_found   receita inexistente ou de outro usuário (a RLS oculta a linha)
--   already_cooked     cooked_at já preenchido
--   insufficient_stock estoque insuficiente (DETAIL traz o nome do item)
-- Qualquer exceção desfaz a transação inteira, então o estoque fica inalterado.

CREATE OR REPLACE FUNCTION public.consume_recipe(p_recipe_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_recipe  public.generated_recipes%ROWTYPE;
  v_need    RECORD;
  v_item    public.pantry_items%ROWTYPE;
  v_new_qty numeric(10,2);
  v_now     timestamptz := now();
  v_items   jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  -- A RLS já filtra por usuário; o filtro explícito reforça a regra.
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

  -- Soma por item (um item pode aparecer em mais de um ingrediente) e
  -- percorre em ordem de id para evitar deadlock entre transações concorrentes.
  FOR v_need IN
    SELECT (ing->>'pantry_item_id')::uuid AS pantry_item_id,
           ing->>'unit'                   AS unit,
           SUM((ing->>'quantity')::numeric) AS quantity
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
      UPDATE public.pantry_items
      SET quantity = 0, archived_at = v_now
      WHERE id = v_item.id;
    ELSE
      UPDATE public.pantry_items
      SET quantity = v_new_qty
      WHERE id = v_item.id;
    END IF;
  END LOOP;

  UPDATE public.generated_recipes
  SET cooked_at = v_now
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
    'macros', v_recipe.macros,
    'pantry_items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_recipe(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_recipe(uuid) TO authenticated;
