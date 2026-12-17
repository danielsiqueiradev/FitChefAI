// Modelo de referência da baixa de estoque (espelha a função SQL consume_recipe).
// Lógica pura, sem I/O e sem imports, compatível com Deno e Vitest.

export interface ConsumptionPantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  archived_at: string | null;
  [key: string]: unknown;
}

export interface ConsumptionIngredient {
  pantry_item_id: string | null;
  in_stock: boolean;
  quantity: number;
  unit: string;
}

export type ConsumptionResult<P extends ConsumptionPantryItem = ConsumptionPantryItem> =
  | { ok: true; pantry: P[] }
  | { ok: false; error: 'insufficient_stock' };

/**
 * Calcula a despensa após cozinhar uma Recipe, sem mutar a entrada.
 * - Ignora ingredientes com `in_stock` falso ou sem `pantry_item_id`.
 * - Soma as quantidades por item (um item pode aparecer em vários ingredientes).
 * - Se o item não existe, está arquivado/zerado, tem unidade diferente ou
 *   quantidade menor que a necessária, retorna `insufficient_stock`.
 * - Resultado <= 0 zera a quantidade e preenche `archived_at` com `now`.
 */
export function computeConsumption<P extends ConsumptionPantryItem>(
  pantry: P[],
  ingredients: ConsumptionIngredient[],
  now: string = new Date().toISOString(),
  /** Rendimento dinâmico: porções escolhidas / porções da receita. Como no banco, arredonda em 2 casas. */
  factor = 1,
): ConsumptionResult<P> {
  const needs = new Map<string, { unit: string; quantity: number; mixedUnits: boolean }>();
  for (const ing of ingredients) {
    if (!ing.in_stock || ing.pantry_item_id === null || ing.pantry_item_id === undefined) continue;
    const cur = needs.get(ing.pantry_item_id);
    if (!cur) {
      needs.set(ing.pantry_item_id, { unit: ing.unit, quantity: ing.quantity, mixedUnits: false });
    } else {
      if (cur.unit !== ing.unit) cur.mixedUnits = true;
      cur.quantity += ing.quantity;
    }
  }
  for (const need of needs.values()) need.quantity = Math.round(need.quantity * factor * 100) / 100;

  const byId = new Map<string, P>();
  for (const item of pantry) byId.set(item.id, item);

  for (const [id, need] of needs) {
    const item = byId.get(id);
    if (
      !item ||
      item.archived_at !== null ||
      item.quantity <= 0 ||
      need.mixedUnits ||
      item.unit !== need.unit ||
      need.quantity > item.quantity
    ) {
      return { ok: false, error: 'insufficient_stock' };
    }
  }

  const updated = pantry.map((item) => {
    const need = needs.get(item.id);
    if (!need) return { ...item };
    const remaining = item.quantity - need.quantity;
    return remaining <= 0
      ? { ...item, quantity: 0, archived_at: now }
      : { ...item, quantity: remaining };
  });

  return { ok: true, pantry: updated };
}
