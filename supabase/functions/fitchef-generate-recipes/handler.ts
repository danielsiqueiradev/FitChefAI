// Handler da Edge Function com dependências injetáveis (sem imports de Deno/supabase-js).
// Requirements: 2.4, 3.1, 3.9, 3.10, 6.3
import { filterRecipes, resolveSynonymMissing } from '../_shared/recipe-filter.ts';
import { normalizeUnits, toSmallUnits } from '../_shared/unit-normalize.ts';
import { sanitizeLlmRecipes } from '../_shared/llm-sanitize.ts';
import { parseCraving, type Craving } from '../_shared/cravings.ts';
import {
  filterByMode,
  maxPrepForMode,
  parseGenerationMode,
  servingsForMode,
  type GenerationMode,
  type GenerationModeId,
  type MacroTarget,
} from '../_shared/generation-modes.ts';
import {
  DEFAULT_AI_PREFERENCES,
  remainingMacros,
  validateAiPreferences,
  withinPrepTime,
  withoutDietTerms,
  type AiPreferences,
  type MacroValues,
  type ModelTier,
} from '../_shared/ai-preferences.ts';
import { filterByPortion } from '../_shared/portion-rules.ts';
import { parseRecipes } from '../_shared/recipe-schema.ts';
import type { Recipe, Unit } from '../_shared/recipe-schema.ts';
import { capPantryForPrompt } from '../_shared/ai-quota.ts';
import { buildPrompt, isNearExpiryItem } from '../_shared/prompt.ts';
import type { PromptMacroTargets, PromptPantryItem } from '../_shared/prompt.ts';

export const MEAL_TYPES = ['café da manhã', 'colação', 'almoço', 'lanche', 'jantar', 'ceia', 'pré-treino', 'pós-treino', 'sobremesa'] as const;
export type DbMealType = (typeof MEAL_TYPES)[number];

export interface GenerateRequest {
  meal_type: DbMealType;
  almost_mode?: boolean;
  /** Início do dia local do usuário (ISO), para somar o que já foi consumido hoje. */
  day_start?: string | null;
  /** Modo sugestão: desejo pronto (ex.: "massa") ou texto livre (até 60 caracteres). */
  craving_id?: string | null;
  craving_text?: string | null;
  /** "Deixe fit": versão fitness do prato desejado. */
  craving_fit?: boolean;
  /** Modo de geração: normal, mealprep, macro, quick ou expiring. */
  mode?: GenerationModeId;
  mealprep_days?: number;
  macro_target?: Partial<MacroTarget>;
}

export type SavedRecipe = Recipe & { id: string; meal_type: DbMealType; servings: number; generation_mode: GenerationModeId };

export interface GenerateResponse {
  recipes: SavedRecipe[];
  reason?: 'empty_pantry' | 'no_expiring' | 'insufficient_portion_stock';
}

export type ErrorCode =
  | 'unauthorized'
  | 'invalid_llm_output'
  | 'llm_unavailable'
  | 'invalid_request'
  | 'internal_error'
  | 'quota_exceeded'
  | 'cooldown'
  | 'quota_unavailable';
export interface ErrorResponse {
  error: { code: ErrorCode; message: string; resets_at?: string; retry_after_s?: number };
}

export type ReserveResult =
  | { ok: true; day: string }
  | { ok: false; reason: 'quota_exceeded' | 'cooldown' | 'quota_unavailable'; retryAfterS?: number; resetsAt?: string };

export interface ProfileData {
  macros: PromptMacroTargets;
  restrictions: string[];
}

export interface PantryRow {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  expires_at: string | null;
}

/** Todas as operações de dados usam o contexto do usuário autenticado (JWT + RLS). */
export interface HandlerDeps {
  /** Devolve o id do usuário autenticado pelo JWT da requisição, ou null. */
  authenticate(req: Request): Promise<{ id: string } | null>;
  loadProfile(req: Request, userId: string): Promise<ProfileData | null>;
  /** Active_Pantry_Items: quantity > 0 e archived_at nulo. */
  loadActivePantry(req: Request, userId: string): Promise<PantryRow[]>;
  /** Chama o LLM e devolve o valor bruto de `recipes`. Lança erro com `code`. */
  callLlm(prompt: { system: string; user: string }, tier: ModelTier): Promise<unknown>;
  /** Grava as Recipes e devolve os ids, na mesma ordem. */
  saveRecipes(
    req: Request,
    userId: string,
    mealType: DbMealType,
    recipes: Recipe[],
    servings: number,
    mode: GenerationModeId,
  ): Promise<string[]>;
  /** Títulos das receitas geradas recentemente, para o LLM não repetir. Opcional. */
  loadRecentTitles?(req: Request, userId: string): Promise<string[]>;
  /** Preferências da tela "Configurar IA" (linha bruta do banco, validada aqui). Opcional. */
  loadPreferences?(req: Request, userId: string): Promise<unknown | null>;
  /** Soma dos macros das receitas feitas desde `dayStart`. Opcional. */
  loadConsumedSince?(req: Request, userId: string, dayStart: string): Promise<MacroValues>;
  /** Reserva atomicamente uma chamada da cota diária (AI_Quota_Guard). */
  reserveAiCall(req: Request, userId: string, exempt: boolean): Promise<ReserveResult>;
  /** Devolve a chamada reservada quando o LLM ficou indisponível. */
  refundAiCall(req: Request, userId: string, day: string): Promise<void>;
  /** Administradores ficam isentos do limite diário. Opcional (ausente = false). */
  isAdmin?(userId: string): Promise<boolean>;
  now(): Date;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: GenerateResponse | ErrorResponse): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function err(status: number, code: ErrorCode, message: string): Response {
  return json(status, { error: { code, message } });
}

