import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isNearExpiry } from './pantry';
import {
  displayName,
  expiryBadge,
  filterByName,
  formatExpiry,
  formatQuantity,
  formatQuantityInput,
  itemInitials,
  parseExpiryInput,
  parseQuantity,
} from './pantry-view';

describe('filterByName', () => {
  const items = [{ name: 'Peito de frango' }, { name: 'Feijão' }, { name: 'Aveia' }];
  it('ignora maiúsculas e acentos', () => {
    expect(filterByName(items, 'FEIJAO').map((i) => i.name)).toEqual(['Feijão']);
    expect(filterByName(items, ' frango ').map((i) => i.name)).toEqual(['Peito de frango']);
    expect(filterByName(items, '')).toHaveLength(3);
  });
  it('sempre devolve um subconjunto que contém a busca', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ name: fc.string() })), fc.string(), (list, q) => {
        const out = filterByName(list, q);
        expect(out.length).toBeLessThanOrEqual(list.length);
        for (const i of out) expect(list).toContain(i);
      }),
      { numRuns: 200 },
    );
  });
});

describe('itemInitials e formatQuantity', () => {
  it('formata como no design', () => {
    expect(itemInitials('Peito de frango')).toBe('PE');
    expect(itemInitials('  ovos')).toBe('OV');
    expect(itemInitials('')).toBe('?');
    expect(displayName('peito de frango')).toBe('Peito de frango');
    expect(displayName(' arroz')).toBe('Arroz');
    expect(formatQuantity(0.85)).toBe('0,85');
    expect(formatQuantity(1)).toBe('1');
    expect(formatQuantity(500)).toBe('500');
    expect(formatQuantity(1500.5)).toBe('1.500,5');
  });
});

describe('parseQuantity', () => {
  it('aceita vírgula e ponto', () => {
    expect(parseQuantity('0,85')).toBe(0.85);
    expect(parseQuantity('0.85')).toBe(0.85);
    expect(parseQuantity('1.500,5')).toBe(1500.5);
    expect(parseQuantity('12')).toBe(12);
    expect(parseQuantity('')).toBeNaN();
    expect(parseQuantity('abc')).toBeNaN();
  });
  it('lê de volta o valor que formatQuantityInput coloca no campo de edição', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (cents) => {
        const n = cents / 100;
        expect(parseQuantity(formatQuantityInput(n))).toBeCloseTo(n, 2);
      }),
      { numRuns: 300 },
    );
  });
});

describe('parseExpiryInput e formatExpiry', () => {
  it('converte dd/mm/aaaa e rejeita datas inexistentes', () => {
    expect(parseExpiryInput('')).toBeNull();
    expect(parseExpiryInput('31/12/2026')).toBe('2026-12-31');
    expect(parseExpiryInput('1/2/2027')).toBe('2027-02-01');
    expect(parseExpiryInput('2026-12-31')).toBe('2026-12-31');
    expect(parseExpiryInput('31/02/2026')).toBe('invalid');
    expect(parseExpiryInput('amanhã')).toBe('invalid');
    expect(formatExpiry('2026-12-31')).toBe('31/12/2026');
  });
});

describe('expiryBadge', () => {
  const today = new Date(2026, 11, 16, 15);
  it('etiqueta conforme os dias restantes', () => {
    expect(expiryBadge(null, today)).toBeNull();
    expect(expiryBadge('2026-12-15', today)).toEqual({ label: 'Vencido', tone: 'expired' });
    expect(expiryBadge('2026-12-16', today)).toEqual({ label: 'Vence hoje', tone: 'soon' });
    expect(expiryBadge('2026-12-17', today)).toEqual({ label: 'Vence amanhã', tone: 'soon' });
    expect(expiryBadge('2026-12-19', today)).toEqual({ label: 'Vence em 3 dias', tone: 'soon' });
    expect(expiryBadge('2026-12-25', today)).toEqual({ label: 'Validade 25/12/2026', tone: 'ok' });
  });
  it('destaca exatamente os mesmos itens que isNearExpiry', () => {
    fc.assert(
      fc.property(fc.integer({ min: -30, max: 30 }), (offset) => {
        const d = new Date(Date.UTC(2026, 11, 16 + offset));
        const iso = d.toISOString().slice(0, 10);
        const badge = expiryBadge(iso, today);
        expect(badge !== null && badge.tone !== 'ok').toBe(isNearExpiry(iso, today));
      }),
      { numRuns: 100 },
    );
  });
});
