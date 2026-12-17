// Lógica pura (sem I/O de banco) compatível com Deno e Vitest.
import { loadLlmConfig, type LlmConfig } from './llm-client.ts';

/** Linha da tabela llm_settings (campos nulos = usar o segredo da Edge Function). */
export interface LlmSettingsRow {
  api_key: string | null;
  api_url: string | null;
  model: string | null;
  fallback_models: string[] | null;
  updated_at?: string | null;
  model_daily_limits?: Record<string, number> | null;
  alert_email?: string | null;
}

type Env = { get(key: string): string | undefined };

const nonEmpty = (v: string | null | undefined) => (v && v.trim() !== '' ? v.trim() : undefined);

/**
 * Configuração efetiva do LLM: cada campo preenchido no banco substitui o segredo
 * correspondente (LLM_API_KEY, LLM_API_URL, LLM_MODEL, LLM_FALLBACK_MODELS).
 */
export function resolveLlmConfig(row: LlmSettingsRow | null, env: Env): LlmConfig {
  const fromDb: Record<string, string | undefined> = {
    LLM_API_KEY: nonEmpty(row?.api_key),
    LLM_API_URL: nonEmpty(row?.api_url),
    LLM_MODEL: nonEmpty(row?.model),
    LLM_FALLBACK_MODELS:
      row?.fallback_models && row.fallback_models.length > 0 ? row.fallback_models.join(',') : undefined,
  };
  return loadLlmConfig({ get: (k) => fromDb[k] ?? env.get(k) });
}

/** Mostra só os 4 últimos caracteres da chave. */
export function maskKey(key: string | undefined | null): string | null {
  if (!key) return null;
  return key.length <= 4 ? '****' : `****${key.slice(-4)}`;
}

export type LlmTestReason = 'invalid_key' | 'quota_exceeded' | 'model_not_found' | 'unavailable' | 'network';

export type LlmTestResult = { ok: true } | { ok: false; reason: LlmTestReason; status?: number; message: string };

const TEST_MESSAGES: Record<LlmTestReason, string> = {
  invalid_key: 'Chave inválida ou sem permissão para este modelo.',
  quota_exceeded: 'Cota da chave esgotada (limite de tokens ou de requisições).',
  model_not_found: 'Modelo não encontrado ou indisponível para esta chave.',
  unavailable: 'O serviço do LLM está instável agora. Tente de novo em instantes.',
  network: 'Não foi possível conectar ao endpoint do LLM.',
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Faz uma chamada mínima ao LLM para validar chave, modelo e cota. */
export async function testLlmConnection(
  config: { apiKey: string; apiUrl: string; model: string },
  fetchImpl: FetchLike = fetch,
  timeoutMs = 30000,
): Promise<LlmTestResult> {
  let res: Response;
  try {
    res = await fetchImpl(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content: 'Responda apenas: ok' }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, reason: 'network', message: TEST_MESSAGES.network };
  }
  if (res.ok) return { ok: true };

  const body = await res.text().catch(() => '');
  let reason: LlmTestReason;
  if (res.status === 429 || /quota|exhausted|rate limit/i.test(body)) reason = 'quota_exceeded';
  else if (res.status === 401 || res.status === 403 || /api key|api_key|permission/i.test(body)) reason = 'invalid_key';
  else if (res.status === 404) reason = 'model_not_found';
  else if (res.status >= 500) reason = 'unavailable';
  else reason = 'invalid_key';
  return { ok: false, reason, status: res.status, message: TEST_MESSAGES[reason] };
}

export type ModelTierId = 'fast' | 'balanced' | 'advanced';

export const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_ADVANCED_MODEL = 'gemini-3.5-flash';

/**
 * Escolhe o modelo pelo nível pedido na tela "Configurar IA".
 * - balanced: o modelo configurado (banco ou segredo), sem mudanças.
 * - fast / advanced: LLM_MODEL_FAST / LLM_MODEL_ADVANCED (ou os padrões acima).
 * O modelo configurado e os reservas continuam como reserva, então a geração não falha
 * só porque o modelo do nível está indisponível.
 */
export function applyModelTier(config: LlmConfig, tier: ModelTierId, env: Env): LlmConfig {
  if (tier === 'balanced') return config;
  const wanted =
    tier === 'fast'
      ? nonEmpty(env.get('LLM_MODEL_FAST')) ?? DEFAULT_FAST_MODEL
      : nonEmpty(env.get('LLM_MODEL_ADVANCED')) ?? DEFAULT_ADVANCED_MODEL;
  if (wanted === config.model) return config;
  const fallbacks = [config.model, ...(config.fallbackModels ?? [])].filter((m, i, a) => m !== wanted && a.indexOf(m) === i);
  return { ...config, model: wanted, fallbackModels: fallbacks };
}

/** Tempo máximo de espera por nível: modelos maiores pensam mais antes de responder. */
export const tierTimeoutMs = (tier: ModelTierId) => (tier === 'advanced' ? 90_000 : 60_000);
