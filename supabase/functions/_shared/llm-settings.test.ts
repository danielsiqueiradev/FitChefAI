import { describe, expect, it } from 'vitest';
import { maskKey, resolveLlmConfig, testLlmConnection } from './llm-settings.ts';

const env = (vars: Record<string, string>) => ({ get: (k: string) => vars[k] });
const secrets = env({ LLM_API_KEY: 'secret-key-0000', LLM_API_URL: 'https://env.test', LLM_MODEL: 'env-model', LLM_FALLBACK_MODELS: 'env-fb' });

describe('resolveLlmConfig', () => {
  it('sem linha no banco usa os segredos', () => {
    expect(resolveLlmConfig(null, secrets)).toMatchObject({ apiKey: 'secret-key-0000', model: 'env-model', fallbackModels: ['env-fb'] });
  });

  it('campos do banco substituem os segredos, e campos nulos ou vazios não', () => {
    const cfg = resolveLlmConfig({ api_key: 'db-key-1234', api_url: null, model: ' ', fallback_models: ['db-fb'] }, secrets);
    expect(cfg).toMatchObject({ apiKey: 'db-key-1234', apiUrl: 'https://env.test', model: 'env-model', fallbackModels: ['db-fb'] });
  });

  it('falha quando não há chave em lugar nenhum', () => {
    expect(() => resolveLlmConfig(null, env({}))).toThrow();
  });
});

describe('maskKey', () => {
  it('mostra só os 4 últimos caracteres', () => {
    expect(maskKey('AIzaSyABCDEF1234')).toBe('****1234');
    expect(maskKey('abc')).toBe('****');
    expect(maskKey(null)).toBeNull();
  });
});

describe('testLlmConnection', () => {
  const cfg = { apiKey: 'k', apiUrl: 'https://llm.test', model: 'm' };
  const reply = (status: number, body = '') => async () => new Response(body, { status });

  it('classifica as respostas do LLM', async () => {
    expect(await testLlmConnection(cfg, reply(200, '{}'))).toEqual({ ok: true });
    expect(await testLlmConnection(cfg, reply(429))).toMatchObject({ ok: false, reason: 'quota_exceeded' });
    expect(await testLlmConnection(cfg, reply(400, 'RESOURCE_EXHAUSTED: quota'))).toMatchObject({ reason: 'quota_exceeded' });
    expect(await testLlmConnection(cfg, reply(400, 'API key not valid'))).toMatchObject({ reason: 'invalid_key' });
    expect(await testLlmConnection(cfg, reply(403))).toMatchObject({ reason: 'invalid_key' });
    expect(await testLlmConnection(cfg, reply(404))).toMatchObject({ reason: 'model_not_found' });
    expect(await testLlmConnection(cfg, reply(503))).toMatchObject({ reason: 'unavailable' });
    expect(
      await testLlmConnection(cfg, async () => {
        throw new Error('offline');
      }),
    ).toMatchObject({ reason: 'network' });
  });
});
