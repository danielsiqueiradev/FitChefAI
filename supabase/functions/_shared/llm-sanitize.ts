// Lógica pura (sem I/O) compatível com Deno e Vitest.

/**
 * Corrige inconsistências comuns do LLM antes de `parseRecipes`, sem alterar a entrada.
 *
 * O LLM costuma marcar básicos (sal, azeite) como `in_stock: true` sem `pantry_item_id`.
 * Um ingrediente sem `pantry_item_id` não está na despensa, então passa a valer
 * `in_stock: false` e `pantry_item_id: null`. O filtro decide depois se a receita é aceita:
 * básicos são sempre permitidos, e outros itens ausentes só passam no Almost_Mode.
 */
export function sanitizeLlmRecipes(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((recipe) => {
    if (recipe === null || typeof recipe !== 'object' || !Array.isArray((recipe as any).ingredients)) {
      return recipe;
    }
    const r = recipe as { ingredients: unknown[] };
    return {
      ...r,
      ingredients: r.ingredients.map((ing) => {
        if (ing === null || typeof ing !== 'object') return ing;
        const i = ing as { in_stock?: unknown; pantry_item_id?: unknown };
        const noId = i.pantry_item_id === null || i.pantry_item_id === undefined || i.pantry_item_id === '';
        if (i.in_stock === true && noId) return { ...i, in_stock: false, pantry_item_id: null };
        return ing;
      }),
    };
  });
}
