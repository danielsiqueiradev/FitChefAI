import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FILTERS,
  groupByCookedDay,
  ingredientAmount,
  pantryMatch,
  recipeMeta,
  recipeTags,
  sumMacros,
  visibleRecipes,
  type SavedRecipe,
} from './recipes-view';

const base = (over: Partial<SavedRecipe>): SavedRecipe => ({
  id: 'r',
  title: 'Receita',
  meal_type: 'almoço',
  prep_time_minutes: 20,
  servings: 2,
  ingredients: [],
  instructions: [],
  macros: { kcal: 500, protein_g: 20, carbs_g: 60, fat_g: 15 },
  is_favorite: false,
  cooked_at: null,
  created_at: '2026-12-16T12:00:00Z',
  ...over,
});

const ing = (name: string, id: string | null, staple = false) => ({
  name,
  pantry_item_id: id,
  in_stock: id != null,
  quantity: 1,
  unit: 'un',
  is_staple: staple,
});

describe('recipeTags', () => {
  it('calcula as etiquetas a partir dos dados', () => {
    expect(recipeTags(base({ macros: { kcal: 520, protein_g: 48, carbs_g: 42, fat_g: 16 } }))).toEqual(['Almoço', 'Alto em proteína']);
    expect(recipeTags(base({ macros: { kcal: 380, protein_g: 42, carbs_g: 12, fat_g: 18 }, prep_time_minutes: 10 }))).toEqual([
      'Almoço',
      'Alto em proteína',
      'Low carb',
      'Rápida',
    ]);
    expect(recipeTags(base({ meal_type: 'café da manhã', macros: { kcal: 300, protein_g: 10, carbs_g: 45, fat_g: 8 } }))).toEqual([
      'Café da manhã',
    ]);
  });

  it('não quebra com macros zerados ou ausentes', () => {
    expect(recipeTags(base({ meal_type: null, prep_time_minutes: null, macros: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }))).toEqual([]);
  });
});

describe('visibleRecipes', () => {
  const list = [
    base({ id: '1', title: 'Bowl de frango', is_favorite: true, ingredients: [ing('Peito de frango', 'a')] }),
    base({ id: '2', title: 'Omelete', cooked_at: '2026-12-16T13:00:00Z', ingredients: [ing('Ovos', 'b')], prep_time_minutes: 10 }),
    base({ id: '3', title: 'Feijão tropeiro', ingredients: [ing('Feijão', 'c')] }),
  ];

  it('filtra por salvas, feitas e etiqueta', () => {
    expect(visibleRecipes(list, 'Salvas', '').map((r) => r.id)).toEqual(['1']);
    expect(visibleRecipes(list, 'Feitas', '').map((r) => r.id)).toEqual(['2']);
    expect(visibleRecipes(list, 'Rápida', '').map((r) => r.id)).toEqual(['2']);
  });

  it('busca por título ou ingrediente, sem acentos', () => {
    expect(visibleRecipes(list, 'Todas', 'FEIJAO').map((r) => r.id)).toEqual(['3']);
    expect(visibleRecipes(list, 'Todas', 'ovos').map((r) => r.id)).toEqual(['2']);
  });

  it('nas salvas, as mais bem avaliadas sobem para o topo', () => {
    const favs = [
      base({ id: 'a', is_favorite: true, rating: 3 }),
      base({ id: 'b', is_favorite: true }),
      base({ id: 'c', is_favorite: true, rating: 5 }),
      base({ id: 'd', is_favorite: true, rating: 3 }),
    ];
    expect(visibleRecipes(favs, 'Salvas', '').map((r) => r.id)).toEqual(['c', 'a', 'd', 'b']);
  });

  it('fora das salvas, sempre devolve um subconjunto da lista, na mesma ordem', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FILTERS.filter((f) => f !== 'Salvas')), fc.string(), (f, q) => {
        const out = visibleRecipes(list, f, q);
        const idx = out.map((r) => list.indexOf(r));
        expect(idx.every((i) => i >= 0)).toBe(true);
        expect([...idx].sort((a, b) => a - b)).toEqual(idx);
      }),
    );
  });
});

