import { missingToAdd, sortShopping, toPantryInput, type NewShoppingItem, type ShoppingItem } from '../domain/shopping';
import { createPantryItem } from './pantry';
import { supabase } from './supabase';
import { isNetworkError } from './network-error';

export type ShoppingErrorCode = 'unauthorized' | 'network' | 'unknown';

/** Classifica um erro lançado pelas funções de compras em um código tratado pelo sistema de avisos. */
export function shoppingErrorCode(e: unknown): ShoppingErrorCode {
  const message = e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string' ? (e as { message: string }).message : '';
  if (/sess[ãa]o expirada|jwt|not authenticated|unauthori[sz]ed|invalid.*(token|refresh)|auth session missing/i.test(message)) {
    return 'unauthorized';
  }
  if (isNetworkError(e)) return 'network';
  return 'unknown';
}

const COLUMNS = 'id, name, quantity, unit, recipe_id, checked, created_at';

const toItem = (r: Record<string, unknown>): ShoppingItem => ({
  id: r.id as string,
  name: r.name as string,
  quantity: r.quantity == null ? null : Number(r.quantity),
  unit: (r.unit as string | null) ?? null,
  recipe_id: (r.recipe_id as string | null) ?? null,
  checked: r.checked === true,
  created_at: r.created_at as string,
});

export async function listShopping(): Promise<ShoppingItem[]> {
  const { data, error } = await supabase.from('shopping_list_items').select(COLUMNS).order('created_at');
  if (error) throw new Error(error.message);
  return sortShopping((data ?? []).map(toItem));
}

async function userId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Sessão expirada. Entre novamente.');
  return data.user.id;
}

export async function addShoppingItems(items: NewShoppingItem[]): Promise<ShoppingItem[]> {
  if (items.length === 0) return [];
  const uid = await userId();
  const { data, error } = await supabase
    .from('shopping_list_items')
    .insert(items.map((i) => ({ ...i, user_id: uid })))
    .select(COLUMNS);
  if (error) throw new Error(error.message);
  return (data ?? []).map(toItem);
}

/** "Jogar o que falta na lista": adiciona os itens faltantes que ainda não estão pendentes. */
export async function addMissingFromRecipe(
  recipeId: string,
  ingredients: { name: string; in_stock: boolean; is_staple?: boolean; quantity: number; unit: string }[],
): Promise<{ added: number; alreadyThere: number }> {
  const current = await listShopping();
  const toAdd = missingToAdd(ingredients, current, recipeId);
  const missing = ingredients.filter((i) => !i.in_stock && !i.is_staple).length;
  await addShoppingItems(toAdd);
  return { added: toAdd.length, alreadyThere: missing - toAdd.length };
}

export async function setChecked(id: string, checked: boolean): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').update({ checked }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function removeShoppingItem(id: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * "Guardar na despensa": cada item marcado vira um item da despensa e sai da lista.
 * Item que falhar fica na lista, para o usuário tentar de novo.
 */
export async function moveCheckedToPantry(items: ShoppingItem[]): Promise<{ moved: number; failed: string[] }> {
  let moved = 0;
  const failed: string[] = [];
  for (const item of items.filter((i) => i.checked)) {
    const r = await createPantryItem(toPantryInput(item));
    if (!r.ok) {
      failed.push(item.name);
      continue;
    }
    await removeShoppingItem(item.id).catch(() => failed.push(item.name));
    moved++;
  }
  return { moved, failed };
}

export async function pendingShoppingCount(): Promise<number> {
  const { count, error } = await supabase.from('shopping_list_items').select('id', { count: 'exact', head: true }).eq('checked', false);
  if (error) return 0;
  return count ?? 0;
}
