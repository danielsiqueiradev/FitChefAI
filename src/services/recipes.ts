import type { Unit } from '../domain/types';
import { supabase } from './supabase';

export const MEAL_TYPES = [
  'café da manhã',
  'almoço',
  'lanche',
  'jantar',
  'pré-treino',
  'pós-treino',
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export interface RecipeIngredient {
  name: string;
  pantry_item_id: string | null;
  in_stock: boolean;
  quantity: number;
  unit: Unit;
  is_staple?: boolean;
}

export interface Recipe {
  id?: string;
  /** Porções que a receita rende (macros são por porção). */
  servings?: number;
  title: string;
  prep_time_minutes: number;
  difficulty: 'easy' | 'medium' | 'hard';
  priority_reason: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  macros: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
}

export type RecipeErrorCode =
  | 'unauthorized'
  | 'invalid_llm_output'
  | 'llm_unavailable'
  | 'unknown';

export interface GenerateRecipesParams {
  meal_type: MealType;
  almost_mode?: boolean;
  /** Início do dia local (ISO), para a IA saber o que já foi consumido hoje. */
  day_start?: string;
}

export type GenerateRecipesResult =
  | { ok: true; recipes: Recipe[]; reason?: 'empty_pantry' }
  | { ok: false; code: RecipeErrorCode; message: string };

const KNOWN_CODES: RecipeErrorCode[] = ['unauthorized', 'invalid_llm_output', 'llm_unavailable'];

async function extractErrorCode(error: unknown): Promise<{ code: RecipeErrorCode; message: string }> {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof (context as Response).json === 'function') {
    try {
      const body = await (context as Response).json();
      const code = body?.error?.code;
      if (KNOWN_CODES.includes(code)) {
        return { code, message: body.error.message ?? message };
      }
    } catch {
      // corpo não é JSON; cai no padrão
    }
  }
  return { code: 'unknown', message };
}

export async function generateRecipes(
  params: GenerateRecipesParams,
): Promise<GenerateRecipesResult> {
  const { data, error } = await supabase.functions.invoke('fitchef-generate-recipes', {
    body: { meal_type: params.meal_type, almost_mode: params.almost_mode ?? false, day_start: params.day_start ?? null },
  });
  if (error) {
    return { ok: false, ...(await extractErrorCode(error)) };
  }
  if (data?.error?.code) {
    const code = KNOWN_CODES.includes(data.error.code) ? data.error.code : 'unknown';
    return { ok: false, code, message: data.error.message ?? '' };
  }
  return {
    ok: true,
    recipes: Array.isArray(data?.recipes) ? data.recipes : [],
    reason: data?.reason,
  };
}
