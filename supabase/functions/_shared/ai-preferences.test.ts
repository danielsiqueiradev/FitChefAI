import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_PREFERENCES,
  DIET_TAGS,
  matchesDietTerm,
  preferenceRules,
  previewLines,
  remainingMacros,
  validateAiPreferences,
  withinPrepTime,
  withoutDietTerms,
} from './ai-preferences.ts';

describe('validateAiPreferences', () => {
  it('campos ausentes usam o padrão', () => {
    expect(validateAiPreferences({})).toEqual({ ok: true, value: DEFAULT_AI_PREFERENCES });
  });

  it('rejeita valores fora das opções', () => {
    expect(validateAiPreferences({ model_tier: 'gpt' }).ok).toBe(false);
    expect(validateAiPreferences({ max_prep_minutes: 33 }).ok).toBe(false);
    expect(validateAiPreferences({ max_prep_minutes: 95 }).ok).toBe(false);
    expect(validateAiPreferences({ servings: 0 }).ok).toBe(false);
    expect(validateAiPreferences({ diet_tags: ['carnivoro'] }).ok).toBe(false);
    expect(validateAiPreferences({ notes: 'x'.repeat(281) }).ok).toBe(false);
    expect(validateAiPreferences('nope').ok).toBe(false);
  });

  it('limpa as notas e remove restrições repetidas', () => {
    const r = validateAiPreferences({ notes: '  sem coentro\u0007  ', diet_tags: ['vegan', 'vegan'] });
    expect(r).toMatchObject({ ok: true, value: { notes: 'sem coentro', diet_tags: ['vegan'] } });
  });

  it('para qualquer combinação válida, o resultado é aceito sem mudar os números', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 18 }).map((n) => n * 5),
        fc.integer({ min: 1, max: 8 }),
        fc.subarray(DIET_TAGS.map((t) => t.id)),
        (max_prep_minutes, servings, diet_tags) => {
          const r = validateAiPreferences({ max_prep_minutes, servings, diet_tags });
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.value).toMatchObject({ max_prep_minutes, servings });
        },
      ),
    );
  });
});

describe('matchesDietTerm', () => {
  it('casa palavra inteira, com plural e sem acento', () => {
    expect(matchesDietTerm('Mel', 'mel')).toBe(true);
    expect(matchesDietTerm('Melão', 'mel')).toBe(false);
    expect(matchesDietTerm('Caramelo', 'mel')).toBe(false);
    expect(matchesDietTerm('Ovos', 'ovo')).toBe(true);
    expect(matchesDietTerm('Pão de forma', 'pao')).toBe(true);
    expect(matchesDietTerm('Pães', 'pao')).toBe(true);
    expect(matchesDietTerm('Creme de leite', 'creme de leite')).toBe(true);
    expect(matchesDietTerm('Peito de frango', 'frango')).toBe(true);
    expect(matchesDietTerm('Arroz', 'frango')).toBe(false);
  });
});

describe('filtros das preferências', () => {
  const recipe = (title: string, prep: number, names: string[]) => ({
    title,
    prep_time_minutes: prep,
    ingredients: names.map((name) => ({ name })),
  });
  const list = [
    recipe('Frango grelhado', 20, ['Peito de frango', 'sal']),
    recipe('Salada de melão', 10, ['Melão', 'Hortelã']),
    recipe('Omelete', 15, ['Ovos', 'Cebola']),
    recipe('Feijoada', 120, ['Feijão', 'Linguiça']),
  ];

  it('vegano tira carne e ovo, mas mantém melão', () => {
    expect(withoutDietTerms(list, ['vegan']).map((r) => r.title)).toEqual(['Salada de melão']);
  });

  it('vegetariano mantém ovo', () => {
    expect(withoutDietTerms(list, ['vegetarian']).map((r) => r.title)).toEqual(['Salada de melão', 'Omelete']);
  });

  it('tempo máximo descarta receitas mais longas', () => {
    expect(withinPrepTime(list, 30).map((r) => r.title)).toEqual(['Frango grelhado', 'Salada de melão', 'Omelete']);
  });
});

describe('remainingMacros, previewLines e preferenceRules', () => {
  it('o que falta nunca é negativo', () => {
    expect(
      remainingMacros({ kcal: 2200, protein_g: 160, carbs_g: 240, fat_g: 70 }, { kcal: 2500, protein_g: 48, carbs_g: 96, fat_g: 28 }),
    ).toEqual({ kcal: 0, protein_g: 112, carbs_g: 144, fat_g: 42 });
  });

  it('o resumo e as regras refletem as escolhas', () => {
    const p = { ...DEFAULT_AI_PREFERENCES, servings: 1, max_prep_minutes: 45, diet_tags: ['gluten_free' as const], notes: 'Prefiro airfryer' };
    expect(previewLines(p)[0]).toBe('Receitas de até 45 min, 1 porção.');
    expect(previewLines(p).at(-1)).toBe('“Prefiro airfryer”');
    const rules = preferenceRules(p).join('\n');
    expect(rules).toContain('<= 45');
    expect(rules).toContain('UMA porção');
    expect(rules).toContain('Sem glúten');
    expect(rules).toContain('nunca anulam');
  });
});
