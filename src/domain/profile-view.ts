// Lógica pura da tela de Perfil (sem I/O), testável com Vitest.
import type { Goal } from './types';

export interface GoalPreset {
  id: Goal;
  label: string;
  description: string;
  /** kcal, proteína (g) e gordura (g) por kg de peso corporal. */
  kcalPerKg: number;
  proteinPerKg: number;
  fatPerKg: number;
}

/** Números usados por "Sugerir metas". O carboidrato fica com as calorias que sobram. */
export const GOAL_PRESETS: GoalPreset[] = [
  { id: 'cutting', label: 'Cutting', description: 'Déficit calórico, proteína alta', kcalPerKg: 26, proteinPerKg: 2.2, fatPerKg: 0.8 },
  { id: 'bulking', label: 'Bulking', description: 'Superávit para ganhar massa', kcalPerKg: 38, proteinPerKg: 2.0, fatPerKg: 1.0 },
  { id: 'maintenance', label: 'Manutenção', description: 'Manter peso e performance', kcalPerKg: 32, proteinPerKg: 1.8, fatPerKg: 0.9 },
];

export const goalLabel = (g: Goal) => GOAL_PRESETS.find((p) => p.id === g)?.label ?? g;

export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 300;

export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 250;

export interface Bmi {
  value: number;
  category: 'underweight' | 'normal' | 'overweight' | 'obese';
  label: string;
}

/** IMC (faixas da OMS). Peso fora de 30–300 kg ou altura fora de 100–250 cm: null. */
export function computeBmi(weightKg: number, heightCm: number): Bmi | null {
  if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) return null;
  if (!Number.isFinite(heightCm) || heightCm < MIN_HEIGHT_CM || heightCm > MAX_HEIGHT_CM) return null;
  const m = heightCm / 100;
  const value = Math.round((weightKg / (m * m)) * 10) / 10;
  if (value < 18.5) return { value, category: 'underweight', label: 'Abaixo do peso' };
  if (value < 25) return { value, category: 'normal', label: 'Peso normal' };
  if (value < 30) return { value, category: 'overweight', label: 'Sobrepeso' };
  return { value, category: 'obese', label: 'Obesidade' };
}

export interface WeightPoint {
  day: string;
  weight: number;
}

/** Série do gráfico de peso: ordenada por dia, do mais antigo ao mais recente. */
export function weightSeries(logs: { day: string; weight_kg: number }[]): WeightPoint[] {
  return [...logs]
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .map((l) => ({ day: l.day, weight: l.weight_kg }));
}

export interface Targets {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/**
 * Metas sugeridas a partir do peso e do objetivo.
 * kcal arredondada para dezenas; carboidrato = (kcal - proteína*4 - gordura*9) / 4, nunca negativo.
 * Peso fora de 30–300 kg: null.
 */
export function suggestTargets(weightKg: number, goal: Goal): Targets | null {
  if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) return null;
  const p = GOAL_PRESETS.find((x) => x.id === goal)!;
  const kcal = Math.round((weightKg * p.kcalPerKg) / 10) * 10;
  const protein_g = Math.round(weightKg * p.proteinPerKg);
  const fat_g = Math.round(weightKg * p.fatPerKg);
  const carbs_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  return { kcal, protein_g, carbs_g, fat_g };
}

export interface MacroSplit {
  /** kcal vindas de cada macro (proteína e carbo: 4 kcal/g; gordura: 9 kcal/g). */
  kcal: { protein: number; carbs: number; fat: number };
  total: number;
  /** Percentual de cada macro sobre o total (0–100). Total zero: tudo 0. */
  pct: { protein: number; carbs: number; fat: number };
}

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function macroSplit(protein_g: number, carbs_g: number, fat_g: number): MacroSplit {
  const kcal = { protein: pos(protein_g) * 4, carbs: pos(carbs_g) * 4, fat: pos(fat_g) * 9 };
  const total = kcal.protein + kcal.carbs + kcal.fat;
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  return { kcal, total, pct: { protein: pct(kcal.protein), carbs: pct(kcal.carbs), fat: pct(kcal.fat) } };
}

export type CheckTone = 'empty' | 'ok' | 'off';

/** Compara a soma dos macros com a meta de kcal. Tolerância de 5%. */
export function macroCheck(targetKcal: number, totalKcal: number): { tone: CheckTone; diff: number } {
  if (!(targetKcal > 0) || !(totalKcal > 0)) return { tone: 'empty', diff: 0 };
  const diff = totalKcal - targetKcal;
  return { tone: Math.abs(diff) / targetKcal <= 0.05 ? 'ok' : 'off', diff };
}
