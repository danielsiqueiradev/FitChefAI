import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validatePantryInput } from './validation';
import { missingToAdd, sortShopping, toPantryInput } from './shopping';

const ing = (name: string, in_stock: boolean, quantity = 1, unit = 'un', is_staple = false) => ({ name, in_stock, quantity, unit, is_staple });

describe('missingToAdd', () => {
  it('pega só o que falta, sem básicos e sem repetir o que já está pendente', () => {
    const recipe = [ing('Frango', true), ing('Queijo ralado', false, 50, 'g'), ing('Sal', false, 1, 'colher', true), ing('Pão', false)];
    const list = [{ name: 'pão', checked: false }];
    expect(missingToAdd(recipe, list, 'r1')).toEqual([{ name: 'Queijo ralado', quantity: 50, unit: 'g', recipe_id: 'r1' }]);
  });

  it('item já comprado (marcado) pode entrar de novo', () => {
    expect(missingToAdd([ing('Pão', false)], [{ name: 'Pão', checked: true }], null)).toHaveLength(1);
  });

  it('nunca devolve nomes repetidos (ignorando acentos e maiúsculas)', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('Pão', 'pao', 'PÃO', 'Ovo', 'ovo', 'Leite')), (names) => {
        const out = missingToAdd(names.map((n) => ing(n, false)), [], null);
        const keys = out.map((o) => o.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });
});

describe('toPantryInput', () => {
  it('mantém quantidade e unidade aceitas; senão vira 1 un', () => {
    expect(toPantryInput({ name: ' Queijo ', quantity: 50, unit: 'g' })).toEqual({ name: 'Queijo', quantity: 50, unit: 'g', expires_at: null });
    expect(toPantryInput({ name: 'Cheiro-verde', quantity: 1, unit: 'maço' })).toEqual({ name: 'Cheiro-verde', quantity: 1, unit: 'un', expires_at: null });
    expect(toPantryInput({ name: 'Pão', quantity: null, unit: null })).toMatchObject({ quantity: 1, unit: 'un' });
  });

  it('o resultado sempre passa na validação da despensa', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim() !== ''),
        fc.option(fc.double({ min: -10, max: 1000, noNaN: true })),
        fc.option(fc.constantFrom('g', 'kg', 'ml', 'l', 'un', 'colher', 'xícara', 'maço', '')),
        (name, quantity, unit) => {
          expect(validatePantryInput(toPantryInput({ name, quantity, unit })).ok).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('sortShopping', () => {
  it('pendentes primeiro, por ordem de criação', () => {
    const it = (id: string, checked: boolean, t: string) => ({ id, name: id, quantity: null, unit: null, recipe_id: null, checked, created_at: t });
    expect(sortShopping([it('a', true, '1'), it('b', false, '3'), it('c', false, '2')]).map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
});
