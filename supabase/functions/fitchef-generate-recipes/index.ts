// Edge Function fitchef-generate-recipes (Deno). Lê e grava com o JWT do usuário (RLS).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { callLlm } from '../_shared/llm-client.ts';
import { resolveLlmConfig, type LlmSettingsRow } from '../_shared/llm-settings.ts';
import { createHandler, type HandlerDeps, type PantryRow, type ProfileData } from './handler.ts';

// Só o service_role lê llm_settings (a chave editada pelo administrador).
const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Configuração do banco, se houver; senão os segredos da função. */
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

const deps: HandlerDeps = {
  async authenticate(req) {
    const jwt = bearer(req);
    if (!jwt) return null;
    const { data, error } = await userClient(req).auth.getUser(jwt);
    return error || !data.user ? null : { id: data.user.id };
  },

  async loadProfile(req, userId): Promise<ProfileData | null> {
    const { data, error } = await userClient(req)
      .from('user_nutrition_profiles')
      .select('daily_kcal_target, protein_target_g, carbs_target_g, fat_target_g, restrictions')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const restrictions = Array.isArray(data.restrictions)
      ? data.restrictions.filter((r: unknown): r is string => typeof r === 'string')
      : [];
    return {
      macros: {
        daily_kcal_target: data.daily_kcal_target ?? 0,
        protein_target_g: data.protein_target_g ?? 0,
        carbs_target_g: data.carbs_target_g ?? 0,
        fat_target_g: data.fat_target_g ?? 0,
      },
      restrictions,
    };
  },

  async loadActivePantry(req, userId): Promise<PantryRow[]> {
    const { data, error } = await userClient(req)
      .from('pantry_items')
      .select('id, name, quantity, unit, expires_at')
      .eq('user_id', userId)
      .gt('quantity', 0)
      .is('archived_at', null);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ ...r, quantity: Number(r.quantity) })) as PantryRow[];
  },

  callLlm: async (prompt) => callLlm(prompt, await currentLlmConfig()),

  async saveRecipes(req, userId, mealType, recipes) {
    const rows = recipes.map((r) => ({
      user_id: userId,
      title: r.title,
      meal_type: mealType,
      prep_time_minutes: r.prep_time_minutes,
      ingredients_used: r.ingredients,
      instructions: r.instructions,
      macros: r.macros,
    }));
    const { data, error } = await userClient(req).from('generated_recipes').insert(rows).select('id');
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: { id: string }) => r.id);
  },

  async loadRecentTitles(req, userId) {
    const { data, error } = await userClient(req)
      .from('generated_recipes')
      .select('title')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(15);
    if (error) throw new Error(error.message);
    return [...new Set((data ?? []).map((r: { title: string }) => r.title))];
  },

  now: () => new Date(),
};

Deno.serve(createHandler(deps));
