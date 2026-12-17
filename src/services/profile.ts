import { validateProfileInput, type NutritionProfileInput } from '../domain';
import { supabase } from './supabase';

export type SaveProfileResult = { ok: true; value: NutritionProfileInput } | { ok: false; errors: string[] };

export async function getProfile(): Promise<NutritionProfileInput | null> {
  const { data, error } = await supabase
    .from('user_nutrition_profiles')
    .select('goal, daily_kcal_target, protein_target_g, carbs_target_g, fat_target_g, restrictions, weight_kg, height_cm')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || !data.goal) return null;
  return {
    goal: data.goal,
    daily_kcal_target: data.daily_kcal_target ?? 0,
    protein_target_g: data.protein_target_g ?? 0,
    carbs_target_g: data.carbs_target_g ?? 0,
    fat_target_g: data.fat_target_g ?? 0,
    restrictions: Array.isArray(data.restrictions) ? (data.restrictions as string[]) : [],
    weight_kg: data.weight_kg == null ? null : Number(data.weight_kg),
    height_cm: data.height_cm == null ? null : Number(data.height_cm),
  };
}

/** Dia local no formato YYYY-MM-DD. */
function localDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Histórico de peso do usuário atual, do mais antigo ao mais recente. */
export async function getWeightLogs(limitDays = 180): Promise<{ day: string; weight_kg: number }[]> {
  const since = new Date();
  since.setDate(since.getDate() - limitDays);
  const { data, error } = await supabase
    .from('weight_logs')
    .select('day, weight_kg')
    .gte('day', localDay(since))
    .order('day', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ day: String(r.day), weight_kg: Number(r.weight_kg) }));
}

/** Valida com validateProfileInput e faz upsert por user_id (as colunas de meta são INT). */
export async function saveProfile(input: unknown): Promise<SaveProfileResult> {
  const validated = validateProfileInput(input);
  if (!validated.ok) return validated;
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return { ok: false, errors: ['Usuário não autenticado.'] };
  const v = validated.value;
  const { error } = await supabase.from('user_nutrition_profiles').upsert(
    {
      user_id: userData.user.id,
      goal: v.goal,
      daily_kcal_target: Math.round(v.daily_kcal_target),
      protein_target_g: Math.round(v.protein_target_g),
      carbs_target_g: Math.round(v.carbs_target_g),
      fat_target_g: Math.round(v.fat_target_g),
      restrictions: v.restrictions,
      weight_kg: v.weight_kg ?? null,
      height_cm: v.height_cm ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) return { ok: false, errors: [error.message] };
  if (v.weight_kg != null) {
    try {
      const now = new Date();
      const { error: logError } = await supabase
        .from('weight_logs')
        .upsert(
          { user_id: userData.user.id, day: localDay(now), weight_kg: v.weight_kg, recorded_at: now.toISOString() },
          { onConflict: 'user_id,day' },
        );
      if (logError) console.warn('Não foi possível registrar o peso do dia:', logError.message);
    } catch (e) {
      console.warn('Não foi possível registrar o peso do dia:', e);
    }
  }
  return { ok: true, value: v };
}
