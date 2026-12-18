import type { ListIngredient, RecipeMacros, SavedRecipe } from '../domain/recipes-view';
import type { Unit } from '../domain/types';
import type { GenerationModeId, MacroTarget } from '../../supabase/functions/_shared/generation-modes';
import { applySubstituteToRecipe, type Substitute } from '../../supabase/functions/_shared/substitution';
import { AI_DAILY_LIMIT, quotaDay } from '../../supabase/functions/_shared/ai-quota';
import { supabase } from './supabase';
import { isNetworkError } from './network-error';

export const MEAL_TYPES = [
  'café da manhã',
  'colação',
  'almoço',
  'lanche',
  'jantar',
  'ceia',
  'pré-treino',
  'pós-treino',
  'sobremesa',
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
  generation_mode?: GenerationModeId;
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
  | 'quota_exceeded'
  | 'cooldown'
  | 'quota_unavailable'
  | 'network'
  | 'unknown';

/** Campos extras que o servidor manda junto com os erros de cota. */
export interface RecipeErrorExtras {
  /** ISO de quando a cota volta (quota_exceeded). */
  resetsAt?: string;
  /** Segundos de espera (cooldown). */
  retryAfterS?: number;
}

export interface GenerateRecipesParams {
  meal_type: MealType;
  almost_mode?: boolean;
  /** Início do dia local (ISO), para a IA saber o que já foi consumido hoje. */
  day_start?: string;
  /** Modo sugestão: desejo pronto (ex.: "massa") ou texto livre. */
  craving_id?: string | null;
  craving_text?: string | null;
  /** "Deixe fit": versão fitness do prato desejado. */
  craving_fit?: boolean;
  /** Modo de geração e seus parâmetros. */
  mode?: GenerationModeId;
  mealprep_days?: number;
  macro_target?: Partial<MacroTarget>;
}

export type GenerateRecipesResult =
  | { ok: true; recipes: Recipe[]; reason?: 'empty_pantry' | 'no_expiring' | 'insufficient_portion_stock' }
  | ({ ok: false; code: RecipeErrorCode; message: string } & RecipeErrorExtras);

const KNOWN_CODES: RecipeErrorCode[] = [
  'unauthorized',
  'invalid_llm_output',
  'llm_unavailable',
  'quota_exceeded',
  'cooldown',
  'quota_unavailable',
  'network',
];

/** Lê resets_at e retry_after_s do objeto de erro (ou do corpo), ignorando valores inválidos. */
function readExtras(...sources: unknown[]): RecipeErrorExtras {
  const out: RecipeErrorExtras = {};
  for (const s of sources) {
    const o = s as { resets_at?: unknown; retry_after_s?: unknown } | null | undefined;
    if (!o || typeof o !== 'object') continue;
    if (out.resetsAt === undefined && typeof o.resets_at === 'string') out.resetsAt = o.resets_at;
    if (out.retryAfterS === undefined && typeof o.retry_after_s === 'number' && Number.isFinite(o.retry_after_s)) {
      out.retryAfterS = o.retry_after_s;
    }
  }
  return out;
}

async function extractErrorCode(error: unknown): Promise<{ code: RecipeErrorCode; message: string } & RecipeErrorExtras> {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof (context as Response).json === 'function') {
    try {
      const body = await (context as Response).json();
      const code = body?.error?.code;
      if (KNOWN_CODES.includes(code)) {
        return { code, message: body.error.message ?? message, ...readExtras(body.error, body) };
      }
    } catch {
      // corpo não é JSON; cai no padrão
    }
  }
  // Sem corpo de resposta para ler: falha de transporte vira 'network'.
  if (!context && isNetworkError(error)) return { code: 'network', message };
  return { code: 'unknown', message };
}

/** Usos de IA do usuário hoje (dia de America/Sao_Paulo). Sem linha, nenhum uso. */
export async function getAiUsageToday(): Promise<{ used: number; limit: number; remaining: number }> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  let used = 0;
  if (userId) {
    const { data, error } = await supabase
      .from('ai_usage')
      .select('calls')
      .eq('user_id', userId)
      .eq('day', quotaDay(new Date()))
      .maybeSingle();
    if (error) throw new Error(error.message);
    const calls = (data as { calls?: unknown } | null)?.calls;
    used = typeof calls === 'number' && Number.isFinite(calls) ? Math.max(0, calls) : 0;
  }
  return { used, limit: AI_DAILY_LIMIT, remaining: Math.max(0, AI_DAILY_LIMIT - used) };
}

function dataError(data: { error: { code: string; message?: string; resets_at?: unknown; retry_after_s?: unknown } } & Record<string, unknown>) {
  const code = KNOWN_CODES.includes(data.error.code as RecipeErrorCode) ? (data.error.code as RecipeErrorCode) : 'unknown';
  return { ok: false as const, code, message: data.error.message ?? '', ...readExtras(data.error, data) };
}

