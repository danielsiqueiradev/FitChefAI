import { supabase } from './supabase';

export interface LlmStatus {
  source: 'database' | 'secrets';
  key_hint: string | null;
  api_url: string | null;
  model: string | null;
  fallback_models: string[];
  updated_at: string | null;
}

export interface LlmSettingsInput {
  api_key?: string;
  api_url?: string;
  model?: string;
  fallback_models?: string[];
}

export type AdminResult<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

/**
 * Indica se o usuário logado é o administrador. A RLS de app_admins só devolve a própria
 * linha, então isso serve apenas para mostrar ou esconder a tela. A permissão real é
 * conferida pela Edge Function admin-llm-config.
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return false;
  const { data, error } = await supabase
    .from('app_admins')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  return !error && !!data;
}

async function call<T>(body: Record<string, unknown>, pick: (data: any) => T): Promise<AdminResult<T>> {
  const { data, error } = await supabase.functions.invoke('admin-llm-config', { body });
  if (error) {
    const context = (error as { context?: Response }).context;
    try {
      const payload = context && typeof context.json === 'function' ? await context.json() : null;
      if (payload?.error) return { ok: false, code: payload.error.code, message: payload.error.message };
    } catch {
      // corpo não é JSON
    }
    return { ok: false, code: 'unknown', message: 'Não foi possível falar com o servidor. Tente de novo.' };
  }
  return { ok: true, value: pick(data) };
}

export const getLlmStatus = () => call({ action: 'get' }, (d) => d.status as LlmStatus);

/** Testa a combinação informada (campos vazios usam a configuração atual) sem salvar. */
export const testLlmSettings = (input: LlmSettingsInput) =>
  call({ action: 'test', ...input }, (d) => d.status as LlmStatus);

/** Testa e, se o LLM responder, salva. */
export const saveLlmSettings = (input: LlmSettingsInput) =>
  call({ action: 'save', ...input }, (d) => d.status as LlmStatus);

/** Apaga a configuração do banco e volta a usar os segredos da Edge Function. */
export const resetLlmSettings = () => call({ action: 'reset' }, (d) => d.status as LlmStatus);
