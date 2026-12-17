// Lista de compras: lógica pura (sem I/O), testável com Vitest.
import { SUPPORTED_UNITS, type PantryItemInput, type Unit } from './types';
import { normalize } from './pantry-view';

export interface ShoppingItem {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  recipe_id: string | null;
  checked: boolean;
  created_at: string;
}

export interface NewShoppingItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  recipe_id: string | null;
}

export const SHOPPING_NAME_MAX = 100;

/**
 * Itens que faltam numa receita e ainda não estão na lista (pendentes).
 * Compara por nome sem acentos; repetidos na própria receita entram uma vez só.
 */
export function missingToAdd(
  ingredients: { name: string; in_stock: boolean; is_staple?: boolean; quantity: number; unit: string }[],
  list: Pick<ShoppingItem, 'name' | 'checked'>[],
  recipeId: string | null,
): NewShoppingItem[] {
  const pending = new Set(list.filter((i) => !i.checked).map((i) => normalize(i.name)));
  const out: NewShoppingItem[] = [];
  for (const ing of ingredients) {
    if (ing.in_stock || ing.is_staple) continue;
    const key = normalize(ing.name);
    if (!key || pending.has(key)) continue;
    pending.add(key);
    out.push({
      name: ing.name.trim().slice(0, SHOPPING_NAME_MAX),
      quantity: Number.isFinite(ing.quantity) && ing.quantity > 0 ? ing.quantity : null,
      unit: ing.unit || null,
      recipe_id: recipeId,
    });
  }
  return out;
}

/**
 * Converte um item comprado em entrada da despensa. Unidade fora das aceitas pela despensa
 * (ou ausente) vira "1 un", para nunca travar o "Guardar na despensa".
 */
export function toPantryInput(item: Pick<ShoppingItem, 'name' | 'quantity' | 'unit'>): PantryItemInput {
  const unit = (SUPPORTED_UNITS as readonly string[]).includes(item.unit ?? '') ? (item.unit as Unit) : null;
  const qty = item.quantity && item.quantity > 0 ? Math.round(item.quantity * 100) / 100 : null;
  if (unit && qty) return { name: item.name.trim(), quantity: qty, unit, expires_at: null };
  return { name: item.name.trim(), quantity: 1, unit: 'un', expires_at: null };
}

/** Pendentes primeiro (mais antigos no topo), depois os já marcados. */
export function sortShopping(list: ShoppingItem[]): ShoppingItem[] {
  return [...list].sort((a, b) => Number(a.checked) - Number(b.checked) || a.created_at.localeCompare(b.created_at));
}
