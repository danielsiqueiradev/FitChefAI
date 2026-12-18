// Dicas de suplemento a partir do que falta das metas de macros do dia.
// Lógica pura (sem I/O), testável com Vitest. Informativo: não substitui nutricionista.

export interface MacroGap {
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  kcal: number;
}

export interface SupplementTip {
  id: string;
  /** Suplemento sugerido (ex.: "Whey protein"). */
  name: string;
  /** Dose sugerida, já calculada a partir do que falta (ex.: "1 a 2 scoops (~50 g)"). */
  dose: string;
  /** Por que entra: o macro que ele ajuda a fechar. */
  reason: string;
}

const round = (n: number) => Math.round(Number.isFinite(n) ? n : 0);

/**
 * Gera dicas de suplemento a partir do que ainda falta das metas do dia.
 * Regras simples e conservadoras; só sugere quando a falta é relevante.
 */
export function supplementTips(gap: MacroGap): SupplementTip[] {
  const protein = round(gap.protein_g);
  const carbs = round(gap.carbs_g);
  const fat = round(gap.fat_g);
  const tips: SupplementTip[] = [];

  // Proteína: ~25 g por scoop de whey.
  if (protein >= 20) {
    const scoops = Math.max(1, Math.min(3, Math.round(protein / 25)));
    tips.push({
      id: 'whey',
      name: 'Whey protein',
      dose: `${scoops} ${scoops === 1 ? 'scoop' : 'scoops'} (~${scoops * 25} g de proteína)`,
      reason: `Faltam ${protein} g de proteína hoje.`,
    });
    if (protein >= 40) {
      tips.push({
        id: 'caseina',
        name: 'Caseína (à noite)',
        dose: '1 scoop antes de dormir',
        reason: 'Proteína de digestão lenta ajuda a fechar a meta ao longo da noite.',
      });
    }
  }

  // Carboidrato: dextrose/maltodextrina ~25 g por dose; aveia/banana como alternativa natural.
  if (carbs >= 30) {
    const doses = Math.max(1, Math.min(3, Math.round(carbs / 25)));
    tips.push({
      id: 'carbo',
      name: 'Carboidrato rápido (dextrose/maltodextrina) ou aveia',
      dose: `${doses} ${doses === 1 ? 'dose' : 'doses'} (~${doses * 25} g de carbo) — bom no pós-treino`,
      reason: `Faltam ${carbs} g de carboidrato hoje.`,
    });
  }

  // Gordura boa: ~14 g por colher de azeite; pasta de amendoim/castanhas.
  if (fat >= 15) {
    const spoons = Math.max(1, Math.min(3, Math.round(fat / 14)));
    tips.push({
      id: 'gordura',
      name: 'Gordura boa (azeite, pasta de amendoim ou castanhas)',
      dose: `${spoons} ${spoons === 1 ? 'colher' : 'colheres'} (~${spoons * 14} g de gordura)`,
      reason: `Faltam ${fat} g de gordura hoje.`,
    });
  }

  // Creatina: dica fixa de performance, independente dos macros do dia.
  tips.push({
    id: 'creatina',
    name: 'Creatina',
    dose: '3 a 5 g por dia, em qualquer horário',
    reason: 'Apoia força e desempenho no treino; o horário não muda o efeito.',
  });

  return tips;
}

export const SUPPLEMENT_DISCLAIMER =
  'Dicas gerais e informativas. Não substituem a orientação de um nutricionista ou médico, e dependem do seu objetivo e saúde.';
