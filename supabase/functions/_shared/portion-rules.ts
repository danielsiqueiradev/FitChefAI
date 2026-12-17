// Lógica pura (sem I/O) compatível com Deno e Vitest.
import { isBasicStaple, normalizeText } from './recipe-filter.ts';
import type { Recipe } from './recipe-schema.ts';
import { synonymCategory } from './synonyms.ts';

export type PortionCategory =
  | 'protein'
  | 'egg'
  | 'carb_dry'
  | 'carb_cooked'
  | 'liquid'
  | 'seasoning'
  | 'other';

/** Mínimo em g ou ml para qualquer ingrediente que não seja Seasoning_Ingredient. */
export const MINIMUM_AMOUNT = 5;

export interface PortionRange {
  unit: 'g' | 'ml' | 'un';
  min: number;
  max: number | null;
}

export const PORTION_RANGES = {
  protein: { unit: 'g', min: 120, max: 200 },
  carb_dry: { unit: 'g', min: 30, max: 50 },
  carb_cooked: { unit: 'g', min: 100, max: 150 },
  liquid: { unit: 'ml', min: 50, max: null }, // aceita g também (iogurte)
  egg: { unit: 'un', min: 1, max: null }, // inteiro, mínimo na receita inteira
} as const satisfies Partial<Record<PortionCategory, PortionRange>>;

const SEASONING_TERMS = [
  'alho',
  'salsa', 'cebolinha', 'coentro', 'manjericao', 'oregano', 'alecrim', 'tomilho',
  'cominho', 'paprica', 'curcuma', 'acafrao', 'canela', 'noz-moscada', 'gengibre', 'colorau',
  'molho de soja', 'shoyu', 'vinagre', 'mostarda', 'fermento', 'bicarbonato', 'essencia',
  'adocante', 'limao',
];
const EGG_TERMS = ['ovo', 'ovos', 'clara', 'claras'];
const CARB_COOKED_TERMS = ['cozido', 'cozida', 'batata', 'batata-doce', 'mandioca', 'inhame'];
const CARB_DRY_TERMS = ['arroz', 'macarrao', 'macarroes', 'massa', 'espaguete', 'penne', 'aveia', 'quinoa', 'cuscuz'];
const PROTEIN_TERMS = [
  'frango', 'peito', 'coxa', 'sobrecoxa', 'carne', 'patinho', 'alcatra', 'acem', 'musculo',
  'file', 'porco', 'lombo', 'peixe', 'tilapia', 'salmao', 'atum', 'sardinha', 'camarao', 'camaroes', 'peru',
];
const LIQUID_TERMS = ['leite', 'iogurte', 'kefir', 'bebida vegetal'];

