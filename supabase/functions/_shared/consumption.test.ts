import { describe, expect, it } from 'vitest';
import { computeConsumption } from './consumption';

const item = (id: string, quantity: number, unit = 'g') => ({
  id,
  name: id,
  quantity,
  unit,
  archived_at: null as string | null,
});
const ing = (id: string | null, quantity: number, in_stock = true, unit = 'g') => ({
  pantry_item_id: id,
  in_stock,
  quantity,
  unit,
});
const NOW = '2025-01-01T00:00:00.000Z';

describe('computeConsumption', () => {
  it('subtrai a quantidade e não altera itens não usados', () => {
    const r = computeConsumption([item('a', 500), item('b', 100)], [ing('a', 200)], NOW);
    expect(r).toEqual({ ok: true, pantry: [{ ...item('a', 300) }, item('b', 100)] });
  });

  it('zera e arquiva quando o resultado é zero', () => {
    const r = computeConsumption([item('a', 200)], [ing('a', 200)], NOW);
    expect(r).toEqual({ ok: true, pantry: [{ ...item('a', 0), archived_at: NOW }] });
  });

  it('ignora ingredientes in_stock false e sem pantry_item_id', () => {
    const pantry = [item('a', 10)];
    const r = computeConsumption(pantry, [ing('a', 999, false), ing(null, 5)], NOW);
    expect(r).toEqual({ ok: true, pantry: [item('a', 10)] });
  });

  it('retorna insufficient_stock sem mutar a entrada', () => {
    const pantry = [item('a', 100), item('b', 50)];
    const snapshot = JSON.parse(JSON.stringify(pantry));
    const r = computeConsumption(pantry, [ing('a', 50), ing('b', 51)], NOW);
    expect(r).toEqual({ ok: false, error: 'insufficient_stock' });
    expect(pantry).toEqual(snapshot);
  });

  it('soma ingredientes repetidos do mesmo item', () => {
    const r = computeConsumption([item('a', 100)], [ing('a', 60), ing('a', 60)], NOW);
    expect(r).toEqual({ ok: false, error: 'insufficient_stock' });
  });

  it('rejeita item arquivado ou de unidade diferente', () => {
    expect(
      computeConsumption([{ ...item('a', 0), archived_at: NOW }], [ing('a', 1)], NOW).ok,
    ).toBe(false);
    expect(computeConsumption([item('a', 10, 'kg')], [ing('a', 1)], NOW).ok).toBe(false);
  });
});
