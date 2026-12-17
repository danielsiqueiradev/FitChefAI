import {
  DEFAULT_AI_PREFERENCES,
  validateAiPreferences,
  type AiPreferences,
} from '../../supabase/functions/_shared/ai-preferences';
import { supabase } from './supabase';

export type { AiPreferences };

const COLUMNS = 'model_tier, diet_tags, max_prep_minutes, servings, creativity, only_pantry, use_macros, notes';

/** Preferências do usuário logado. Sem linha no banco (ou linha inválida): os padrões. */
export async function getAiPreferences(): Promise<AiPreferences> {
  const { data, error } = await supabase.from('ai_preferences').select(COLUMNS).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { ...DEFAULT_AI_PREFERENCES };
  const v = validateAiPreferences(data);
  return v.ok ? v.value : { ...DEFAULT_AI_PREFERENCES };
}

export type SaveAiPreferencesResult = { ok: true; value: AiPreferences } | { ok: false; errors: string[] };

/** Valida e faz upsert por user_id. A RLS só deixa gravar a própria linha. */
export async function saveAiPreferences(input: unknown): Promise<SaveAiPreferencesResult> {
  const v = validateAiPreferences(input);
  if (!v.ok) return v;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, errors: ['Sessão expirada. Entre novamente.'] };
  const { error } = await supabase
    .from('ai_preferences')
    .upsert({ user_id: userData.user.id, ...v.value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) return { ok: false, errors: [error.message] };
  return { ok: true, value: v.value };
}
