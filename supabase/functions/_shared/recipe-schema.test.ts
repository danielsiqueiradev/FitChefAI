import { describe, expect, it } from 'vitest';
import { parseRecipes, RECIPE_JSON_SCHEMA } from './recipe-schema';

const valid = () => ({
  title: 'Omelete',
  prep_time_minutes: 10,
  difficulty: 'easy',
  priority_reason: 'ovos vencem em breve',
  ingredients: [
    { name: 'ovo', pantry_item_id: 'a1', in_stock: true, quantity: 2, unit: 'un' },
    { name: 'tomate', pantry_item_id: null, in_stock: false, quantity: 1, unit: 'un' },
  ],
  instructions: ['Bata os ovos', 'Frite'],
  macros: { kcal: 200, protein_g: 14, carbs_g: 2, fat_g: 15 },
});

describe('parseRecipes', () => {
  it('aceita Recipes válidas e array vazio', () => {
    expect(parseRecipes([valid()]).ok).toBe(true);
    expect(parseRecipes([]).ok).toBe(true);
  });

  it('rejeita raiz que não é array', () => {
    expect(parseRecipes({ recipes: [] }).ok).toBe(false);
    expect(parseRecipes(null).ok).toBe(false);
  });

  it('rejeita campo obrigatório ausente e macros negativos', () => {
    const { title: _t, ...semTitulo } = valid();
    expect(parseRecipes([semTitulo]).ok).toBe(false);
    const neg = valid();
    neg.macros.kcal = -1;
    expect(parseRecipes([neg]).ok).toBe(false);
  });

  it('rejeita inconsistência entre in_stock e pantry_item_id', () => {
    const a = valid();
    a.ingredients[0].pantry_item_id = null;
    expect(parseRecipes([a]).ok).toBe(false);
    const b = valid();
    b.ingredients[1].pantry_item_id = 'x' as unknown as null;
    expect(parseRecipes([b]).ok).toBe(false);
  });

  it('expõe JSON Schema com campos obrigatórios', () => {
    expect(RECIPE_JSON_SCHEMA.required).toContain('macros');
  });
});
