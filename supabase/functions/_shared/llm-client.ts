// Cliente REST do LLM (API compatÃ­vel com chat completions + Structured Outputs).
// Chave, endpoint e modelo vÃªm de variÃ¡veis de ambiente; nada fica em cÃ³digo.
import { RECIPES_RESPONSE_JSON_SCHEMA } from './recipe-schema.ts';

export interface LlmConfig {
  apiKey: string;
  apiUrl: string;
  model: string;
}

export type LlmErrorCode = 'llm_unavailable' | 'invalid_llm_output';

export class LlmError extends Error {
  constructor(public code: LlmErrorCode, message: string) {
    super(message);
    this.name = 'LlmError';
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** LÃª LLM_API_KEY, LLM_API_URL e LLM_MODEL de Deno.env. */
export function loadLlmConfig(
  env: { get(key: string): string | undefined } = (globalThis as any).Deno.env,
): LlmConfig {
  const apiKey = env.get('LLM_API_KEY');
  const apiUrl = env.get('LLM_API_URL');
  const model = env.get('LLM_MODEL');
  if (!apiKey || !apiUrl || !model) {
    throw new LlmError('llm_unavailable', 'LLM_API_KEY, LLM_API_URL e LLM_MODEL devem estar definidas');
  }
  return { apiKey, apiUrl, model };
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
 * Falha de rede, timeout ou status nÃ£o 2xx: `llm_unavailable`.
 * Corpo que nÃ£o Ã© JSON ou sem `recipes`: `invalid_llm_output`.
 */
export async function callLlm(
  prompt: { system: string; user: string },
  config: LlmConfig,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 60000,
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(buildLlmRequestBody(config.model, prompt)),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new LlmError('llm_unavailable', `Falha ao chamar o LLM: ${(e as Error).message}`);
  }
  if (!res.ok) throw new LlmError('llm_unavailable', `LLM respondeu com status ${res.status}`);

  try {
    const body = await res.json();
    const content = body?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    if (parsed === null || typeof parsed !== 'object' || !('recipes' in parsed)) {
      throw new Error('campo recipes ausente');
    }
    return (parsed as { recipes: unknown }).recipes;
  } catch (e) {
    throw new LlmError('invalid_llm_output', `Resposta do LLM invÃ¡lida: ${(e as Error).message}`);
  }
}