export async function generateRecipes(
  params: GenerateRecipesParams,
): Promise<GenerateRecipesResult> {
  const { data, error } = await supabase.functions.invoke('fitchef-generate-recipes', {
    body: {
      meal_type: params.meal_type,
      almost_mode: params.almost_mode ?? false,
      day_start: params.day_start ?? null,
      craving_id: params.craving_id ?? null,
      craving_text: params.craving_text ?? null,
      craving_fit: params.craving_fit ?? false,
      mode: params.mode ?? 'normal',
      ...(params.mode === 'mealprep' ? { mealprep_days: params.mealprep_days } : {}),
      ...(params.mode === 'macro' ? { macro_target: params.macro_target } : {}),
    },
  });
  if (error) {
    return { ok: false, ...(await extractErrorCode(error)) };
  }
  if (data?.error?.code) return dataError(data);
  return {
    ok: true,
    recipes: Array.isArray(data?.recipes) ? data.recipes : [],
    reason: data?.reason,
  };
}

const HISTORY_COLUMNS =
  'id, title, meal_type, generation_mode, prep_time_minutes, servings, ingredients_used, instructions, macros, is_favorite, cooked_at, created_at, rating, review';

type HistoryRow = {
  id: string;
  title: string;
  meal_type: string | null;
  generation_mode?: string | null;
  prep_time_minutes: number | null;
  servings: number | null;
  ingredients_used: unknown;
  instructions: unknown;
  macros: unknown;
  is_favorite: boolean | null;
  cooked_at: string | null;
  created_at: string;
  rating?: number | null;
  review?: string | null;
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Converte uma linha do banco, tolerando JSON incompleto de receitas antigas. */
export function toSavedRecipe(row: HistoryRow): SavedRecipe {
  const m = (row.macros ?? {}) as Partial<RecipeMacros>;
  const ingredients = Array.isArray(row.ingredients_used)
    ? (row.ingredients_used as Partial<ListIngredient>[])
        .filter((i) => i && typeof i.name === 'string')
        .map((i) => ({
          name: i.name as string,
          pantry_item_id: typeof i.pantry_item_id === 'string' ? i.pantry_item_id : null,
          in_stock: i.in_stock === true,
          quantity: num(i.quantity),
          unit: typeof i.unit === 'string' ? i.unit : '',
          is_staple: i.is_staple === true,
        }))
    : [];
  return {
    id: row.id,
    title: row.title,
    meal_type: row.meal_type,
    generation_mode: row.generation_mode ?? 'normal',
    prep_time_minutes: row.prep_time_minutes,
    servings: row.servings,
    ingredients,
    instructions: Array.isArray(row.instructions) ? (row.instructions as unknown[]).filter((s): s is string => typeof s === 'string') : [],
    macros: { kcal: num(m.kcal), protein_g: num(m.protein_g), carbs_g: num(m.carbs_g), fat_g: num(m.fat_g) },
    is_favorite: row.is_favorite === true,
    cooked_at: row.cooked_at,
    created_at: row.created_at,
    rating: row.rating ?? null,
    review: row.review ?? null,
  };
}

/** Histórico de receitas do usuário, mais recentes primeiro. */
export async function listRecipes(limit = 60): Promise<SavedRecipe[]> {
  const { data, error } = await supabase
    .from('generated_recipes')
    .select(HISTORY_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as HistoryRow[]).map(toSavedRecipe);
}

/** Marca ou desmarca a receita como salva. A RLS só deixa mudar as próprias. */
export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  const { error } = await supabase.from('generated_recipes').update({ is_favorite: favorite }).eq('id', id);
  if (error) throw new Error(error.message);
}

/** Exclui uma receita gerada. A RLS só deixa apagar as próprias. */
export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from('generated_recipes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Ids dos itens ativos da despensa, para mostrar "X de Y ingredientes na despensa". */
export async function activePantryIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from('pantry_items').select('id').is('archived_at', null).gt('quantity', 0);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r: { id: string }) => r.id));
}

/** Salva a avaliação "Ficou bom?" (1 a 5 estrelas e comentário). A RLS só deixa avaliar as próprias. */
export async function rateRecipe(id: string, stars: number, review: string | null): Promise<void> {
  const { error } = await supabase
    .from('generated_recipes')
    .update({ rating: stars, review, rated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export type { Substitute };

export type SubstituteResult =
  | { ok: true; substitutes: Substitute[]; reason?: 'no_candidates' }
  | ({ ok: false; code: RecipeErrorCode; message: string } & RecipeErrorExtras);

/** "Não tenho / Não quero esse": até 3 trocas com itens da despensa, já validadas no servidor. */
export async function suggestSubstitutes(recipeId: string, ingredientIndex: number): Promise<SubstituteResult> {
  const { data, error } = await supabase.functions.invoke('suggest-substitute', {
    body: { recipe_id: recipeId, ingredient_index: ingredientIndex },
  });
  if (error) return { ok: false, ...(await extractErrorCode(error)) };
  if (data?.error?.code) return dataError(data);
  return { ok: true, substitutes: Array.isArray(data?.substitutes) ? data.substitutes : [], reason: data?.reason };
}

/** Grava a troca na receita: o ingrediente vira o item da despensa e os macros passam a ser os novos. */
export async function applySubstitute(recipe: SavedRecipe, ingredientIndex: number, s: Substitute): Promise<SavedRecipe> {
  const next = applySubstituteToRecipe(recipe, ingredientIndex, s);
  const { error } = await supabase
    .from('generated_recipes')
    .update({ ingredients_used: next.ingredients, macros: next.macros })
    .eq('id', recipe.id);
  if (error) throw new Error(error.message);
  return next;
}
