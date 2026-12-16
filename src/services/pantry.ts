import { sortPantry, validatePantryInput, type PantryItem, type PantryItemInput } from '../domain';
import { supabase } from './supabase';

export type PantryResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const COLUMNS = 'id, name, quantity, unit, category, expires_at, created_at, archived_at';

function dbError<T>(message: string): PantryResult<T> {
  return { ok: false, errors: [message] };
}

/** Lista os Active_Pantry_Items (quantidade > 0, não arquivados) ordenados por validade. */
export async function listActivePantry(): Promise<PantryResult<PantryItem[]>> {
  const { data, error } = await supabase
    .from('pantry_items')
    .select(COLUMNS)
    .is('archived_at', null)
    .gt('quantity', 0);
  if (error) return dbError(error.message);
  return { ok: true, value: sortPantry((data ?? []) as PantryItem[]) };
}

export async function getPantryItem(id: string): Promise<PantryResult<PantryItem>> {
  const { data, error } = await supabase
    .from('pantry_items')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) return dbError(error.message);
  if (!data) return dbError('Item não encontrado.');
  return { ok: true, value: data as PantryItem };
}

export async function createPantryItem(input: unknown): Promise<PantryResult<PantryItem>> {
  const parsed = validatePantryInput(input);
  if (!parsed.ok) return parsed;
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return dbError('Sessão expirada. Entre novamente.');
  const { data, error } = await supabase
    .from('pantry_items')
    .insert({ ...parsed.value, user_id: userData.user.id })
    .select(COLUMNS)
    .single();
  if (error) return dbError(error.message);
  return { ok: true, value: data as PantryItem };
}

export async function updatePantryItem(
  id: string,
  input: unknown,
): Promise<PantryResult<PantryItem>> {
  const parsed = validatePantryInput(input);
  if (!parsed.ok) return parsed;
  const changes: PantryItemInput = parsed.value;
  const { data, error } = await supabase
    .from('pantry_items')
    .update(changes)
    .eq('id', id)
    .select(COLUMNS)
    .single();
  if (error) return dbError(error.message);
  return { ok: true, value: data as PantryItem };
}

export async function deletePantryItem(id: string): Promise<PantryResult<null>> {
  const { error } = await supabase.from('pantry_items').delete().eq('id', id);
  if (error) return dbError(error.message);
  return { ok: true, value: null };
}
