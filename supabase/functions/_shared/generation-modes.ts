// Modos de geração: normal, Marmita da Semana, Fecha Macro, 15 Minutos e Vence Logo.
// Lógica pura, sem imports: usada pelo app e pela Edge Function.

export type GenerationModeId = 'normal' | 'mealprep' | 'macro' | 'quick' | 'expiring';

export interface MacroTarget {
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  kcal: number | null;
}

export type GenerationMode =
  | { id: 'normal' }
  | { id: 'mealprep'; days: number }
  | { id: 'macro'; target: MacroTarget }
  | { id: 'quick' }
  | { id: 'expiring' };

export const GENERATION_MODES: { id: GenerationModeId; label: string; tag: string; description: string }[] = [
  { id: 'normal', label: 'Normal', tag: '', description: 'Receitas para a refeição escolhida.' },
  {
    id: 'mealprep',
    label: 'Marmita da semana',
    tag: 'Marmita',
    description: 'Um plano para cozinhar tudo de uma vez em menos de 1 hora, já dividido em potes.',
  },
  {
    id: 'macro',
    label: 'Fecha macro',
    tag: 'Fecha macro',
    description: 'Diga quanto falta e a IA monta uma porção que crava esses números.',
  },
  {
    id: 'quick',
    label: '15 minutos',
    tag: '15 min',
    description: 'No máximo 4 ingredientes, uma panela, airfryer ou micro-ondas.',
  },
  {
    id: 'expiring',
    label: 'Vence logo',
    tag: 'Vence logo',
    description: 'Usa os itens que vencem em até 3 dias antes que estraguem.',
  },
];

export const modeTag = (id: string | null | undefined) => GENERATION_MODES.find((m) => m.id === id)?.tag || null;

export const MEALPREP_MIN_DAYS = 2;
export const MEALPREP_MAX_DAYS = 7;
export const MEALPREP_MAX_MINUTES = 60;
export const QUICK_MAX_MINUTES = 15;
export const QUICK_MAX_INGREDIENTS = 4;
/** Tolerância do Fecha Macro: a porção pode errar por ±5 g ou ±15% do alvo, o que for maior. */
export const MACRO_TOLERANCE_G = 5;
export const MACRO_TOLERANCE_PCT = 0.15;
export const MACRO_TOLERANCE_KCAL = 50;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Lê o modo pedido pelo app. Ausente: normal. */
export function parseGenerationMode(body: {
  mode?: unknown;
  mealprep_days?: unknown;
  macro_target?: unknown;
}): { ok: true; value: GenerationMode } | { ok: false; error: string } {
  const id = body.mode ?? 'normal';
  switch (id) {
    case 'normal':
      return { ok: true, value: { id: 'normal' } };
    case 'quick':
      return { ok: true, value: { id: 'quick' } };
    case 'expiring':
      return { ok: true, value: { id: 'expiring' } };
    case 'mealprep': {
      const d = body.mealprep_days;
      if (!isNum(d) || !Number.isInteger(d) || d < MEALPREP_MIN_DAYS || d > MEALPREP_MAX_DAYS) {
        return { ok: false, error: `mealprep_days deve ser inteiro entre ${MEALPREP_MIN_DAYS} e ${MEALPREP_MAX_DAYS}` };
      }
      return { ok: true, value: { id: 'mealprep', days: d } };
    }
    case 'macro': {
      const t = body.macro_target as Record<string, unknown> | null | undefined;
      if (!t || typeof t !== 'object') return { ok: false, error: 'macro_target é obrigatório no modo macro' };
      const read = (k: string, max: number) => {
        const v = t[k];
        if (v === undefined || v === null || v === '') return { ok: true as const, v: null };
        if (!isNum(v) || v < 0 || v > max) return { ok: false as const };
        return { ok: true as const, v: Math.round(v) };
      };
      const p = read('protein_g', 300);
      const c = read('carbs_g', 500);
      const f = read('fat_g', 200);
      const k = read('kcal', 3000);
      if (!p.ok || !c.ok || !f.ok || !k.ok) return { ok: false, error: 'valores de macro_target fora do intervalo' };
      const target: MacroTarget = { protein_g: p.v, carbs_g: c.v, fat_g: f.v, kcal: k.v };
      const filled = [target.protein_g, target.carbs_g, target.fat_g, target.kcal].filter((x) => x !== null && x > 0);
      if (filled.length === 0) return { ok: false, error: 'informe pelo menos um macro maior que zero' };
      return { ok: true, value: { id: 'macro', target } };
    }
    default:
      return { ok: false, error: 'mode inválido' };
  }
}

/** Quantas receitas pedir à IA em cada modo. */
export function recipesPerMode(mode: GenerationMode, normal: number): number {
  return mode.id === 'mealprep' ? 2 : normal;
}

/** Porções de cada receita: marmita = um pote por dia; fecha macro = uma porção. */
export function servingsForMode(mode: GenerationMode, preferred: number): number {
  if (mode.id === 'mealprep') return mode.days;
  if (mode.id === 'macro') return 1;
  return preferred;
}

