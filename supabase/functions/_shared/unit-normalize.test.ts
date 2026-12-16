import { describe, expect, it } from 'vitest';
import { convertQuantity, normalizeUnits } from './unit-normalize.ts';
import { filterRecipes } from './recipe-filter.ts';

const pantry: any[] = [{ id: 'a', name: 'Frango', quantity: 1, unit: 'kg', archived_at: null }];
const recipe = (ings: any[]): any => ({
  title: 't', prep_time_minutes: 10, difficulty: 'easy', priority_reason: 'r',
  ingredients: ings, instructions: ['x'], macros: { kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 },
});
const frango = (q: number, unit: string) => ({ name: 'Frango', pantry_item_id: 'a', in_stock: true, quantity: q, unit });
const sal = { name: 'sal', pantry_item_id: null, in_stock: false, quantity: 1, unit: 'colher' };

describe('convertQuantity', () => {
  it('converte g<->kg e ml<->l', () => {
    expect(convertQuantity(500, 'g', 'kg')).toBe(0.5);
    expect(convertQuantity(2, 'kg', 'g')).toBe(2000);
    expect(convertQuantity(250, 'ml', 'l')).toBe(0.25);
  });
  it('retorna null para famílias incompatíveis', () => {
    expect(convertQuantity(1, 'g', 'ml')).toBeNull();
    expect(convertQuantity(1, 'un', 'g')).toBeNull();
  });
});

describe('normalizeUnits + filterRecipes', () => {
  const ctx = { pantry, restrictions: [], almostMode: false };
  it('aceita 500 g quando o estoque é 1 kg', () => {
    const out = filterRecipes(normalizeUnits([recipe([frango(500, 'g')])], pantry), ctx);
    expect(out).toHaveLength(1);
    expect(out[0].ingredients[0]).toMatchObject({ quantity: 0.5, unit: 'kg' });
  });
  it('rejeita 2000 g quando o estoque é 1 kg', () => {
    expect(filterRecipes(normalizeUnits([recipe([frango(2000, 'g')])], pantry), ctx)).toHaveLength(0);
  });
  it('rejeita unidade incompatível', () => {
    expect(filterRecipes(normalizeUnits([recipe([frango(1, 'un')])], pantry), ctx)).toHaveLength(0);
  });
  it('básicos com in_stock false não derrubam a receita fora do Almost_Mode', () => {
    expect(filterRecipes([recipe([frango(0.5, 'kg'), sal])], ctx)).toHaveLength(1);
  });
  it('item não básico ausente ainda derruba a receita fora do Almost_Mode', () => {
    const falta = { name: 'Queijo', pantry_item_id: null, in_stock: false, quantity: 1, unit: 'un' };
    expect(filterRecipes([recipe([frango(0.5, 'kg'), falta])], ctx)).toHaveLength(0);
  });
});
