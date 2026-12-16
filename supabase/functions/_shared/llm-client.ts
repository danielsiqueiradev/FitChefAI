// Cliente REST do LLM (API compatível com chat completions + Structured Outputs).
// Chave, endpoint e modelo vêm de variáveis de ambiente; nada fica em código.
import { RECIPES_RESPONSE_JSON_SCHEMA } from './recipe-schema.ts';

export interface LlmConfig {
  apiKey: string;
  apiUrl: string;
  model: string;
  /** Modelos tentados, em ordem, quando o principal continua indisponível. */
  fallbackModels?: string[];
  /** Espera antes de cada nova tentativa no mesmo modelo. Vazio: sem novas tentativas. */
  retryDelaysMs?: number[];
}

/** Status HTTP que indicam indisponibilidade temporária e merecem nova tentativa. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type LlmErrorCode = 'llm_unavailable' | 'invalid_llm_output';

export class LlmError extends Error {
  constructor(public code: LlmErrorCode, message: string) {
    super(message);
    this.name = 'LlmError';
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Lê LLM_API_KEY, LLM_API_URL e LLM_MODEL de Deno.env. */
export function loadLlmConfig(
  env: { get(key: string): string | undefined } = (globalThis as any).Deno.env,
): LlmConfig {
  const apiKey = env.get('LLM_API_KEY');
  const apiUrl = env.get('LLM_API_URL');
  const model = env.get('LLM_MODEL');
  if (!apiKey || !apiUrl || !model) {
    throw new LlmError('llm_unavailable', 'LLM_API_KEY, LLM_API_URL e LLM_MODEL devem estar definidas');
  }
  const fallbackModels = (env.get('LLM_FALLBACK_MODELS') ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && m !== model);
  return { apiKey, apiUrl, model, fallbackModels, retryDelaysMs: [1000, 3000] };
}

export function buildLlmRequestBody(model: string, prompt: { system: string; user: string }) {
  return {
    model,
    temperature: 0.0,
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'recipes_response', strict: true, schema: RECIPES_RESPONSE_JSON_SCHEMA },
    },
  };
}

/**
 * Chama o LLM e devolve o valor bruto de `recipes` (a validar com `parseRecipes`).
 * Erros temporários (rede, timeout, 429 e 5xx) são repetidos conforme `retryDelaysMs`
 * e depois passam para `fallbackModels`. Se tudo falhar: `llm_unavailable`.
 * Corpo que não é JSON ou sem `recipes`: `invalid_llm_output`.
 */
export async function callLlm(
  prompt: { system: string; user: string },
  config: LlmConfig,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 60000,
): Promise<unknown> {
  const models = [config.model, ...(config.fallbackModels ?? [])];
  const delays = config.retryDelaysMs ?? [];
  let lastError = 'sem resposta';

  for (const model of models) {
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      if (attempt > 0) await sleep(delays[attempt - 1]);
      let res: Response;
      try {
        res = await fetchImpl(config.apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify(buildLlmRequestBody(model, prompt)),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        lastError = `${model}: falha ao chamar o LLM: ${(e as Error).message}`;
        continue;
      }
      if (res.ok) return readRecipes(res);
      lastError = `${model}: LLM respondeu com status ${res.status}`;
      // Erro não temporário (ex.: 400, 401, 404): não adianta repetir no mesmo modelo.
      if (!RETRYABLE_STATUS.has(res.status)) break;
    }
  }
  console.error(`[llm] indisponível: ${lastError}`);
  throw new LlmError('llm_unavailable', lastError);
}

async function readRecipes(res: Response): Promise<unknown> {
  try {
    const body = await res.json();
    const content = body?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    if (parsed === null || typeof parsed !== 'object' || !('recipes' in parsed)) {
      throw new Error('campo recipes ausente');
    }
    return (parsed as { recipes: unknown }).recipes;
  } catch (e) {
    throw new LlmError('invalid_llm_output', `Resposta do LLM inválida: ${(e as Error).message}`);
  }
}