describe('pantryMatch, recipeMeta e ingredientAmount', () => {
  it('conta só ingredientes principais ainda ativos na despensa', () => {
    const r = base({ ingredients: [ing('Frango', 'a'), ing('Arroz', 'b'), ing('Queijo', null), ing('sal', null, true)] });
    expect(pantryMatch(r, new Set(['a']))).toEqual({ have: 1, total: 3 });
    expect(pantryMatch(r, new Set(['a', 'b']))).toEqual({ have: 2, total: 3 });
  });

  it('monta o texto de tempo, porções e quando', () => {
    expect(recipeMeta(base({}), 'ontem')).toBe('20 min · 2 porções · ontem');
    expect(recipeMeta(base({ servings: 1 }))).toBe('20 min · 1 porção');
    expect(recipeMeta(base({ servings: null, prep_time_minutes: null }), 'hoje')).toBe('hoje');
    expect(ingredientAmount({ quantity: 0.2, unit: 'kg' })).toBe('200 g');
    expect(ingredientAmount({ quantity: 0.25, unit: 'l' })).toBe('250 ml');
    expect(ingredientAmount({ quantity: 1.5, unit: 'kg' })).toBe('1,5 kg');
    expect(ingredientAmount({ quantity: 2, unit: 'un' })).toBe('2 un');
  });
});

describe('sobremesa', () => {
  it('vira etiqueta "Sobremesa"', () => {
    expect(recipeTags(base({ meal_type: 'sobremesa', macros: { kcal: 200, protein_g: 5, carbs_g: 35, fat_g: 4 } }))).toEqual(['Sobremesa']);
  });
});

import { perPortion } from './recipes-view';

describe('modos de geração na lista', () => {
  it('o modo vira a primeira etiqueta e "Marmita" entra no filtro', () => {
    const marmita = base({ id: 'm', generation_mode: 'mealprep', servings: 5 });
    expect(recipeTags(marmita)[0]).toBe('Marmita');
    expect(recipeTags(base({ generation_mode: 'quick', prep_time_minutes: 12 }))).toContain('15 min');
    expect(recipeTags(base({ generation_mode: 'normal' }))[0]).toBe('Almoço');
    expect(visibleRecipes([marmita, base({ id: 'n' })], 'Marmita', '').map((r) => r.id)).toEqual(['m']);
  });

  it('divide a quantidade total do lote por pote', () => {
    expect(perPortion(1, 5)).toBe(0.2);
    expect(perPortion(0.75, 4)).toBe(0.188);
    expect(perPortion(3, 1)).toBe(3);
    expect(perPortion(3, null)).toBe(3);
  });
});

describe('sumMacros', () => {
  it('soma e arredonda cada macro', () => {
    expect(
      sumMacros([
        { macros: { kcal: 280.4, protein_g: 22.2, carbs_g: 38, fat_g: 3.1 } },
        { macros: { kcal: 290.1, protein_g: 23.3, carbs_g: 40, fat_g: 4.4 } },
      ]),
    ).toEqual({ kcal: 571, protein_g: 46, carbs_g: 78, fat_g: 8 });
  });
  it('lista vazia soma zero', () => {
    expect(sumMacros([])).toEqual({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });
});

describe('groupByCookedDay', () => {
  const now = new Date('2026-12-17T12:00:00');
  const cooked = (id: string, cooked_at: string | null, kcal: number) =>
    base({ id, cooked_at, macros: { kcal, protein_g: 10, carbs_g: 20, fat_g: 5 } });

  it('agrupa pelo dia local do cooked_at, do mais recente ao mais antigo, e ignora não feitas', () => {
    const groups = groupByCookedDay(
      [
        cooked('a', '2026-12-17T08:00:00', 300),
        cooked('b', '2026-12-17T20:00:00', 500),
        cooked('c', '2026-12-16T13:00:00', 400),
        cooked('d', null, 999),
      ],
      now,
    );
    expect(groups.map((g) => g.key)).toEqual(['2026-12-17', '2026-12-16']);
    expect(groups[0].label).toBe('hoje');
    expect(groups[1].label).toBe('ontem');
    expect(groups[0].recipes.map((r) => r.id)).toEqual(['a', 'b']);
    expect(groups[0].totals.kcal).toBe(800);
    expect(groups[1].totals.kcal).toBe(400);
  });

  it('sem receitas feitas devolve lista vazia', () => {
    expect(groupByCookedDay([cooked('x', null, 100)], now)).toEqual([]);
  });
});
