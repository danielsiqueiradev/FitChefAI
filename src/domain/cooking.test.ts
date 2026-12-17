import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeConsumption } from '../../supabase/functions/_shared/consumption';
import { extractTimerSeconds, formatTimer, scaleFactor, scaleQuantity, servingOptions, validateRating } from './cooking';

describe('rendimento dinâmico', () => {
  it('opções incluem o rendimento original', () => {
    expect(servingOptions(null)).toEqual([1, 2, 4]);
    expect(servingOptions(2)).toEqual([1, 2, 4]);
    expect(servingOptions(5)).toEqual([1, 2, 4, 5]);
  });

  it('escala a partir do rendimento original', () => {
    expect(scaleFactor(2, 4)).toBe(2);
    expect(scaleFactor(2, 1)).toBe(0.5);
    expect(scaleFactor(null, 2)).toBe(2);
    expect(scaleQuantity(0.15, 2)).toBe(0.3);
    expect(scaleQuantity(0.25, 0.5)).toBe(0.13);
  });

  it('o modelo da baixa de estoque desconta a quantidade escalada', () => {
    const pantry = [{ id: 'a', name: 'Frango', quantity: 1, unit: 'kg', archived_at: null }];
    const ing = [{ pantry_item_id: 'a', in_stock: true, quantity: 0.2, unit: 'kg' }];
    const r = computeConsumption(pantry, ing, '2026-01-01T00:00:00Z', scaleFactor(2, 4));
    expect(r).toMatchObject({ ok: true, pantry: [{ quantity: 0.6 }] });
    expect(computeConsumption(pantry, ing, '2026-01-01T00:00:00Z', 6).ok).toBe(false);
  });

  it('para qualquer fator, escalar nunca desconta mais do que o estoque permite', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.integer({ min: 1, max: 8 }), fc.integer({ min: 1, max: 500 }), (base, chosen, cents) => {
        const stock = 2;
        const pantry = [{ id: 'a', name: 'X', quantity: stock, unit: 'kg', archived_at: null }];
        const q = cents / 100;
        const r = computeConsumption(pantry, [{ pantry_item_id: 'a', in_stock: true, quantity: q, unit: 'kg' }], 'now', scaleFactor(base, chosen));
        const need = scaleQuantity(q, scaleFactor(base, chosen));
        expect(r.ok).toBe(need <= stock);
        if (r.ok) expect(r.pantry[0].quantity).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 300 },
    );
  });
});

describe('timers do Modo Cozinha', () => {
  it('acha o tempo do passo', () => {
    expect(extractTimerSeconds('Grelhe por 6 min de cada lado e fatie.')).toBe(360);
    expect(extractTimerSeconds('Cozinhe tampado por 18 minutos.')).toBe(1080);
    expect(extractTimerSeconds('Asse por 1 hora e 10 minutos.')).toBe(4200);
    expect(extractTimerSeconds('Leve ao micro-ondas por 90 segundos.')).toBe(90);
    expect(extractTimerSeconds('Doure por 3 a 4 minutos.')).toBe(240);
    expect(extractTimerSeconds('Cozinhe por 2,5 min.')).toBe(150);
    expect(extractTimerSeconds('Tempere o frango com sal.')).toBeNull();
    expect(extractTimerSeconds('Use 200 g de arroz.')).toBeNull();
  });

  it('formata o cronômetro', () => {
    expect(formatTimer(360)).toBe('06:00');
    expect(formatTimer(4200)).toBe('1:10:00');
    expect(formatTimer(-5)).toBe('00:00');
  });
});

describe('avaliação', () => {
  it('aceita 1 a 5 estrelas e comentário curto', () => {
    expect(validateRating(5, ' coloquei mais 5 min na airfryer ')).toEqual({ ok: true, stars: 5, review: 'coloquei mais 5 min na airfryer' });
    expect(validateRating(3, '')).toEqual({ ok: true, stars: 3, review: null });
    expect(validateRating(0, null).ok).toBe(false);
    expect(validateRating(4.5, null).ok).toBe(false);
    expect(validateRating(4, 'x'.repeat(281)).ok).toBe(false);
  });
});
