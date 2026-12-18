import { describe, expect, it } from 'vitest';
import { supplementTips } from './supplements';

describe('supplementTips', () => {
  it('sem faltas relevantes, só a dica fixa de creatina', () => {
    const tips = supplementTips({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
    expect(tips.map((t) => t.id)).toEqual(['creatina']);
  });

  it('falta de proteína sugere whey; muita falta soma caseína', () => {
    const ids = supplementTips({ kcal: 300, protein_g: 45, carbs_g: 0, fat_g: 0 }).map((t) => t.id);
    expect(ids).toContain('whey');
    expect(ids).toContain('caseina');
  });

  it('proteína moderada sugere whey mas não caseína', () => {
    const ids = supplementTips({ kcal: 150, protein_g: 25, carbs_g: 0, fat_g: 0 }).map((t) => t.id);
    expect(ids).toContain('whey');
    expect(ids).not.toContain('caseina');
  });

  it('faltas de carbo e gordura sugerem as dicas correspondentes', () => {
    const ids = supplementTips({ kcal: 500, protein_g: 0, carbs_g: 60, fat_g: 30 }).map((t) => t.id);
    expect(ids).toContain('carbo');
    expect(ids).toContain('gordura');
  });

  it('a dose de whey fica entre 1 e 3 scoops', () => {
    const big = supplementTips({ kcal: 0, protein_g: 500, carbs_g: 0, fat_g: 0 }).find((t) => t.id === 'whey');
    expect(big?.dose).toContain('3 scoops');
  });
});
