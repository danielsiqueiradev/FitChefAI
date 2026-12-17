import {
  GOALS,
  SUPPORTED_UNITS,
  type Goal,
  type NutritionProfileInput,
  type PantryItemInput,
  type Unit,
  type ValidationResult,
} from './types';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonNegativeNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

export function validatePantryInput(input: unknown): ValidationResult<PantryItemInput> {
  if (!isRecord(input)) return { ok: false, errors: ['Entrada inválida.'] };
  const errors: string[] = [];

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name === '') errors.push('O nome não pode ser vazio.');

  if (!isNonNegativeNumber(input.quantity)) {
    errors.push('A quantidade deve ser um número maior ou igual a zero.');
  }

  if (!SUPPORTED_UNITS.includes(input.unit as Unit)) {
    errors.push('Unidade não suportada.');
  }

  let expires_at: string | null = null;
  if (input.expires_at !== undefined && input.expires_at !== null) {
    if (typeof input.expires_at === 'string' && !Number.isNaN(Date.parse(input.expires_at))) {
      expires_at = input.expires_at;
    } else {
      errors.push('Data de validade inválida.');
    }
  }

  let category: string | null = null;
  if (input.category !== undefined && input.category !== null) {
    if (typeof input.category === 'string') {
      const trimmed = input.category.trim();
      category = trimmed === '' ? null : trimmed;
    } else {
      errors.push('Categoria inválida.');
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      quantity: input.quantity as number,
      unit: input.unit as Unit,
      category,
      expires_at,
    },
  };
}

const MACRO_FIELDS = [
  ['daily_kcal_target', 'kcal'],
  ['protein_target_g', 'proteína'],
  ['carbs_target_g', 'carboidrato'],
  ['fat_target_g', 'gordura'],
] as const;

export function validateProfileInput(input: unknown): ValidationResult<NutritionProfileInput> {
  if (!isRecord(input)) return { ok: false, errors: ['Entrada inválida.'] };
  const errors: string[] = [];

  if (!GOALS.includes(input.goal as Goal)) {
    errors.push('Objetivo deve ser cutting, bulking ou maintenance.');
  }

  for (const [field, label] of MACRO_FIELDS) {
    if (!isNonNegativeNumber(input[field])) {
      errors.push(`A meta de ${label} deve ser um número maior ou igual a zero.`);
    }
  }

  let restrictions: string[] = [];
  if (input.restrictions !== undefined) {
    if (
      Array.isArray(input.restrictions) &&
      input.restrictions.every((r) => typeof r === 'string')
    ) {
      restrictions = (input.restrictions as string[]).map((r) => r.trim()).filter((r) => r !== '');
    } else {
      errors.push('Restrições devem ser uma lista de textos.');
    }
  }

  let weight_kg: number | null = null;
  if (input.weight_kg !== undefined && input.weight_kg !== null) {
    if (typeof input.weight_kg === 'number' && Number.isFinite(input.weight_kg) && input.weight_kg >= 30 && input.weight_kg <= 300) {
      weight_kg = Math.round(input.weight_kg * 10) / 10;
    } else {
      errors.push('O peso deve estar entre 30 e 300 kg.');
    }
  }

  let height_cm: number | null = null;
  if (input.height_cm !== undefined && input.height_cm !== null) {
    if (typeof input.height_cm === 'number' && Number.isFinite(input.height_cm) && input.height_cm >= 100 && input.height_cm <= 250) {
      height_cm = Math.round(input.height_cm * 10) / 10;
    } else {
      errors.push('A altura deve estar entre 100 e 250 cm.');
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      weight_kg,
      height_cm,
      goal: input.goal as Goal,
      daily_kcal_target: input.daily_kcal_target as number,
      protein_target_g: input.protein_target_g as number,
      carbs_target_g: input.carbs_target_g as number,
      fat_target_g: input.fat_target_g as number,
      restrictions,
    },
  };
}
