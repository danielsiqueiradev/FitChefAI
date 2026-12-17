// Lógica pura da tela de Receitas (sem I/O), testável com Vitest.
import { normalize } from './pantry-view';
import { relativeDay } from './home';

export interface RecipeMacros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface ListIngredient {
  name: string;
  pantry_item_id: string | null;
  in_stock: boolean;
  quantity: number;
  unit: string;
  is_staple?: boolean;
}

/** Receita como vem de generated_recipes. */
export interface SavedRecipe {
  id: string;
  title: string;
  meal_type: string | null;
  /** Modo em que foi gerada: normal, mealprep, macro, quick ou expiring. */
  generation_mode?: string | null;
  prep_time_minutes: number | null;
  servings: number | null;
  ingredients: ListIngredient[];
  instructions: string[];
  macros: RecipeMacros;
  is_favorite: boolean;
  cooked_at: string | null;
  created_at: string;
  /** "Ficou bom?": 1 a 5 estrelas e comentário, depois de fazer a receita. */
  rating?: number | null;
  review?: string | null;
  /** Só nas receitas recém-geradas (não fica gravado). */
  priority_reason?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
}

export const TAG_HIGH_PROTEIN = 'Alto em proteína';
export const TAG_LOW_CARB = 'Low carb';
export const TAG_QUICK = 'Rápida';

const MEAL_LABELS: Record<string, string> = {
  'café da manhã': 'Café da manhã',
  colação: 'Colação',
  almoço: 'Almoço',
  lanche: 'Lanche',
  jantar: 'Jantar',
  ceia: 'Ceia',
  'pré-treino': 'Pré-treino',
  'pós-treino': 'Pós-treino',
  sobremesa: 'Sobremesa',
};

export const mealLabel = (m: string | null) => (m ? MEAL_LABELS[m] ?? m : null);

export const TAG_MEALPREP = 'Marmita';

/** Etiqueta do modo de geração (o modo normal não tem etiqueta). */
const MODE_TAGS: Record<string, string> = {
  mealprep: TAG_MEALPREP,
  macro: 'Fecha macro',
  quick: '15 min',
  expiring: 'Vence logo',
};