export function validateGenerateRequest(
  body: unknown,
):
  | {
      ok: true;
      value: Required<Pick<GenerateRequest, 'meal_type' | 'almost_mode' | 'day_start'>> & {
        craving: Craving | null;
        mode: GenerationMode;
      };
    }
  | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'corpo deve ser um objeto JSON' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.meal_type !== 'string' || !(MEAL_TYPES as readonly string[]).includes(b.meal_type)) {
    return { ok: false, error: `meal_type deve ser um de: ${MEAL_TYPES.join(', ')}` };
  }
  if (b.almost_mode !== undefined && typeof b.almost_mode !== 'boolean') {
    return { ok: false, error: 'almost_mode deve ser boolean' };
  }
  let day_start: string | null = null;
  if (b.day_start !== undefined && b.day_start !== null) {
    if (typeof b.day_start !== 'string' || Number.isNaN(Date.parse(b.day_start))) {
      return { ok: false, error: 'day_start deve ser uma data ISO' };
    }
    day_start = new Date(b.day_start).toISOString();
  }
  const craving = parseCraving(b);
  if (!craving.ok) return { ok: false, error: craving.error };
  const mode = parseGenerationMode(b);
  if (!mode.ok) return { ok: false, error: mode.error };
  return {
    ok: true,
    value: {
      meal_type: b.meal_type as DbMealType,
      almost_mode: b.almost_mode === true,
      day_start,
      craving: craving.value,
      mode: mode.value,
    },
  };
}

const EMPTY_MACROS: PromptMacroTargets = {
  daily_kcal_target: 0,
  protein_target_g: 0,
  carbs_target_g: 0,
  fat_target_g: 0,
};