/** Tempo máximo de preparo do modo (ou o preferido do usuário). */
export function maxPrepForMode(mode: GenerationMode, preferred: number): number {
  if (mode.id === 'quick') return Math.min(preferred, QUICK_MAX_MINUTES);
  if (mode.id === 'mealprep') return MEALPREP_MAX_MINUTES;
  return preferred;
}

const fmtTarget = (t: MacroTarget) =>
  [
    t.protein_g ? `${t.protein_g} g de proteína` : null,
    t.carbs_g ? `${t.carbs_g} g de carboidrato` : null,
    t.fat_g ? `${t.fat_g} g de gordura` : null,
    t.kcal ? `${t.kcal} kcal` : null,
  ]
    .filter(Boolean)
    .join(', ');

/** Regras extras do prompt para o modo. */
export function modeRules(mode: GenerationMode, nearExpiryNames: string[]): string[] {
  switch (mode.id) {
    case 'mealprep':
      return [
        `MARMITA DA SEMANA: monte um plano de batch cooking para ${mode.days} marmitas. Cada receita rende ${mode.days} porções (um pote por dia).`,
        `Tudo deve ficar pronto em no máximo ${MEALPREP_MAX_MINUTES} minutos cozinhando de uma vez: aproveite o forno e as bocas ao mesmo tempo ("prep_time_minutes" <= ${MEALPREP_MAX_MINUTES}).`,
        'Em "ingredients", use as quantidades TOTAIS do lote. Em "macros", informe os valores de UM pote.',
        'Em "instructions", escreva os passos do lote em ordem paralela (o que vai ao forno primeiro, o que cozinha enquanto isso) e termine com um passo de como dividir nos potes e conservar (geladeira por até 4 dias).',
        'Prefira preparações que aguentam geladeira e reaquecimento.',
      ];
    case 'macro':
      return [
        `FECHA MACRO: o usuário quer UMA porção que entregue exatamente ${fmtTarget(mode.target)}.`,
        `Cada receita rende 1 porção. Ajuste as quantidades para que "macros" fique a no máximo ${MACRO_TOLERANCE_G} g (ou ${Math.round(MACRO_TOLERANCE_PCT * 100)}%) de cada alvo informado.`,
        'Macros não informados podem ficar baixos, mas não exagere neles.',
        'Calcule os macros a partir das quantidades usadas (proteína e carboidrato 4 kcal/g, gordura 9 kcal/g).',
      ];
    case 'quick':
      return [
        `15 MINUTOS: receitas para quem chegou cansado. No máximo ${QUICK_MAX_INGREDIENTS} ingredientes além dos básicos e no máximo ${QUICK_MAX_MINUTES} minutos ("prep_time_minutes" <= ${QUICK_MAX_MINUTES}).`,
        'Use só um utensílio: uma panela, uma frigideira, a airfryer ou o micro-ondas. Pouca louça.',
        'No máximo 4 passos curtos em "instructions".',
      ];
    case 'expiring':
      return [
        `VENCE LOGO: o objetivo é zerar antes que estraguem os itens: ${nearExpiryNames.join(', ')}.`,
        'Cada receita deve usar pelo menos um desses itens, de preferência na maior quantidade possível, e citar em "priority_reason" quais itens ela salva.',
      ];
    default:
      return [];
  }
}

export interface ModeCheckRecipe {
  prep_time_minutes: number;
  macros: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  ingredients: { pantry_item_id: string | null; is_staple?: boolean; in_stock: boolean }[];
}

/** O macro da receita está perto o bastante do alvo. Alvo ausente ou zero: não checa. */
export function withinMacroTarget(m: ModeCheckRecipe['macros'], t: MacroTarget): boolean {
  const near = (value: number, target: number | null, absTol: number) => {
    if (target === null || target <= 0) return true;
    return Math.abs(value - target) <= Math.max(absTol, target * MACRO_TOLERANCE_PCT);
  };
  return (
    near(m.protein_g, t.protein_g, MACRO_TOLERANCE_G) &&
    near(m.carbs_g, t.carbs_g, MACRO_TOLERANCE_G) &&
    near(m.fat_g, t.fat_g, MACRO_TOLERANCE_G) &&
    near(m.kcal, t.kcal, MACRO_TOLERANCE_KCAL)
  );
}

/** Descarta receitas que não cumprem o modo. Roda depois dos filtros de estoque e restrições. */
export function filterByMode<T extends ModeCheckRecipe>(recipes: T[], mode: GenerationMode, nearExpiryIds: Set<string>): T[] {
  switch (mode.id) {
    case 'mealprep':
      return recipes.filter((r) => r.prep_time_minutes <= MEALPREP_MAX_MINUTES);
    case 'quick':
      return recipes.filter(
        (r) => r.prep_time_minutes <= QUICK_MAX_MINUTES && r.ingredients.filter((i) => !i.is_staple).length <= QUICK_MAX_INGREDIENTS,
      );
    case 'expiring':
      return recipes.filter((r) => r.ingredients.some((i) => i.in_stock && i.pantry_item_id !== null && nearExpiryIds.has(i.pantry_item_id)));
    case 'macro':
      return recipes.filter((r) => withinMacroTarget(r.macros, mode.target));
    default:
      return recipes;
  }
}
