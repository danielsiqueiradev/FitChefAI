import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  avatarInitial,
  firstName,
  formatInt,
  formatLongDate,
  greeting,
  progressPercent,
  relativeDay,
  remaining,
  sumMacros,
} from './home';

describe('greeting', () => {
  it('muda conforme a hora', () => {
    expect(greeting(new Date(2026, 11, 16, 7))).toBe('Bom dia');
    expect(greeting(new Date(2026, 11, 16, 12))).toBe('Boa tarde');
    expect(greeting(new Date(2026, 11, 16, 19))).toBe('Boa noite');
    expect(greeting(new Date(2026, 11, 16, 2))).toBe('Boa noite');
  });
});

describe('formatLongDate e formatInt', () => {
  it('formata em português', () => {
    expect(formatLongDate(new Date(2026, 11, 16))).toBe('Quarta, 16 de dezembro');
    expect(formatInt(1330)).toBe('1.330');
    expect(formatInt(2200)).toBe('2.200');
    expect(formatInt(48)).toBe('48');
    expect(formatInt(1234567)).toBe('1.234.567');
    expect(formatInt(NaN)).toBe('0');
  });
});

describe('sumMacros', () => {
  it('soma receitas e ignora valores ausentes', () => {
    expect(sumMacros([{ kcal: 500, protein_g: 40, carbs_g: 50, fat_g: 10 }, { kcal: 370, protein_g: 8 }, null])).toEqual({
      kcal: 870,
      protein_g: 48,
      carbs_g: 50,
      fat_g: 10,
    });
    expect(sumMacros([])).toEqual({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });
});

describe('progressPercent e remaining', () => {
  it('fica sempre entre 0 e 100, e o que falta nunca é negativo', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), fc.double({ min: -1e6, max: 1e6, noNaN: true }), (c, t) => {
        const p = progressPercent(c, t);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(100);
        expect(remaining(c, t)).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 200 },
    );
  });
  it('casos conhecidos', () => {
    expect(progressPercent(870, 2200)).toBe(40);
    expect(progressPercent(48, 160)).toBe(30);
    expect(progressPercent(3000, 2200)).toBe(100);
    expect(progressPercent(10, 0)).toBe(0);
    expect(remaining(870, 2200)).toBe(1330);
    expect(remaining(3000, 2200)).toBe(0);
  });
});

describe('relativeDay', () => {
  const now = new Date(2026, 11, 16, 10);
  it('compara dias de calendário', () => {
    expect(relativeDay(new Date(2026, 11, 16, 1).toISOString(), now)).toBe('hoje');
    expect(relativeDay(new Date(2026, 11, 15, 23).toISOString(), now)).toBe('ontem');
    expect(relativeDay(new Date(2026, 11, 12).toISOString(), now)).toBe('há 4 dias');
    expect(relativeDay('inválido', now)).toBe('');
  });
});

describe('firstName e avatarInitial', () => {
  it('usa o nome dos metadados ou cai para o e-mail', () => {
    expect(firstName({ full_name: 'daniel siqueira' })).toBe('Daniel');
    expect(firstName({})).toBeNull();
    expect(avatarInitial('Daniel', 'x@y.com')).toBe('D');
    expect(avatarInitial(null, 'siqdaniel@gmail.com')).toBe('S');
    expect(avatarInitial(null, null)).toBe('?');
  });
});
