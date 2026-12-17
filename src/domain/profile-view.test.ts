import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GOALS } from './types';
import { validateProfileInput } from './validation';
import { macroCheck, macroSplit, suggestTargets } from './profile-view';

describe('suggestTargets', () => {
  it('usa os números do design (78 kg)', () => {
    expect(suggestTargets(78, 'maintenance')).toEqual({ kcal: 2500, protein_g: 140, carbs_g: 328, fat_g: 70 });
    expect(suggestTargets(78, 'cutting')).toEqual({ kcal: 2030, protein_g: 172, carbs_g: 196, fat_g: 62 });
  });

  it('rejeita peso fora de 30–300 kg', () => {
    expect(suggestTargets(29, 'cutting')).toBeNull();
    expect(suggestTargets(301, 'bulking')).toBeNull();
    expect(suggestTargets(NaN, 'bulking')).toBeNull();
  });

  it('para qualquer peso válido: metas não negativas, válidas e somando perto da meta de kcal', () => {
    fc.assert(
      fc.property(fc.double({ min: 30, max: 300, noNaN: true }), fc.constantFrom(...GOALS), (w, goal) => {
        const t = suggestTargets(w, goal)!;
        expect(t.kcal).toBeGreaterThan(0);
        expect(t.carbs_g).toBeGreaterThanOrEqual(0);
        const total = macroSplit(t.protein_g, t.carbs_g, t.fat_g).total;
        // Só os arredondamentos separam a soma da meta.
        expect(Math.abs(total - t.kcal)).toBeLessThanOrEqual(20);
        expect(macroCheck(t.kcal, total).tone).toBe('ok');
        const v = validateProfileInput({
          goal,
          weight_kg: w,
          daily_kcal_target: t.kcal,
          protein_target_g: t.protein_g,
          carbs_target_g: t.carbs_g,
          fat_target_g: t.fat_g,
        });
        expect(v.ok).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});

describe('macroSplit e macroCheck', () => {
  it('distribui as calorias e os percentuais somam 100', () => {
    const s = macroSplit(160, 240, 70);
    expect(s.kcal).toEqual({ protein: 640, carbs: 960, fat: 630 });
    expect(s.total).toBe(2230);
    expect(s.pct.protein + s.pct.carbs + s.pct.fat).toBeCloseTo(100, 6);
    expect(macroSplit(0, 0, 0).pct).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });

  it('aceita até 5% de diferença', () => {
    expect(macroCheck(2200, 2230)).toEqual({ tone: 'ok', diff: 30 });
    expect(macroCheck(2200, 2400).tone).toBe('off');
    expect(macroCheck(0, 2000).tone).toBe('empty');
  });
});

describe('validateProfileInput: peso', () => {
  const base = { goal: 'cutting', daily_kcal_target: 2000, protein_target_g: 150, carbs_target_g: 200, fat_target_g: 60 };
  it('peso é opcional e precisa estar entre 30 e 300 kg', () => {
    expect(validateProfileInput(base)).toMatchObject({ ok: true, value: { weight_kg: null } });
    expect(validateProfileInput({ ...base, weight_kg: 78.25 })).toMatchObject({ ok: true, value: { weight_kg: 78.3 } });
    expect(validateProfileInput({ ...base, weight_kg: 10 }).ok).toBe(false);
  });
});
