import type { PantryItem } from '../domain/types';
import { supabase } from './supabase';
import { isNetworkError } from './network-error';

export type ConsumeErrorCode =
  | 'insufficient_stock'
  | 'already_cooked'
  | 'recipe_not_found'
  | 'unauthorized'
  | 'network'
  | 'unknown';

export interface ConsumeSummary {
  recipe_id: string;
  cooked_at: string;
  macros: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  /** Itens da despensa afetados, já com a quantidade atualizada. */
  pantry_items: PantryItem[];
}

export type ConsumeResult =
  | { ok: true; summary: ConsumeSummary }
  | { ok: false; code: ConsumeErrorCode; message: string; item?: string };

const KNOWN: ConsumeErrorCode[] = [
  'insufficient_stock',
  'already_cooked',
  'recipe_not_found',
  'unauthorized',
];

export function consumeErrorMessage(code: ConsumeErrorCode, item?: string): string {
  switch (code) {
    case 'insufficient_stock':
      return item
        ? `Estoque insuficiente de "${item}". Atualize a despensa e tente novamente.`
        : 'Estoque insuficiente para essa receita. Atualize a despensa e tente novamente.';
    case 'already_cooked':
      return 'Essa receita já foi marcada como feita.';
    case 'recipe_not_found':
      return 'Receita não encontrada. Gere as receitas novamente.';
    case 'unauthorized':
      return 'Sessão expirada. Entre novamente.';
    default:
      return 'Não foi possível registrar a receita. Tente novamente.';
  }
}

/** Dá baixa no estoque. `servings`: porções feitas (rendimento dinâmico); ausente = rendimento original. */
export async function consumeRecipe(recipeId: string, servings?: number): Promise<ConsumeResult> {
  const { data, error } = await supabase.rpc('consume_recipe', {
    p_recipe_id: recipeId,
    p_servings: servings ?? null,
  });
  if (error) {
    const raw = (error.message ?? '').trim();
    const code: ConsumeErrorCode = (KNOWN as string[]).includes(raw)
      ? (raw as ConsumeErrorCode)
      : isNetworkError(error)
        ? 'network'
        : 'unknown';
    const item = code === 'insufficient_stock' ? error.details || undefined : undefined;
    return { ok: false, code, message: consumeErrorMessage(code, item), item };
  }
  return { ok: true, summary: data as ConsumeSummary };
}
