import { describe, expect, it } from 'vitest';
import type { LlmSettingsRow } from '../_shared/llm-settings.ts';
import { createAdminHandler, type AdminDeps } from './handler.ts';

const ADMIN = 'admin-id';
const OTHER = 'other-id';
const NEW_KEY = 'AIzaSyNEWKEY000000000000000009999';

function setup(opts: { user?: string | null; testOk?: boolean; row?: LlmSettingsRow | null } = {}) {
  const state = { row: opts.row ?? null, saved: 0, tested: [] as string[] };
  const deps: AdminDeps = {
    authenticate: async () => (opts.user === null ? null : { id: opts.user ?? ADMIN }),
    isAdmin: async (id) => id === ADMIN,
    loadSettings: async () => state.row,
    saveSettings: async (row) => {
      state.row = row;
      state.saved++;
    },
    clearSettings: async () => {
      state.row = null;
    },
    env: { get: (k) => ({ LLM_API_KEY: 'secret-key-AAAA', LLM_API_URL: 'https://env.test', LLM_MODEL: 'env-model' } as Record<string, string>)[k] },
    loadUsageEvents: async () => [],
    loadRecentUsageEvents: async () => [],
    saveModelLimits: async () => {},
    saveAlertEmail: async () => {},
    testLlm: async (cfg) => {
      state.tested.push(cfg.apiKey);
      return opts.testOk === false
        ? { ok: false, reason: 'quota_exceeded', status: 429, message: 'Cota esgotada' }
        : { ok: true };
    },
  };
  const handler = createAdminHandler(deps);
  const call = async (body: unknown) => {
    const res = await handler(new Request('https://x', { method: 'POST', body: JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };
  return { state, call };
}

describe('admin-llm-config: permissões', () => {
  it('sem login responde 401', async () => {
    const { call } = setup({ user: null });
    expect((await call({ action: 'get' })).status).toBe(401);
  });

  it('usuário comum responde 403 em qualquer ação e nada é salvo', async () => {
    const { call, state } = setup({ user: OTHER });
    for (const action of ['get', 'test', 'save', 'reset']) {
      const r = await call({ action, api_key: NEW_KEY });
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('forbidden');
    }
    expect(state.saved).toBe(0);
    expect(state.tested).toHaveLength(0);
  });
});

describe('admin-llm-config: administrador', () => {
  it('get nunca devolve a chave inteira', async () => {
    const { call } = setup();
    const r = await call({ action: 'get' });
    expect(r.status).toBe(200);
    expect(r.body.status).toMatchObject({ source: 'secrets', key_hint: '****AAAA', model: 'env-model' });
    expect(JSON.stringify(r.body)).not.toContain('secret-key');
  });

  it('save testa a chave nova antes de gravar e devolve só a máscara', async () => {
    const { call, state } = setup();
    const r = await call({ action: 'save', api_key: NEW_KEY, model: 'gemini-x' });
    expect(r.status).toBe(200);
    expect(state.tested).toEqual([NEW_KEY]);
    expect(state.row).toMatchObject({ api_key: NEW_KEY, model: 'gemini-x' });
    expect(r.body.status).toMatchObject({ source: 'database', key_hint: '****9999', model: 'gemini-x' });
    expect(JSON.stringify(r.body)).not.toContain(NEW_KEY);
  });

  it('save com teste reprovado responde 422 e não grava', async () => {
    const { call, state } = setup({ testOk: false });
    const r = await call({ action: 'save', api_key: NEW_KEY });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'llm_test_failed', reason: 'quota_exceeded' });
    expect(state.saved).toBe(0);
  });

  it('save sem chave nova mantém a chave atual do banco', async () => {
    const row = { api_key: 'AIzaSyOLDKEY0000000000000000001111', api_url: null, model: 'm1', fallback_models: [] };
    const { call, state } = setup({ row });
    await call({ action: 'save', model: 'm2' });
    expect(state.row).toMatchObject({ api_key: row.api_key, model: 'm2' });
  });

  it('test não grava', async () => {
    const { call, state } = setup();
    expect((await call({ action: 'test', api_key: NEW_KEY })).status).toBe(200);
    expect(state.saved).toBe(0);
  });

  it('rejeita chave curta ou com espaços e modelo inválido', async () => {
    const { call } = setup();
    expect((await call({ action: 'save', api_key: 'curta' })).status).toBe(400);
    expect((await call({ action: 'save', api_key: 'AIza Sy com espaco 00000000000' })).status).toBe(400);
    expect((await call({ action: 'save', model: 'modelo; drop' })).status).toBe(400);
  });

  it('reset volta para os segredos', async () => {
    const { call, state } = setup({ row: { api_key: NEW_KEY, api_url: null, model: 'm', fallback_models: [] } });
    const r = await call({ action: 'reset' });
    expect(state.row).toBeNull();
    expect(r.body.status.source).toBe('secrets');
  });
});
