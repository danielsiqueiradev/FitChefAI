export const SUPPORTED_UNITS = ['g', 'kg', 'ml', 'l', 'un', 'colher', 'xícara'] as const;
export type Unit = (typeof SUPPORTED_UNITS)[number];

export const GOALS = ['cutting', 'bulking', 'maintenance'] as const;
export type Goal = (typeof GOALS)[number];

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export interface PantryItemInput {
  name: string;
  quantity: number;
  unit: Unit;
  category?: string | null;
  expires_at: string | null;
}

export interface PantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  category?: string | null;
  expires_at: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface NutritionProfileInput {
  goal: Goal;
  daily_kcal_target: number;
  protein_target_g: number;
  carbs_target_g: number;
  fat_target_g: number;
  restrictions: string[];
  /** Peso atual em kg (opcional), usado para sugerir metas. */
  weight_kg?: number | null;
  /** Altura em cm (opcional), usada no IMC. */
  height_cm?: number | null;
}
