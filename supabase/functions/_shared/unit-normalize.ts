// Lógica pura (sem I/O) compatível com Deno e Vitest.
import type { Recipe, Unit } from './recipe-schema.ts';

/** Fator para converter cada unidade para a unidade-base da sua família (g ou ml). */
const TO_BASE: Partial<Record<Unit, { family: 'mass' | 'volume'; factor: number }>> = {
  g: { family: 'mass', factor: 1 },
  kg: { family: 'mass', factor: 1000 },
  ml: { family: 'volume', factor: 1 },
  l: { family: 'volume', factor: 1000 },
};

/** Converte `quantity` de `from` para `to`; retorna null se as unidades não forem compatíveis. */
export function convertQuantity(quantity: number, from: Unit, to: Unit): number | null {
  if (from === to) return quantity;
  const a = TO_BASE[from];
  const b = TO_BASE[to];
  if (!a || !b || a.family !== b.family) return null;
  return Math.round(((quantity * a.factor) / b.factor) * 100) / 100;
}

/**
 * Converte ingredientes em estoque para a unidade do Pantry_Item correspondente
 * (g↔kg, ml↔l). Ingredientes sem conversão possível ficam inalterados e o filtro os rejeita.
 */
export function normalizeUnits(
  recipes: Recipe[],
  pantry: { id: string; unit: Unit }[],
): Recipe[] {
  const byId = new Map(pantry.map((p) => [p.id, p]));
  return recipes.map((r) => ({
    ...r,
    ingredients: r.ingredients.map((ing) => {
      if (!ing.in_stock || ing.pantry_item_id === null) return ing;
      const item = byId.get(ing.pantry_item_id);
      if (!item || item.unit === ing.unit) return ing;
      const q = convertQuantity(ing.quantity, ing.unit, item.unit);
      return q === null ? ing : { ...ing, quantity: q, unit: item.unit };
    }),
  }));
}
