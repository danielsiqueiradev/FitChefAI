// Edge Function suggest-substitute (Deno). Lê com o JWT do usuário (RLS); não grava nada.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { AI_COOLDOWN_S, AI_DAILY_LIMIT } from '../_shared/ai-quota.ts';
import { callLlmJson } from '../_shared/llm-client.ts';
import { applyModelTier, resolveLlmConfig, tierTimeoutMs, type LlmSettingsRow } from '../_shared/llm-settings.ts';
import { SUBSTITUTES_RESPONSE_JSON_SCHEMA, type SubstitutionPantryItem } from '../_shared/substitution.ts';
import type { RecipeIngredient, Unit } from '../_shared/recipe-schema.ts';
import { createUsageRecorder, waitUntil } from '../_shared/usage-recorder.ts';
import { createSubstituteHandler, type SubstituteDeps } from './handler.ts';

// Só o service_role lê llm_settings (a chave editada pelo administrador).
const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const recorder = createUsageRecorder(service, (n) => Deno.env.get(n));

async function currentLlmConfig() {
  const { data, error } = await service
    .from('llm_settings')
    .select('api_key, api_url, model, fallback_models')
    .eq('id', 1)
    .maybeSingle();
  if (error) console.error(`[llm] falha ao ler llm_settings, usando segredos: ${error.message}`);
  return resolveLlmConfig(error ? null : ((data as LlmSettingsRow | null) ?? null), Deno.env);
}

function userClient(req: Request): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
}

function bearer(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '');
  return m ? m[1] : null;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

const deps: SubstituteDeps = {
  async authenticate(req) {
    const jwt = bearer(req);
    if (!jwt) return null;
    const { data, error } = await userClient(req).auth.getUser(jwt);
    return error || !data.user ? null : { id: data.user.id };
  },

  async loadRecipe(req, userId, recipeId) {
    const { data, error } = await userClient(req)
      .from('generated_recipes')
      .select('title, servings, ingredients_used, macros')
      .eq('id', recipeId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const m = (data.macros ?? {}) as Record<string, unknown>;
    return {
      title: data.title,
      servings: data.servings ?? null,
      ingredients: Array.isArray(data.ingredients_used) ? (data.ingredients_used as RecipeIngredient[]) : [],
      macros: { kcal: num(m.kcal), protein_g: num(m.protein_g), carbs_g: num(m.carbs_g), fat_g: num(m.fat_g) },
    };
  },

  async loadActivePantry(req, userId): Promise<SubstitutionPantryItem[]> {
    const { data, error } = await userClient(req)
      .from('pantry_items')
      .select('id, name, quantity, unit')
      .eq('user_id', userId)
      .gt('quantity', 0)
      .is('archived_at', null);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ id: r.id, name: r.name, quantity: Number(r.quantity), unit: r.unit as Unit }));
  },

  async loadRestrictions(req, userId) {
    const client = userClient(req);
    const [profile, prefs] = await Promise.all([
      client.from('user_nutrition_profiles').select('restrictions').eq('user_id', userId).maybeSingle(),
      client
        .from('ai_preferences')
        .select('model_tier, diet_tags, max_prep_minutes, servings, creativity, only_pantry, use_macros, notes')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);
    const r = profile.data?.restrictions;
    return {
      restrictions: Array.isArray(r) ? r.filter((x: unknown): x is string => typeof x === 'string') : [],
      preferences: prefs.data ?? null,
    };
  },

  async reserveAiCall(_req, userId) {
    const { data, error } = await service.rpc('reserve_ai_call', {
      p_user: userId,
      p_limit: AI_DAILY_LIMIT,
      p_cooldown_s: AI_COOLDOWN_S,
      p_exempt: false,
    });
    if (error || !data || typeof data !== 'object') return { ok: false, reason: 'quota_unavailable' };
    const r = data as Record<string, unknown>;
    if (r.ok === true && typeof r.day === 'string') return { ok: true, day: r.day };
    if (r.reason === 'quota_exceeded') {
      return { ok: false, reason: 'quota_exceeded', ...(typeof r.resets_at === 'string' ? { resetsAt: r.resets_at } : {}) };
    }
    if (r.reason === 'cooldown') {
      return {
        ok: false,
        reason: 'cooldown',
        ...(typeof r.retry_after_s === 'number' ? { retryAfterS: r.retry_after_s } : {}),
        ...(typeof r.resets_at === 'string' ? { resetsAt: r.resets_at } : {}),
      };
    }
    return { ok: false, reason: 'quota_unavailable' };
  },

  async refundAiCall(_req, userId, day) {
    const { error } = await service.rpc('refund_ai_call', { p_user: userId, p_day: day });
    if (error) throw new Error(error.message);
  },

  callLlm: async (prompt, tier) =>
    callLlmJson(
      prompt,
      { name: 'substitutes_response', schema: SUBSTITUTES_RESPONSE_JSON_SCHEMA, field: 'substitutes', maxTokens: 2048 },
      applyModelTier(await currentLlmConfig(), tier, Deno.env),
      fetch,
      tierTimeoutMs(tier),
      (e) => waitUntil(recorder.recordUsage({ model: e.model, source: 'substitute', status: e.status, usage: e.usage })),
    ),
};

Deno.serve(createSubstituteHandler(deps));
