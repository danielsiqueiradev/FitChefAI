// LÃ³gica pura (sem I/O) compatÃ­vel com Deno e Vitest.
import type { Recipe, RecipeIngredient, Unit } from './recipe-schema.ts';

/** Campos de Pantry_Item usados pelo filtro. */
export interface FilterPantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  archived_at?: string | null;
}

export interface FilterContext {
  pantry: FilterPantryItem[];
  restrictions: string[];
  almostMode: boolean;
}

/** Limiar de ingredientes nÃ£o bÃ¡sicos em estoque no Almost_Mode. */
export const ALMOST_MODE_THRESHOLD = 0.8;

/** Remove acentos, converte para minÃºsculas e apara espaÃ§os. */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

const STAPLE_TOKENS = new Set(['agua', 'sal', 'pimenta', 'azeite', 'oleo']);

/** Basic_Staples: Ã¡gua, sal, pimenta e azeite/Ã³leo (detectados pelo nome). */
export function isBasicStaple(name: string): boolean {
  const tokens = normalizeText(name).split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some((t) => STAPLE_TOKENS.has(t));
}

function matchesRestriction(name: string, restrictions: string[]): boolean {
  const n = normalizeText(name);
  return restrictions.some((r) => {
    const term = normalizeText(r);
    return term.length > 0 && n.includes(term);
  });
}

function isActive(item: FilterPantryItem): boolean {
  return item.quantity > 0 && (item.archived_at == null);
}

function acceptRecipe(recipe: Recipe, ctx: FilterContext): boolean {
  const active = new Map<string, FilterPantryItem>();
  for (const p of ctx.pantry) if (isActive(p)) active.set(p.id, p);

  // Regra 4: restriÃ§Ãµes valem para todo ingrediente, bÃ¡sico ou nÃ£o, em estoque ou ausente.
  if (recipe.ingredients.some((ing) => matchesRestriction(ing.name, ctx.restrictions))) return false;

  const used = new Map<string, number>();
  let nonStaple = 0;
  let nonStapleInStock = 0;

  for (const ing of recipe.ingredients as RecipeIngredient[]) {
    // Básicos (água, sal, pimenta, azeite/óleo) são sempre permitidos, mesmo com in_stock false.
    if (isBasicStaple(ing.name)) continue;

    // Regra 2: fora do Almost_Mode, nenhum ingrediente não básico in_stock false.
    if (!ing.in_stock && !ctx.almostMode) return false;
    nonStaple++;

    if (!ing.in_stock) {
      // Regra 3: ausente exige pantry_item_id nulo.
      if (ing.pantry_item_id !== null) return false;
      continue;
    }

    // Regra 1: em estoque, referencia Active_Pantry_Item, mesma unidade, quantidade suficiente.
    if (ing.pantry_item_id === null) return false;
    const item = active.get(ing.pantry_item_id);
    if (!item || item.unit !== ing.unit) return false;
    const total = (used.get(item.id) ?? 0) + ing.quantity;
    if (total > item.quantity) return false;
    used.set(item.id, total);
    nonStapleInStock++;
  }

  if (ctx.almostMode && nonStaple > 0) {
    if (nonStapleInStock / nonStaple < ALMOST_MODE_THRESHOLD) return false;
  }
  return true;
}

/** Descarta Recipes que violam estoque, unidade, quantidade, restriÃ§Ãµes ou o limiar do Almost_Mode. */
export function filterRecipes(recipes: Recipe[], ctx: FilterContext): Recipe[] {
  return recipes.filter((r) => acceptRecipe(r, ctx));
}
