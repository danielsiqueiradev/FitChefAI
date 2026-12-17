import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  filterByMode,
  maxPrepForMode,
  modeRules,
  parseGenerationMode,
  recipesPerMode,
  servingsForMode,
  withinMacroTarget,
} from './generation-modes.ts';

const recipe = (prep: number, macros: [number, number, number, number], ings: [string | null, boolean?][]) => ({
  prep_time_minutes: prep,
  macros: { kcal: macros[0], protein_g: macros[1], carbs_g: macros[2], fat_g: macros[3] },
  ingredients: ings.map(([id, staple]) => ({ pantry_item_id: id, in_stock: id !== null, is_staple: !!staple })),
});

describe('parseGenerationMode', () => {
  it('ausente é normal; modos sem parâmetro passam', () => {
    expect(parseGenerationMode({})).toEqual({ ok: true, value: { id: 'normal' } });
    expect(parseGenerationMode({ mode: 'quick' })).toEqual({ ok: true, value: { id: 'quick' } });
    expect(parseGenerationMode({ mode: 'xyz' }).ok).toBe(false);
  });

  it('marmita exige de 2 a 7 dias', () => {
    expect(parseGenerationMode({ mode: 'mealprep', mealprep_days: 5 })).toEqual({ ok: true, value: { id: 'mealprep', days: 5 } });
    expect(parseGenerationMode({ mode: 'mealprep', mealprep_days: 1 }).ok).toBe(false);
    expect(parseGenerationMode({ mode: 'mealprep', mealprep_days: 4.5 }).ok).toBe(false);
  });

  it('fecha macro exige pelo menos um alvo válido', () => {
    expect(parseGenerationMode({ mode: 'macro', macro_target: { protein_g: 40, carbs_g: 15 } })).toEqual({
      ok: true,
      value: { id: 'macro', target: { protein_g: 40, carbs_g: 15, fat_g: null, kcal: null } },
    });
    expect(parseGenerationMode({ mode: 'macro', macro_target: {} }).ok).toBe(false);
    expect(parseGenerationMode({ mode: 'macro', macro_target: { protein_g: -3 } }).ok).toBe(false);
    expect(parseGenerationMode({ mode: 'macro' }).ok).toBe(false);
  });
});

describe('servings, tempo e quantidade por modo', () => {
  it('ajusta conforme o modo', () => {
    expect(servingsForMode({ id: 'mealprep', days: 5 }, 2)).toBe(5);
    expect(servingsForMode({ id: 'macro', target: { protein_g: 40, carbs_g: null, fat_g: null, kcal: null } }, 2)).toBe(1);
    expect(servingsForMode({ id: 'quick' }, 3)).toBe(3);
    expect(maxPrepForMode({ id: 'quick' }, 30)).toBe(15);
    expect(maxPrepForMode({ id: 'mealprep', days: 4 }, 20)).toBe(60);
    expect(recipesPerMode({ id: 'mealprep', days: 4 }, 3)).toBe(2);
    expect(recipesPerMode({ id: 'normal' }, 3)).toBe(3);
  });
});

describe('filterByMode', () => {
  it('15 minutos: tempo e no máximo 4 ingredientes principais (básicos não contam)', () => {
    const ok = recipe(12, [300, 20, 30, 10], [['a'], ['b'], ['c'], ['d'], [null, true], [null, true]]);
    const slow = recipe(20, [300, 20, 30, 10], [['a']]);
    const many = recipe(10, [300, 20, 30, 10], [['a'], ['b'], ['c'], ['d'], ['e']]);
    expect(filterByMode([ok, slow, many], { id: 'quick' }, new Set())).toEqual([ok]);
  });

  it('vence logo: precisa usar um item que vence', () => {
    const uses = recipe(20, [300, 20, 30, 10], [['a'], ['vence']]);
    const not = recipe(20, [300, 20, 30, 10], [['a']]);
    expect(filterByMode([uses, not], { id: 'expiring' }, new Set(['vence']))).toEqual([uses]);
  });

  it('marmita: até 60 minutos', () => {
    const ok = recipe(55, [500, 40, 50, 15], [['a']]);
    const slow = recipe(75, [500, 40, 50, 15], [['a']]);
    expect(filterByMode([ok, slow], { id: 'mealprep', days: 5 }, new Set())).toEqual([ok]);
  });

  it('fecha macro: dentro de ±5 g ou ±15%', () => {
    const t = { protein_g: 40, carbs_g: 15, fat_g: null, kcal: null };
    expect(withinMacroTarget({ kcal: 300, protein_g: 44, carbs_g: 12, fat_g: 30 }, t)).toBe(true);
    expect(withinMacroTarget({ kcal: 300, protein_g: 30, carbs_g: 15, fat_g: 5 }, t)).toBe(false);
    expect(withinMacroTarget({ kcal: 300, protein_g: 40, carbs_g: 25, fat_g: 5 }, t)).toBe(false);
  });

  it('fecha macro: acertar o alvo em cheio sempre passa', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), fc.integer({ min: 1, max: 500 }), (p, c) => {
        expect(withinMacroTarget({ kcal: 0, protein_g: p, carbs_g: c, fat_g: 0 }, { protein_g: p, carbs_g: c, fat_g: null, kcal: null })).toBe(true);
      }),
    );
  });
});

describe('modeRules', () => {
  it('cada modo traz suas regras', () => {
    expect(modeRules({ id: 'mealprep', days: 5 }, []).join(' ')).toContain('5 marmitas');
    expect(modeRules({ id: 'macro', target: { protein_g: 40, carbs_g: 15, fat_g: null, kcal: null } }, []).join(' ')).toContain('40 g de proteína, 15 g de carboidrato');
    expect(modeRules({ id: 'quick' }, []).join(' ')).toContain('15 MINUTOS');
    expect(modeRules({ id: 'expiring' }, ['Iogurte', 'Banana']).join(' ')).toContain('Iogurte, Banana');
    expect(modeRules({ id: 'normal' }, [])).toEqual([]);
  });
});
