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

/** Uma tentativa HTTP ao LLM. `status` null = falha de rede/timeout; `usage` só em resposta 2xx legível. */
export type AttemptEvent = {
  model: string;
  status: number | null;
  usage: { prompt: number | null; completion: number | null; total: number | null } | null;
};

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

/** Formato de resposta pedido ao LLM (JSON Schema estrito) e o campo lido da resposta. */
export interface LlmJsonFormat {
  name: string;
  schema: unknown;
  field: string;
  /** Teto de tokens da resposta (`max_tokens`); omitido quando indefinido. */
  maxTokens?: number;
}

const RECIPES_FORMAT: LlmJsonFormat = {
  name: 'recipes_response',
  schema: RECIPES_RESPONSE_JSON_SCHEMA,
  field: 'recipes',
  maxTokens: 8192,
};

export function buildLlmRequestBody(
  model: string,
  prompt: { system: string; user: string },
  format: LlmJsonFormat = RECIPES_FORMAT,
) {
  return {
    model,
    temperature: 0.0,
    ...(format.maxTokens !== undefined ? { max_tokens: format.maxTokens } : {}),
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: format.name, strict: true, schema: format.schema },
    },
  };
}

/**
 * Chama o LLM e devolve o valor bruto de `recipes` (a validar com `parseRecipes`).
 * Erros temporários (rede, timeout, 429 e 5xx) são repetidos conforme `retryDelaysMs`
 * e depois passam para `fallbackModels`. Se tudo falhar: `llm_unavailable`.
 * Corpo que não é JSON ou sem `recipes`: `invalid_llm_output`.
 */
export function callLlm(
  prompt: { system: string; user: string },
  config: LlmConfig,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 60000,
  onAttempt?: (e: AttemptEvent) => void,
): Promise<unknown> {
  return callLlmJson(prompt, RECIPES_FORMAT, config, fetchImpl, timeoutMs, onAttempt);
}

/** Igual a `callLlm`, mas com qualquer schema; devolve o valor bruto de `format.field`. */
export async function callLlmJson(
  prompt: { system: string; user: string },
  format: LlmJsonFormat,
  config: LlmConfig,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 60000,
  onAttempt?: (e: AttemptEvent) => void,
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
          body: JSON.stringify(buildLlmRequestBody(model, prompt, format)),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        notify(onAttempt, { model, status: null, usage: null });
        lastError = `${model}: falha ao chamar o LLM: ${(e as Error).message}`;
        continue;
      }
      if (res.ok) {
        let body: unknown;
        let bodyError: unknown = null;
        try {
          body = await res.json();
        } catch (e) {
          bodyError = e;
        }
        notify(onAttempt, { model, status: res.status, usage: bodyError ? null : extractUsage(body) });
        if (bodyError) {
          throw new LlmError('invalid_llm_output', `Resposta do LLM inválida: ${(bodyError as Error).message}`);
        }
        return readField(body, format.field);
      }
      notify(onAttempt, { model, status: res.status, usage: null });
      lastError = `${model}: LLM respondeu com status ${res.status}`;
      // Erro não temporário (ex.: 400, 401, 404): não adianta repetir no mesmo modelo.
      if (!RETRYABLE_STATUS.has(res.status)) break;
    }
  }
  console.error(`[llm] indisponível: ${lastError}`);
  throw new LlmError('llm_unavailable', lastError);
}

/** Chama o callback sem nunca deixar um erro dele alterar o resultado. */
function notify(cb: ((e: AttemptEvent) => void) | undefined, event: AttemptEvent): void {
  if (!cb) return;
  try {
    cb(event);
  } catch {
    // ignorado de propósito (Req. 10.3)
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Lê o uso de tokens (estilo OpenAI; tolera `usageMetadata` do Gemini). */
function extractUsage(body: any): AttemptEvent['usage'] {
  const u = body?.usage;
  if (u && typeof u === 'object') {
    return { prompt: num(u.prompt_tokens), completion: num(u.completion_tokens), total: num(u.total_tokens) };
  }
  const g = body?.usageMetadata;
  if (g && typeof g === 'object') {
    return {
      prompt: num(g.promptTokenCount),
      completion: num(g.candidatesTokenCount),
      total: num(g.totalTokenCount),
    };
  }
  return null;
}

function readField(body: any, field: string): unknown {
  try {
    const content = body?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    if (parsed === null || typeof parsed !== 'object' || !(field in parsed)) {
      throw new Error(`campo ${field} ausente`);
    }
    return (parsed as Record<string, unknown>)[field];
  } catch (e) {
    throw new LlmError('invalid_llm_output', `Resposta do LLM inválida: ${(e as Error).message}`);
  }
}
