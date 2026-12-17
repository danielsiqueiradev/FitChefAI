// Lógica pura (sem I/O) compatível com Deno e Vitest.
import type { Recipe, RecipeIngredient, Unit } from './recipe-schema.ts';
import { sameFood } from './synonyms.ts';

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

/** Limiar de ingredientes não básicos em estoque no Almost_Mode. */
export const ALMOST_MODE_THRESHOLD = 0.8;

/** Remove acentos, converte para minúsculas e apara espaços. */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

const STAPLE_TOKENS = new Set(['agua', 'sal', 'pimenta', 'azeite', 'oleo']);

/** Basic_Staples: água, sal, pimenta e azeite/óleo (detectados pelo nome). */
export function isBasicStaple(name: string): boolean {
  const tokens = normalizeText(name).split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some((t) => STAPLE_TOKENS.has(t));
}

function matchesRestriction(name: string, restrictions: string[]): boolean {
  const n = normalizeText(name);
  return restrictions.some((r) => {
    const term = normalizeText(r);
    return term.length > 0 && (n.includes(term) || sameFood(name, r));
  });
}

function isActive(item: FilterPantryItem): boolean {
  return item.quantity > 0 && (item.archived_at == null);
}

function acceptRecipe(recipe: Recipe, ctx: FilterContext): boolean {
  const active = new Map<string, FilterPantryItem>();
  for (const p of ctx.pantry) if (isActive(p)) active.set(p.id, p);

  // Regra 4: restrições valem para todo ingrediente, básico ou não, em estoque ou ausente.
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

/**
 * Reescreve ingredientes ausentes (não básicos) que têm sinônimo na despensa ativa, na mesma unidade
 * e com quantidade suficiente, para in_stock true apontando ao item. Pura: não altera a entrada.
 */
export function resolveSynonymMissing(recipe: Recipe, pantry: FilterPantryItem[]): Recipe {
  const active = pantry.filter(isActive);
  const ingredients = recipe.ingredients.map((ing) => {
    if (ing.in_stock !== false || isBasicStaple(ing.name)) return ing;
    const item = active.find(
      (p) => p.unit === ing.unit && ing.quantity <= p.quantity && sameFood(ing.name, p.name),
    );
    if (!item) return ing;
    return { ...ing, in_stock: true, pantry_item_id: item.id, unit: item.unit, name: item.name };
  });
  return { ...recipe, ingredients };
}

/** Descarta Recipes que violam estoque, unidade, quantidade, restrições ou o limiar do Almost_Mode. */
export function filterRecipes(recipes: Recipe[], ctx: FilterContext): Recipe[] {
  return recipes.filter((r) => acceptRecipe(r, ctx));
}
