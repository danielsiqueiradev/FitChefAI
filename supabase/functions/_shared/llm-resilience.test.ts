import { describe, expect, it } from 'vitest';
import { callLlm } from './llm-client.ts';
import { sanitizeLlmRecipes } from './llm-sanitize.ts';
import { parseRecipes } from './recipe-schema.ts';

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: '{"recipes":[]}' } }] }), { status: 200 });
const status = (s: number) => new Response('x', { status: s });

describe('callLlm: novas tentativas e modelo reserva', () => {
  const base = { apiKey: 'k', apiUrl: 'https://llm.test', model: 'principal', retryDelaysMs: [0, 0] };

  it('repete após 503 e devolve a resposta quando o LLM volta', async () => {
    let calls = 0;
    const out = await callLlm({ system: 's', user: 'u' }, base, async () => (++calls < 3 ? status(503) : ok()));
    expect(out).toEqual([]);
    expect(calls).toBe(3);
  });

  it('passa para o modelo reserva quando o principal continua indisponível', async () => {
    const models: string[] = [];
    const fetchFn = async (_: string, init?: RequestInit) => {
      const m = JSON.parse(String(init?.body)).model;
      models.push(m);
      return m === 'reserva' ? ok() : status(503);
    };
    await callLlm({ system: 's', user: 'u' }, { ...base, fallbackModels: ['reserva'] }, fetchFn);
    expect(models).toEqual(['principal', 'principal', 'principal', 'reserva']);
  });

  it('não repete erro não temporário no mesmo modelo', async () => {
    let calls = 0;
    await expect(
      callLlm({ system: 's', user: 'u' }, base, async () => {
        calls++;
        return status(404);
      }),
    ).rejects.toMatchObject({ code: 'llm_unavailable' });
    expect(calls).toBe(1);
  });
});

describe('sanitizeLlmRecipes', () => {
  const recipe = (ingredients: unknown[]) => ({
    title: 't', prep_time_minutes: 10, difficulty: 'easy', priority_reason: 'r',
    ingredients, instructions: ['x'], macros: { kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 },
  });

  it('in_stock true sem pantry_item_id vira ausente e passa no schema', () => {
    const raw = [recipe([
      { name: 'Frango', pantry_item_id: 'a', in_stock: true, quantity: 1, unit: 'kg', is_staple: false },
      { name: 'sal', pantry_item_id: null, in_stock: true, quantity: 1, unit: 'colher', is_staple: true },
    ])];
    expect(parseRecipes(raw).ok).toBe(false);
    const fixed = sanitizeLlmRecipes(raw) as any[];
    expect(fixed[0].ingredients[1]).toMatchObject({ in_stock: false, pantry_item_id: null });
    expect(fixed[0].ingredients[0]).toMatchObject({ in_stock: true, pantry_item_id: 'a', is_staple: false });
    expect(fixed[0].ingredients[1].is_staple).toBe(true);
    expect(parseRecipes(fixed).ok).toBe(true);
  });

  it('não altera a entrada nem valores que não são listas', () => {
    const raw = [recipe([{ name: 'sal', pantry_item_id: null, in_stock: true, quantity: 1, unit: 'colher' }])];
    sanitizeLlmRecipes(raw);
    expect((raw[0].ingredients[0] as any).in_stock).toBe(true);
    expect(sanitizeLlmRecipes('x')).toBe('x');
  });
});
