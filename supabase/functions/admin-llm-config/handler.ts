// Handler da Edge Function admin-llm-config com dependências injetáveis.
// Só o usuário listado em app_admins pode ler o status ou alterar a configuração do LLM.
// A chave nunca é devolvida: a resposta traz apenas os 4 últimos caracteres.
import type { LlmConfig } from '../_shared/llm-client.ts';
import { maskKey, resolveLlmConfig, type LlmSettingsRow, type LlmTestResult } from '../_shared/llm-settings.ts';

export interface AdminDeps {
  authenticate(req: Request): Promise<{ id: string } | null>;
  isAdmin(userId: string): Promise<boolean>;
  loadSettings(): Promise<LlmSettingsRow | null>;
  saveSettings(row: LlmSettingsRow, userId: string): Promise<void>;
  clearSettings(): Promise<void>;
  env: { get(key: string): string | undefined };
  testLlm(config: LlmConfig): Promise<LlmTestResult>;
}

export interface LlmStatus {
  source: 'database' | 'secrets';
  key_hint: string | null;
  api_url: string | null;
  model: string | null;
  fallback_models: string[];
  updated_at: string | null;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

const err = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  json(status, { error: { code, message, ...extra } });

const MODEL_RE = /^[A-Za-z0-9._\-/]{1,100}$/;

interface SettingsInput {
  api_key?: string;
  api_url?: string;
  model?: string;
  fallback_models?: string[];
}

/** Valida os campos enviados pelo app. Campos ausentes mantêm o valor atual. */
export function validateSettingsInput(body: Record<string, unknown>): { ok: true; value: SettingsInput } | { ok: false; error: string } {
  const out: SettingsInput = {};
  if (body.api_key !== undefined && body.api_key !== '') {
    if (typeof body.api_key !== 'string' || /\s/.test(body.api_key.trim()) || body.api_key.trim().length < 20 || body.api_key.length > 500) {
      return { ok: false, error: 'Chave inválida: cole a chave inteira, sem espaços.' };
    }
    out.api_key = body.api_key.trim();
  }
  if (body.api_url !== undefined && body.api_url !== '') {
    if (typeof body.api_url !== 'string' || !/^https:\/\/[^\s]+$/.test(body.api_url.trim())) {
      return { ok: false, error: 'Endpoint inválido: use uma URL https.' };
    }
    out.api_url = body.api_url.trim();
  }
  if (body.model !== undefined && body.model !== '') {
    if (typeof body.model !== 'string' || !MODEL_RE.test(body.model.trim())) {
      return { ok: false, error: 'Nome de modelo inválido.' };
    }
    out.model = body.model.trim();
  }
  if (body.fallback_models !== undefined) {
    const list = body.fallback_models;
    if (!Array.isArray(list) || list.length > 5 || !list.every((m) => typeof m === 'string' && MODEL_RE.test(m.trim()))) {
      return { ok: false, error: 'Modelos reserva inválidos (até 5 nomes).' };
    }
    out.fallback_models = list.map((m) => (m as string).trim());
  }
  return { ok: true, value: out };
}

function mergeRow(current: LlmSettingsRow | null, input: SettingsInput): LlmSettingsRow {
  return {
    api_key: input.api_key ?? current?.api_key ?? null,
    api_url: input.api_url ?? current?.api_url ?? null,
    model: input.model ?? current?.model ?? null,
    fallback_models: input.fallback_models ?? current?.fallback_models ?? [],
  };
}

function status(row: LlmSettingsRow | null, env: AdminDeps['env']): LlmStatus {
  const hasDb = !!row && !!(row.api_key || row.api_url || row.model || row.fallback_models?.length);
  let config: LlmConfig | null = null;
  try {
    config = resolveLlmConfig(row, env);
  } catch {
    config = null;
  }
  return {
    source: hasDb ? 'database' : 'secrets',
    key_hint: maskKey(config?.apiKey ?? row?.api_key ?? env.get('LLM_API_KEY')),
    api_url: config?.apiUrl ?? null,
    model: config?.model ?? null,
    fallback_models: config?.fallbackModels ?? [],
    updated_at: hasDb ? row?.updated_at ?? null : null,
  };
}

export function createAdminHandler(deps: AdminDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    if (req.method !== 'POST') return err(405, 'invalid_request', 'Use POST');

    let user: { id: string } | null = null;
    try {
      user = await deps.authenticate(req);
    } catch {
      user = null;
    }
    if (!user) return err(401, 'unauthorized', 'Usuário não autenticado');

    let admin = false;
    try {
      admin = await deps.isAdmin(user.id);
    } catch {
      admin = false;
    }
    if (!admin) return err(403, 'forbidden', 'Apenas o administrador pode configurar a IA');

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch {
      return err(400, 'invalid_request', 'Corpo da requisição deve ser um objeto JSON');
    }

    try {
      const current = await deps.loadSettings();

      switch (body.action) {
        case 'get':
          return json(200, { status: status(current, deps.env) });

        case 'test':
        case 'save': {
          const input = validateSettingsInput(body);
          if (!input.ok) return err(400, 'invalid_request', input.error);
          const next = mergeRow(current, input.value);
          let config: LlmConfig;
          try {
            config = resolveLlmConfig(next, deps.env);
          } catch {
            return err(400, 'invalid_request', 'Informe chave, endpoint e modelo.');
          }
          const test = await deps.testLlm(config);
          if (!test.ok) {
            return err(422, 'llm_test_failed', test.message, { reason: test.reason, llm_status: test.status ?? null });
          }
          if (body.action === 'test') return json(200, { test: { ok: true }, status: status(current, deps.env) });
          await deps.saveSettings(next, user.id);
          return json(200, { test: { ok: true }, status: status({ ...next, updated_at: new Date().toISOString() }, deps.env) });
        }

        case 'reset':
          await deps.clearSettings();
          return json(200, { status: status(null, deps.env) });

        default:
          return err(400, 'invalid_request', 'action deve ser get, test, save ou reset');
      }
    } catch (e) {
      return err(500, 'internal_error', `Falha ao acessar a configuração: ${(e as Error).message}`);
    }
  };
}
