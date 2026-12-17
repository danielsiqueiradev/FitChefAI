// Handler da Edge Function suggest-substitute com dependências injetáveis (sem imports de Deno/supabase-js).
// "Por qual outro item da minha despensa posso trocar isso sem quebrar os macros?"
import { dietBlockedTerms, matchesDietTerm, validateAiPreferences, type ModelTier } from '../_shared/ai-preferences.ts';
import {
  buildSubstitutionPrompt,
  substitutionCandidates,
  validateSubstitutes,
  type Substitute,
  type SubstitutionPantryItem,
  type SubstitutionRecipe,
} from '../_shared/substitution.ts';
import { sameFood } from '../_shared/synonyms.ts';
import { toSmallUnits } from '../_shared/unit-normalize.ts';

export interface SubstituteResponse {
  substitutes: Substitute[];
  reason?: 'no_candidates';
}

type ErrorCode =
  | 'unauthorized'
  | 'invalid_request'
  | 'not_found'
  | 'llm_unavailable'
  | 'invalid_llm_output'
  | 'internal_error'
  | 'quota_exceeded'
  | 'cooldown'
  | 'quota_unavailable';

export type ReserveResult =
  | { ok: true; day: string }
  | { ok: false; reason: 'quota_exceeded' | 'cooldown' | 'quota_unavailable'; retryAfterS?: number; resetsAt?: string };

export interface SubstituteDeps {
  authenticate(req: Request): Promise<{ id: string } | null>;
  /** Receita do próprio usuário (RLS), ou null. */
  loadRecipe(req: Request, userId: string, recipeId: string): Promise<SubstitutionRecipe | null>;
  /** Active_Pantry_Items: quantity > 0 e archived_at nulo. */
  loadActivePantry(req: Request, userId: string): Promise<SubstitutionPantryItem[]>;
  /** Restrições do perfil e preferências da IA (linha bruta). Falha: sem filtros extras. */
  loadRestrictions?(req: Request, userId: string): Promise<{ restrictions: string[]; preferences: unknown | null }>;
  /** Reserva atomicamente uma chamada da cota diária (AI_Quota_Guard). */
  reserveAiCall(req: Request, userId: string): Promise<ReserveResult>;
  /** Devolve a chamada reservada quando o LLM ficou indisponível. */
  refundAiCall(req: Request, userId: string, day: string): Promise<void>;
  /** Chama o LLM e devolve o valor bruto de `substitutes`. Lança erro com `code`. */
  callLlm(prompt: { system: string; user: string }, tier: ModelTier): Promise<unknown>;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

const err = (status: number, code: ErrorCode, message: string) => json(status, { error: { code, message } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateSubstituteRequest(body: unknown): { ok: true; recipeId: string; index: number } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, error: 'corpo deve ser um objeto JSON' };
  const b = body as Record<string, unknown>;
  if (typeof b.recipe_id !== 'string' || !UUID_RE.test(b.recipe_id)) return { ok: false, error: 'recipe_id inválido' };
  if (typeof b.ingredient_index !== 'number' || !Number.isInteger(b.ingredient_index) || b.ingredient_index < 0) {
    return { ok: false, error: 'ingredient_index deve ser um inteiro >= 0' };
  }
  return { ok: true, recipeId: b.recipe_id, index: b.ingredient_index };
}

export function createSubstituteHandler(deps: SubstituteDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    if (req.method !== 'POST') return err(405, 'invalid_request', 'Use POST');

    const user = await deps.authenticate(req).catch(() => null);
    if (!user) return err(401, 'unauthorized', 'Usuário não autenticado');

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return err(400, 'invalid_request', 'Corpo da requisição não é JSON válido');
    }
    const parsed = validateSubstituteRequest(body);
    if (!parsed.ok) return err(400, 'invalid_request', parsed.error);

    let recipe: SubstitutionRecipe | null;
    let pantry: SubstitutionPantryItem[];
    try {
      recipe = await deps.loadRecipe(req, user.id, parsed.recipeId);
      pantry = recipe ? await deps.loadActivePantry(req, user.id) : [];
    } catch (e) {
      return err(500, 'internal_error', `Falha ao carregar dados: ${(e as Error).message}`);
    }
    if (!recipe) return err(404, 'not_found', 'Receita não encontrada');
    if (parsed.index >= recipe.ingredients.length) return err(400, 'invalid_request', 'Ingrediente inexistente na receita');

    const extra = deps.loadRestrictions
      ? await deps.loadRestrictions(req, user.id).catch(() => ({ restrictions: [] as string[], preferences: null }))
      : { restrictions: [] as string[], preferences: null };
    const prefs = extra.preferences ? validateAiPreferences(extra.preferences) : null;
    const blocked = [...extra.restrictions, ...dietBlockedTerms(prefs && prefs.ok ? prefs.value.diet_tags : [])];
    const tier: ModelTier = prefs && prefs.ok ? prefs.value.model_tier : 'balanced';

    const candidates = substitutionCandidates(recipe, parsed.index, pantry).filter(
      (p) => !blocked.some((term) => matchesDietTerm(p.name, term) || sameFood(p.name, term)),
    );
    // Sem item que possa entrar no lugar: avisa sem gastar uma chamada à IA.
    if (candidates.length === 0) return json(200, { substitutes: [], reason: 'no_candidates' } satisfies SubstituteResponse);

    // Uma única reserva por pedido (retentativas do LLM ficam dentro de callLlm).
    let reservation: ReserveResult;
    try {
      reservation = await deps.reserveAiCall(req, user.id);
    } catch {
      reservation = { ok: false, reason: 'quota_unavailable' };
    }
    if (!reservation.ok) {
      if (reservation.reason === 'quota_exceeded') {
        return json(429, {
          error: {
            code: 'quota_exceeded',
            message: 'Limite diário de chamadas à IA atingido',
            ...(reservation.resetsAt ? { resets_at: reservation.resetsAt } : {}),
          },
        });
      }
      if (reservation.reason === 'cooldown') {
        return json(429, {
          error: {
            code: 'cooldown',
            message: 'Aguarde alguns segundos para pedir de novo',
            ...(reservation.retryAfterS != null ? { retry_after_s: reservation.retryAfterS } : {}),
          },
        });
      }
      return err(503, 'quota_unavailable', 'Não foi possível verificar o limite de uso da IA. Tente novamente');
    }
    const quotaDay = reservation.day;

    let raw: unknown;
    try {
      // Prompt em g e ml (150 g, não 0.15 kg); validateSubstitutes converte de volta para a unidade do item.
      const promptRecipe = { ...recipe, ingredients: toSmallUnits(recipe.ingredients) };
      raw = await deps.callLlm(buildSubstitutionPrompt(promptRecipe, parsed.index, toSmallUnits(candidates)), tier);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'invalid_llm_output') return err(502, 'invalid_llm_output', 'O LLM retornou uma resposta inválida');
      if (code === 'llm_unavailable') {
        try {
          await deps.refundAiCall(req, user.id, quotaDay);
        } catch (re) {
          console.error(`[quota] falha ao devolver a chamada: ${(re as Error).message}`);
        }
      }
      return err(503, 'llm_unavailable', 'O LLM está indisponível. Tente novamente');
    }
    return json(200, { substitutes: validateSubstitutes(raw, candidates) } satisfies SubstituteResponse);
  };
}