/** Termo de uma palavra casa por prefixo de palavra; termo composto casa como sequência de palavras. */
function matchesAny(words: string[], terms: string[]): boolean {
  return terms.some((term) => {
    const parts = term.split(/[^a-z0-9]+/).filter(Boolean);
    if (parts.length === 0) return false;
    for (let i = 0; i + parts.length <= words.length; i++) {
      let ok = true;
      for (let j = 0; j < parts.length; j++) {
        const w = words[i + j];
        const p = parts[j];
        // Palavra inteira, com plural simples na última parte (evita "peruano" -> peru).
        const last = j === parts.length - 1;
        if (last ? w !== p && w !== `${p}s` && w !== `${p}es` : w !== p) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  });
}

/** Classifica um ingrediente pelo nome normalizado. A ordem das checagens importa. */
export function portionCategory(name: string): PortionCategory {
  const grouped = synonymCategory(name);
  if (grouped) return grouped;
  if (isBasicStaple(name)) return 'seasoning';
  const words = normalizeText(name).split(/[^a-z0-9]+/).filter(Boolean);
  if (matchesAny(words, SEASONING_TERMS)) return 'seasoning';
  if (matchesAny(words, EGG_TERMS)) return 'egg';
  // Proteína antes de "cozido": "frango cozido" é proteína, não carboidrato cozido.
  if (matchesAny(words, PROTEIN_TERMS)) return 'protein';
  if (matchesAny(words, CARB_COOKED_TERMS)) return 'carb_cooked';
  if (matchesAny(words, CARB_DRY_TERMS)) return 'carb_dry';
  if (matchesAny(words, LIQUID_TERMS)) return 'liquid';
  return 'other';
}

export interface PortionPantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
}

const INSUFFICIENT_CATEGORIES = ['protein', 'carb_dry', 'carb_cooked', 'liquid'] as const;

/**
 * Ids dos itens da despensa (em Small_Unit) cujo estoque é menor que a porção mínima real
 * para `servings` porções. Esses itens não servem como ingrediente principal.
 * `cap` é o máximo de porções considerado (padrão: sem limite).
 */
export function insufficientForPortion(
  pantry: PortionPantryItem[],
  servings: number,
  cap?: number,
): Set<string> {
  const result = new Set<string>();
  const n = Math.max(1, cap != null ? Math.min(servings, cap) : servings);
  for (const item of pantry) {
    const category = portionCategory(item.name);
    if (!(INSUFFICIENT_CATEGORIES as readonly string[]).includes(category)) continue;
    const range: PortionRange = PORTION_RANGES[category as (typeof INSUFFICIENT_CATEGORIES)[number]];
    const unitOk = item.unit === range.unit || (category === 'liquid' && item.unit === 'g');
    if (!unitOk) continue;
    if (item.quantity < range.min * n) result.add(item.id);
  }
  return result;
}

/** Linhas do prompt que implementam as Portion_Rules. */
export function portionRules(): string[] {
  return [
    'PORÇÕES: use porções reais para uma pessoa por padrão, do tamanho que alguém realmente come.',
    'Nunca use quantidades fracionadas ou microscópicas em ingredientes principais.',
    'Faixas de referência por porção: proteína (frango, carne, peixe) 120–200 g; ovos sempre inteiros, no mínimo 1 un; carboidrato seco (arroz, macarrão, aveia) 30–50 g; carboidrato cozido 100–150 g; líquidos (leite, iogurte) no mínimo 50 ml.',
    'Use sempre números inteiros em g, ml e un.',
    'Se o estoque de um ingrediente é menor que a porção mínima real, NÃO reduza a porção para caber: não use esse item como ingrediente principal (itens marcados com "insuficiente para ingrediente principal").',
    'Trate todo item como cru/seco, a menos que o nome diga "cozido".',
    'ERRADO: "Frango: 0.1 kg", "Ovo: 0.5 un". CERTO: "Frango: 150 g", "Ovo: 2 un".',
  ];
}

/**
 * Verifica as regras de porcionamento (Requisito 7.5–7.10, 7.15–7.17) sobre quantidades
 * na Small_Unit (g/ml/un), antes de normalizeUnits. Devolve mensagens de violação (vazio = aceita).
 * Basic_Staples são ignorados. Na dúvida (unidade fora da faixa, categoria 'other'), não rejeita.
 */
export function portionViolations(recipe: Recipe, servings: number): string[] {
  const violations: string[] = [];
  for (const ing of recipe.ingredients) {
    if (isBasicStaple(ing.name)) continue;
    const { quantity, unit, name } = ing;
    const category = portionCategory(name);

    if ((unit === 'g' || unit === 'ml' || unit === 'un') && !Number.isInteger(quantity)) {
      violations.push(`${name}: quantidade ${quantity} ${unit} deve ser inteira`);
    }
    if (category === 'egg' && unit === 'un' && quantity < 1) {
      violations.push(`${name}: ovo deve ter pelo menos 1 un`);
    }
    if ((unit === 'g' || unit === 'ml') && category !== 'seasoning' && quantity < MINIMUM_AMOUNT) {
      violations.push(`${name}: quantidade ${quantity} ${unit} abaixo do mínimo de ${MINIMUM_AMOUNT}`);
    }

    if (
      servings > 0 &&
      (category === 'protein' || category === 'carb_dry' || category === 'carb_cooked' || category === 'liquid')
    ) {
      const range: PortionRange = PORTION_RANGES[category];
      const unitMatches = unit === range.unit || (category === 'liquid' && unit === 'g');
      if (unitMatches) {
        const portion = quantity / servings;
        if (portion < range.min || (range.max !== null && portion > range.max)) {
          const upper = range.max === null ? '' : `–${range.max}`;
          violations.push(
            `${name}: ${portion} ${unit} por porção fora da faixa ${range.min}${upper} ${range.unit}`,
          );
        }
      }
    }
  }
  return violations;
}

/** Descarta Recipes com violações de porcionamento e conta quantas foram descartadas. */
export function filterByPortion(
  recipes: Recipe[],
  servings: number,
): { accepted: Recipe[]; rejectedByPortion: number } {
  const accepted = recipes.filter((r) => portionViolations(r, servings).length === 0);
  return { accepted, rejectedByPortion: recipes.length - accepted.length };
}
