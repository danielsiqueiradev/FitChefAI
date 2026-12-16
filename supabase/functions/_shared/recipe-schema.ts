// Lógica pura (sem I/O, sem imports) compatível com Deno e Vitest.

export const UNITS = ['g', 'kg', 'ml', 'l', 'un', 'colher', 'xícara'] as const;
export type Unit = (typeof UNITS)[number];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: string[] };

export interface RecipeIngredient {
  name: string;
  pantry_item_id: string | null;
  in_stock: boolean;
  quantity: number; // > 0
  unit: Unit;
  is_staple?: boolean;
}

export interface RecipeMacros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Recipe {
  title: string;
  prep_time_minutes: number; // inteiro > 0
  difficulty: Difficulty;
  priority_reason: string;
  ingredients: RecipeIngredient[];
  instructions: string[];
  macros: RecipeMacros; // >= 0
}

/** JSON Schema de uma Recipe, para uso em Structured Outputs. */
export const RECIPE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'prep_time_minutes',
    'difficulty',
    'priority_reason',
    'ingredients',
    'instructions',
    'macros',
  ],
  properties: {
    title: { type: 'string', minLength: 1 },
    prep_time_minutes: { type: 'integer', minimum: 1 },
    difficulty: { type: 'string', enum: [...DIFFICULTIES] },
    priority_reason: { type: 'string' },
    ingredients: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        // Structured Outputs strict exige todas as propriedades em `required`.
        // `is_staple` continua opcional para `parseRecipes` (Recipe.is_staple?).
        required: ['name', 'pantry_item_id', 'in_stock', 'quantity', 'unit', 'is_staple'],
        properties: {
          name: { type: 'string', minLength: 1 },
          pantry_item_id: { type: ['string', 'null'] },
          in_stock: { type: 'boolean' },
          quantity: { type: 'number', exclusiveMinimum: 0 },
          unit: { type: 'string', enum: [...UNITS] },
          is_staple: { type: 'boolean' },
        },
      },
    },
    instructions: { type: 'array', items: { type: 'string' } },
    macros: {
      type: 'object',
      additionalProperties: false,
      required: ['kcal', 'protein_g', 'carbs_g', 'fat_g'],
      properties: {
        kcal: { type: 'number', minimum: 0 },
        protein_g: { type: 'number', minimum: 0 },
        carbs_g: { type: 'number', minimum: 0 },
        fat_g: { type: 'number', minimum: 0 },
      },
    },
  },
} as const;

/**
 * JSON Schema com raiz objeto ({ recipes: Recipe[] }), exigido por
 * Structured Outputs. O conteúdo de `recipes` é validado por `parseRecipes`.
 */
export const RECIPES_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['recipes'],
  properties: {
    recipes: { type: 'array', items: RECIPE_JSON_SCHEMA },
  },
} as const;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNonNegativeNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function parseIngredient(v: unknown, path: string, errors: string[]): void {
  if (!isObject(v)) {
    errors.push(`${path}: deve ser um objeto`);
    return;
  }
  if (!isNonEmptyString(v.name)) errors.push(`${path}.name: string não vazia obrigatória`);
  if (typeof v.in_stock !== 'boolean') errors.push(`${path}.in_stock: boolean obrigatório`);
  if (!(typeof v.quantity === 'number' && Number.isFinite(v.quantity) && v.quantity > 0)) {
    errors.push(`${path}.quantity: número maior que zero obrigatório`);
  }
  if (!(UNITS as readonly unknown[]).includes(v.unit)) {
    errors.push(`${path}.unit: unidade inválida`);
  }
  if (!('pantry_item_id' in v) || !(v.pantry_item_id === null || typeof v.pantry_item_id === 'string')) {
    errors.push(`${path}.pantry_item_id: string ou null obrigatório`);
  } else if (typeof v.in_stock === 'boolean') {
    if (v.in_stock && (v.pantry_item_id === null || v.pantry_item_id === '')) {
      errors.push(`${path}: in_stock true exige pantry_item_id não nulo`);
    }
    if (!v.in_stock && v.pantry_item_id !== null) {
      errors.push(`${path}: in_stock false exige pantry_item_id null`);
    }
  }
  if ('is_staple' in v && v.is_staple !== undefined && typeof v.is_staple !== 'boolean') {
    errors.push(`${path}.is_staple: boolean quando presente`);
  }
}

function parseRecipe(v: unknown, path: string, errors: string[]): void {
  if (!isObject(v)) {
    errors.push(`${path}: deve ser um objeto`);
    return;
  }
  if (!isNonEmptyString(v.title)) errors.push(`${path}.title: string não vazia obrigatória`);
  if (!(typeof v.prep_time_minutes === 'number' && Number.isInteger(v.prep_time_minutes) && v.prep_time_minutes > 0)) {
    errors.push(`${path}.prep_time_minutes: inteiro maior que zero obrigatório`);
  }
  if (!(DIFFICULTIES as readonly unknown[]).includes(v.difficulty)) {
    errors.push(`${path}.difficulty: deve ser easy, medium ou hard`);
  }
  if (typeof v.priority_reason !== 'string') errors.push(`${path}.priority_reason: string obrigatória`);
  if (!Array.isArray(v.ingredients) || v.ingredients.length === 0) {
    errors.push(`${path}.ingredients: array não vazio obrigatório`);
  } else {
    v.ingredients.forEach((ing, i) => parseIngredient(ing, `${path}.ingredients[${i}]`, errors));
  }
  if (!Array.isArray(v.instructions) || !v.instructions.every((s) => typeof s === 'string')) {
    errors.push(`${path}.instructions: array de strings obrigatório`);
  }
  if (!isObject(v.macros)) {
    errors.push(`${path}.macros: objeto obrigatório`);
  } else {
    for (const k of ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const) {
      if (!isNonNegativeNumber((v.macros as Record<string, unknown>)[k])) {
        errors.push(`${path}.macros.${k}: número não negativo obrigatório`);
      }
    }
  }
}

/**
 * Valida o valor contra o Recipe_Schema. Aceita somente um array de Recipes
 * (se a raiz do LLM for `{ recipes }`, passe `raw.recipes`).
 * Em sucesso devolve o mesmo valor, já tipado.
 */
export function parseRecipes(raw: unknown): ValidationResult<Recipe[]> {
  if (!Array.isArray(raw)) return { ok: false, errors: ['raiz: deve ser um array de Recipes'] };
  const errors: string[] = [];
  raw.forEach((r, i) => parseRecipe(r, `recipes[${i}]`, errors));
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: raw as Recipe[] };
}
