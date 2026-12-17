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

export type AvatarResult = { ok: true; url: string } | { ok: false; error: string };

/** URL da foto de perfil do usuário atual, ou null se não houver (ou sem perfil ainda). */
export async function getAvatarUrl(): Promise<string | null> {
  const { data, error } = await supabase.from('user_nutrition_profiles').select('avatar_url').maybeSingle();
  if (error) return null;
  return (data?.avatar_url as string | null) ?? null;
}

/**
 * Envia a foto de perfil para o bucket "avatars" (pasta do próprio usuário), grava a URL
 * pública no perfil e devolve a URL já com um parâmetro anti-cache para a imagem atualizar.
 * `uri` é o caminho local da imagem escolhida; `ext` é a extensão (jpg, png, webp).
 */
export async function uploadAvatar(uri: string, ext = 'jpg'): Promise<AvatarResult> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return { ok: false, error: 'Sessão expirada. Entre novamente.' };
  const userId = userData.user.id;

  let bytes: ArrayBuffer;
  try {
    const res = await fetch(uri);
    bytes = await res.arrayBuffer();
  } catch {
    return { ok: false, error: 'Não foi possível ler a imagem escolhida.' };
  }
  if (bytes.byteLength > 5 * 1024 * 1024) {
    return { ok: false, error: 'A imagem é muito grande. Escolha uma foto de até 5 MB.' };
  }

  const safeExt = /^(jpg|jpeg|png|webp)$/i.test(ext) ? ext.toLowerCase() : 'jpg';
  const path = `${userId}/avatar.${safeExt}`;
  const contentType = safeExt === 'png' ? 'image/png' : safeExt === 'webp' ? 'image/webp' : 'image/jpeg';

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, bytes, { contentType, upsert: true });
  if (uploadError) return { ok: false, error: 'Não foi possível enviar a foto. Tente de novo.' };

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
  const url = `${pub.publicUrl}?v=${Date.now()}`;

  const { error: saveError } = await supabase
    .from('user_nutrition_profiles')
    .upsert({ user_id: userId, avatar_url: url, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (saveError) return { ok: false, error: 'A foto foi enviada, mas não foi possível salvar no perfil.' };

  return { ok: true, url };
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