export function createHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    if (req.method !== 'POST') return err(405, 'invalid_request', 'Use POST');

    let user: { id: string } | null;
    try {
      user = await deps.authenticate(req);
    } catch {
      user = null;
    }
    if (!user) return err(401, 'unauthorized', 'Usuário não autenticado');

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return err(400, 'invalid_request', 'Corpo da requisição não é JSON válido');
    }
    const parsedReq = validateGenerateRequest(body);
    if (!parsedReq.ok) return err(400, 'invalid_request', parsedReq.error);
    const { meal_type: mealType, almost_mode: almostMode, day_start: dayStart, craving, mode } = parsedReq.value;

    let profile: ProfileData | null;
    let pantry: PantryRow[];
    try {
      profile = await deps.loadProfile(req, user.id);
      pantry = await deps.loadActivePantry(req, user.id);
    } catch (e) {
      return err(500, 'internal_error', `Falha ao carregar dados: ${(e as Error).message}`);
    }

    if (pantry.length === 0) return json(200, { recipes: [], reason: 'empty_pantry' });

    const today = deps.now();
    const nearExpiryIds = new Set(pantry.filter((p) => isNearExpiryItem(p.expires_at, today)).map((p) => p.id));
    // Vence Logo sem nada vencendo: avisa sem gastar uma chamada à IA.
    if (mode.id === 'expiring' && nearExpiryIds.size === 0) return json(200, { recipes: [], reason: 'no_expiring' });

    const restrictions = profile?.restrictions ?? [];
    // Histórico, preferências e consumo do dia são opcionais: falhar ao ler não impede a geração.
    const recentTitles = deps.loadRecentTitles
      ? await deps.loadRecentTitles(req, user.id).catch(() => [] as string[])
      : [];
    const rawPrefs = deps.loadPreferences ? await deps.loadPreferences(req, user.id).catch(() => null) : null;
    const checkedPrefs = rawPrefs ? validateAiPreferences(rawPrefs) : null;
    const prefs: AiPreferences = checkedPrefs && checkedPrefs.ok ? checkedPrefs.value : DEFAULT_AI_PREFERENCES;
    const macros = profile?.macros ?? EMPTY_MACROS;
    let remaining: MacroValues | null = null;
    if (prefs.use_macros && dayStart && deps.loadConsumedSince && macros.daily_kcal_target > 0) {
      const consumed = await deps.loadConsumedSince(req, user.id, dayStart).catch(() => null);
      if (consumed) {
        remaining = remainingMacros(
          { kcal: macros.daily_kcal_target, protein_g: macros.protein_target_g, carbs_g: macros.carbs_target_g, fat_g: macros.fat_target_g },
          consumed,
        );
      }
    }
    // O modo ajusta porções e tempo máximo; o resto vem das preferências do usuário.
    const effective: AiPreferences = {
      ...prefs,
      servings: servingsForMode(mode, prefs.servings),
      max_prep_minutes: maxPrepForMode(mode, prefs.max_prep_minutes),
    };
    // O LLM vê a despensa em g e ml (1 kg -> 1000 g); normalizeUnits converte a resposta de volta.
    // O prompt recebe no máximo 80 itens (vencendo primeiro); o filtro de estoque usa a despensa inteira.
    const promptPantry: PromptPantryItem[] = toSmallUnits(capPantryForPrompt(pantry, today).map((p) => ({ ...p })));
    const prompt = buildPrompt({
      pantry: promptPantry,
      restrictions,
      macros,
      mealType,
      almostMode,
      today,
      recentTitles,
      preferences: effective,
      servings: effective.servings,
      // No Fecha Macro o alvo é o que o usuário digitou, não o que falta do dia.
      remaining: mode.id === 'macro' ? null : remaining,
      craving,
      mode,
    });

    // Uma única reserva por requisição, mesmo que callLlm tente de novo ou use fallback por dentro.
    let exempt = false;
    if (deps.isAdmin) {
      try {
        exempt = await deps.isAdmin(user.id);
      } catch {
        exempt = false;
      }
    }
    let reservation: ReserveResult;
    try {
      reservation = await deps.reserveAiCall(req, user.id, exempt);
    } catch {
      reservation = { ok: false, reason: 'quota_unavailable' };
    }
    if (!reservation.ok) {
      if (reservation.reason === 'quota_exceeded') {
        return json(429, {
          error: {
            code: 'quota_exceeded',
            message: 'Limite diário de gerações atingido',
            ...(reservation.resetsAt ? { resets_at: reservation.resetsAt } : {}),
          },
        });
      }
      if (reservation.reason === 'cooldown') {
        return json(429, {
          error: {
            code: 'cooldown',
            message: 'Aguarde alguns segundos para gerar de novo',
            ...(reservation.retryAfterS != null ? { retry_after_s: reservation.retryAfterS } : {}),
          },
        });
      }
      return err(503, 'quota_unavailable', 'Não foi possível verificar o limite de gerações. Tente novamente');
    }
    const quotaDayKey = reservation.day;

    let raw: unknown;
    try {
      raw = await deps.callLlm(prompt, prefs.model_tier);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'invalid_llm_output') return err(502, 'invalid_llm_output', 'O LLM retornou uma resposta inválida');
      if (code === 'llm_unavailable') {
        try {
          await deps.refundAiCall(req, user.id, quotaDayKey);
        } catch (re) {
          console.error(`[quota] falha ao devolver a chamada: ${(re as Error).message}`);
        }
      }
      return err(503, 'llm_unavailable', 'O LLM está indisponível. Tente novamente');
    }

    const parsed = parseRecipes(sanitizeLlmRecipes(raw));
    if (!parsed.ok) return err(502, 'invalid_llm_output', 'O LLM retornou JSON fora do schema de Recipe');

    // Porcionamento antes de normalizeUnits: as quantidades ainda estão na Small_Unit que o LLM recebeu.
    const portion = filterByPortion(parsed.value, effective.servings);
    // Sinônimos (ex.: aipim x mandioca): ingrediente ausente com equivalente na despensa vira in_stock.
    // A despensa vai em Small_Unit, a mesma unidade das quantidades do LLM neste ponto.
    const smallPantry = toSmallUnits(pantry.map((p) => ({ ...p })));
    const synonymResolved = portion.accepted.map((r) => resolveSynonymMissing(r, smallPantry));
    const accepted = filterByMode(
      withinPrepTime(
        withoutDietTerms(filterRecipes(normalizeUnits(synonymResolved, pantry), { pantry, restrictions, almostMode }), effective.diet_tags),
        effective.max_prep_minutes,
      ),
      mode,
      nearExpiryIds,
    );
    if (accepted.length === 0) {
      if (portion.rejectedByPortion > 0) return json(200, { recipes: [], reason: 'insufficient_portion_stock' });
      return json(200, { recipes: [] });
    }

    let ids: string[];
    try {
      ids = await deps.saveRecipes(req, user.id, mealType, accepted, effective.servings, mode.id);
    } catch (e) {
      return err(500, 'internal_error', `Falha ao salvar receitas: ${(e as Error).message}`);
    }
    if (ids.length !== accepted.length) return err(500, 'internal_error', 'Falha ao salvar receitas');

    return json(200, {
      recipes: accepted.map((r, i) => ({
        ...r,
        id: ids[i],
        meal_type: mealType,
        servings: effective.servings,
        generation_mode: mode.id,
      })),
    });
  };
}