/** Quantidade de um ingrediente por pote numa marmita. */
export function perPortion(quantity: number, servings: number | null): number {
  if (!servings || servings <= 1) return quantity;
  return Math.round((quantity / servings) * 1000) / 1000;
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Etiquetas calculadas a partir dos dados da receita:
 * - Alto em proteína: ≥ 30% das kcal vêm de proteína, ou ≥ 30 g por porção.
 * - Low carb: ≤ 20% das kcal vêm de carboidrato (e a receita tem kcal).
 * - Rápida: até 15 min de preparo.
 */
export function recipeTags(r: Pick<SavedRecipe, 'meal_type' | 'prep_time_minutes' | 'macros'> & { generation_mode?: string | null }): string[] {
  const tags: string[] = [];
  const mode = MODE_TAGS[r.generation_mode ?? ''];
  if (mode) tags.push(mode);
  const meal = mealLabel(r.meal_type);
  if (meal) tags.push(meal);
  const kcal = n(r.macros?.kcal);
  const p = n(r.macros?.protein_g);
  const c = n(r.macros?.carbs_g);
  if (p >= 30 || (kcal > 0 && (p * 4) / kcal >= 0.3)) tags.push(TAG_HIGH_PROTEIN);
  if (kcal > 0 && (c * 4) / kcal <= 0.2) tags.push(TAG_LOW_CARB);
  if (r.prep_time_minutes != null && r.prep_time_minutes <= 15) tags.push(TAG_QUICK);
  return tags;
}

export const FILTERS = ['Todas', 'Salvas', 'Feitas', TAG_MEALPREP, TAG_HIGH_PROTEIN, TAG_LOW_CARB, TAG_QUICK] as const;
export type RecipeFilter = (typeof FILTERS)[number];

/** Aplica o filtro selecionado e a busca (título ou ingrediente, sem acentos). */
export function visibleRecipes(list: SavedRecipe[], filter: RecipeFilter, query: string): SavedRecipe[] {
  const q = normalize(query);
  const out = list.filter((r) => {
    const byFilter =
      filter === 'Todas'
        ? true
        : filter === 'Salvas'
          ? r.is_favorite
          : filter === 'Feitas'
            ? r.cooked_at != null
            : recipeTags(r).includes(filter);
    if (!byFilter) return false;
    if (!q) return true;
    return normalize(r.title).includes(q) || r.ingredients.some((i) => normalize(i.name).includes(q));
  });
  // Nas salvas, as mais bem avaliadas sobem; empate mantém a ordem original (mais recentes primeiro).
  if (filter === 'Salvas') {
    return out
      .map((r, i) => ({ r, i }))
      .sort((a, b) => (b.r.rating ?? 0) - (a.r.rating ?? 0) || a.i - b.i)
      .map(({ r }) => r);
  }
  return out;
}

/** Ordem das refeições no dia, usada para ordenar os grupos. Sobremesa por último. */
const MEAL_ORDER = ['café da manhã', 'colação', 'almoço', 'lanche', 'jantar', 'ceia', 'pré-treino', 'pós-treino', 'sobremesa'];

export interface RecipeGroup {
  /** Chave da refeição (meal_type), ou null para receitas sem refeição. */
  key: string | null;
  /** Rótulo para exibição ("Almoço", "Jantar"…) ou "Outras" quando não há refeição. */
  label: string;
  recipes: SavedRecipe[];
}

/**
 * Agrupa as receitas por refeição (meal_type), preservando dentro de cada grupo a ordem
 * recebida. Os grupos saem na ordem do dia (MEAL_ORDER); refeições fora da lista vêm
 * em seguida, em ordem alfabética, e as sem refeição ("Outras") por último.
 */
export function groupByMeal(list: SavedRecipe[]): RecipeGroup[] {
  const groups = new Map<string, SavedRecipe[]>();
  for (const r of list) {
    const key = r.meal_type ?? '';
    const bucket = groups.get(key);
    if (bucket) bucket.push(r);
    else groups.set(key, [r]);
  }
  const rank = (k: string) => {
    const i = MEAL_ORDER.indexOf(k);
    return i === -1 ? (k === '' ? Number.MAX_SAFE_INTEGER : MEAL_ORDER.length) : i;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([key, recipes]) => ({
      key: key === '' ? null : key,
      label: key === '' ? 'Outras' : mealLabel(key) ?? key,
      recipes,
    }));
}

export interface CookedDayGroup {
  /** Chave do dia local no formato AAAA-MM-DD, usada como id do grupo. */
  key: string;
  /** Rótulo relativo: "hoje", "ontem" ou "há N dias". */
  label: string;
  /** Macros somados das receitas feitas nesse dia. */
  totals: RecipeMacros;
  recipes: SavedRecipe[];
}

/** Chave do dia local (AAAA-MM-DD) de uma data ISO. Data inválida vira ''. */
function localDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Soma os macros de uma lista de receitas, arredondando cada total. */
export function sumMacros(list: Pick<SavedRecipe, 'macros'>[]): RecipeMacros {
  const t = list.reduce(
    (acc, r) => ({
      kcal: acc.kcal + n(r.macros?.kcal),
      protein_g: acc.protein_g + n(r.macros?.protein_g),
      carbs_g: acc.carbs_g + n(r.macros?.carbs_g),
      fat_g: acc.fat_g + n(r.macros?.fat_g),
    }),
    { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  );
  return {
    kcal: Math.round(t.kcal),
    protein_g: Math.round(t.protein_g),
    carbs_g: Math.round(t.carbs_g),
    fat_g: Math.round(t.fat_g),
  };
}

/**
 * Agrupa as receitas feitas pelo dia em que foram cozinhadas (`cooked_at`), do mais
 * recente para o mais antigo, com o total de macros de cada dia. Receitas sem
 * `cooked_at` são ignoradas. `now` só define o rótulo relativo ("hoje", "ontem").
 */
export function groupByCookedDay(list: SavedRecipe[], now: Date): CookedDayGroup[] {
  const groups = new Map<string, SavedRecipe[]>();
  for (const r of list) {
    if (!r.cooked_at) continue;
    const key = localDayKey(r.cooked_at);
    if (!key) continue;
    const bucket = groups.get(key);
    if (bucket) bucket.push(r);
    else groups.set(key, [r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([key, recipes]) => ({
      key,
      label: relativeDay(recipes[0].cooked_at as string, now),
      totals: sumMacros(recipes),
      recipes,
    }));
}

/**
 * Quantos ingredientes (sem contar os básicos) estão hoje na despensa.
 * Um ingrediente conta se o item da despensa dele ainda está ativo.
 */
export function pantryMatch(r: Pick<SavedRecipe, 'ingredients'>, activePantryIds: Set<string>): { have: number; total: number } {
  const main = r.ingredients.filter((i) => !i.is_staple);
  const have = main.filter((i) => i.pantry_item_id != null && activePantryIds.has(i.pantry_item_id)).length;
  return { have, total: main.length };
}

/** "20 min · 2 porções · ontem" (partes ausentes são omitidas). */
export function recipeMeta(r: Pick<SavedRecipe, 'prep_time_minutes' | 'servings'>, when?: string): string {
  return [
    r.prep_time_minutes ? `${r.prep_time_minutes} min` : null,
    r.servings ? `${r.servings} ${r.servings > 1 ? 'porções' : 'porção'}` : null,
    when || null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Quantidade do ingrediente para leitura: "200 g" (e não "0,2 kg"), "1,5 kg", "12 un". */
export function ingredientAmount(i: Pick<ListIngredient, 'quantity' | 'unit'>): string {
  const raw = n(i.quantity);
  // Menos de 1 kg ou 1 l aparece em g ou ml, em número inteiro.
  if ((i.unit === 'kg' || i.unit === 'l') && raw > 0 && raw < 1) {
    return `${Math.round(raw * 1000)} ${i.unit === 'kg' ? 'g' : 'ml'}`;
  }
  const q = Math.round(raw * 100) / 100;
  return `${String(q).replace('.', ',')} ${i.unit}`;
}
