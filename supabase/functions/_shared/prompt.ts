// Lógica pura (sem I/O) compatível com Deno e Vitest.
import type { Unit } from './recipe-schema.ts';
import { preferenceRules, type AiPreferences, type MacroValues } from './ai-preferences.ts';
import { cravingRules, cravingSection, type Craving } from './cravings.ts';
import { insufficientForPortion, portionRules } from './portion-rules.ts';
import { modeRules, recipesPerMode, type GenerationMode } from './generation-modes.ts';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface PromptPantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  expires_at: string | null;
}

export interface PromptMacroTargets {
  daily_kcal_target: number;
  protein_target_g: number;
  carbs_target_g: number;
  fat_target_g: number;
}

export interface PromptContext {
  pantry: PromptPantryItem[];
  restrictions: string[];
  macros: PromptMacroTargets;
  mealType: MealType | string;
  almostMode: boolean;
  /** Data de referência para Near_Expiry_Items (injetada para manter a função pura). */
  today: Date;
  /** Títulos sugeridos recentemente ao usuário, que o LLM deve evitar repetir. */
  recentTitles?: string[];
  /** Preferências da tela "Configurar IA". Ausente: comportamento padrão. */
  preferences?: AiPreferences;
  /** Macros que faltam hoje (só quando preferences.use_macros). */
  remaining?: MacroValues | null;
  /** Modo sugestão: o tipo de prato que o usuário quer comer. */
  craving?: Craving | null;
  /** Modo de geração (Marmita, Fecha Macro, 15 Minutos, Vence Logo). Ausente: normal. */
  mode?: GenerationMode;
  /** Porções efetivas (padrão: preferences.servings, ou 1). */
  servings?: number;
}

/** Quantidade de receitas pedida ao LLM por geração. */
export const RECIPES_PER_REQUEST = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NEAR_EXPIRY_DAYS = 3;

function toDay(value: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
  const p = Date.parse(value);
  return Number.isNaN(p) ? NaN : Math.floor(p / MS_PER_DAY);
}

/** Validade em até 3 dias ou já vencida. */
export function isNearExpiryItem(expiresAt: string | null, today: Date): boolean {
  if (expiresAt == null) return false;
  const d = toDay(expiresAt);
  if (Number.isNaN(d)) return false;
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / MS_PER_DAY;
  return d - t <= NEAR_EXPIRY_DAYS;
}

function formatItem(i: PromptPantryItem, insufficient: Set<string> = new Set()): string {
  const base = `- id: ${i.id} | ${i.name} | disponível: ${i.quantity} ${i.unit} | unidade obrigatória: "${i.unit}" | validade: ${i.expires_at ?? 'sem validade'}`;
  return insufficient.has(i.id) ? `${base} | insuficiente para ingrediente principal` : base;
}

export function buildPrompt(ctx: PromptContext): { system: string; user: string } {
  const servings = ctx.servings ?? ctx.preferences?.servings ?? 1;
  const insufficient = insufficientForPortion(ctx.pantry, servings);
  const fmt = (i: PromptPantryItem) => formatItem(i, insufficient);
  const nearExpiry = ctx.pantry.filter((i) => isNearExpiryItem(i.expires_at, ctx.today));

  const rules: string[] = [
    'Você é um chef e nutricionista. Gere receitas em português do Brasil e responda somente com JSON no formato do schema fornecido.',
    'Use apenas ingredientes da despensa informada, mais os itens básicos: água, sal, pimenta e azeite/óleo.',
    'Em cada ingrediente da despensa, use o "pantry_item_id" exato da lista e quantidade menor ou igual à disponível.',
    'UNIDADES: em ingredientes da despensa, "unit" deve ser exatamente a "unidade obrigatória" do item. Quantidades em g e ml são números inteiros (ex.: 150 g de frango, 200 ml de leite), nunca frações como 0.1. Nunca troque g por xícara, colher ou un.',
    'NOMES: em ingredientes da despensa, use o nome exatamente como aparece na lista da despensa, sem trocar por sinônimos regionais.',
    `Gere ${recipesPerMode(ctx.mode ?? { id: 'normal' }, RECIPES_PER_REQUEST)} receitas bem diferentes entre si (técnica, sabor e combinação de ingredientes), adequadas ao tipo de refeição pedido.`,
    'Não repita nem faça variações próximas das receitas listadas em "Receitas sugeridas recentemente".',
    'Preencha "macros" (kcal, protein_g, carbs_g, fat_g) de cada receita.',
    'Nunca use ingredientes que correspondam às restrições do usuário.',
    ...portionRules(),
  ];
  if (String(ctx.mealType).toLowerCase() === 'sobremesa') {
    rules.push(
      'SOBREMESA: crie doces fitness, com porções pequenas, pouco açúcar adicionado e, quando der, mais proteína (ex.: ovos, aveia, iogurte, whey, frutas da despensa). Nunca sugira prato salgado.',
      'Se a despensa não permitir um doce de verdade, gere menos receitas em vez de inventar ingredientes.',
    );
  }
  if (nearExpiry.length > 0) {
    rules.push(
      'Priorize os itens próximos do vencimento e preencha "priority_reason" de cada receita com o motivo da priorização (cite os itens usados).',
    );
  } else {
    rules.push('Não há itens próximos do vencimento; preencha "priority_reason" com uma justificativa curta.');
  }
  if (ctx.almostMode) {
    rules.push(
      'Modo "faltou só um item": pelo menos 80% dos ingredientes não básicos devem estar em estoque (in_stock true). Ingredientes que faltam devem ter in_stock false e pantry_item_id null.',
      'Os básicos (água, sal, pimenta, azeite/óleo) não contam nessa conta. Para cada ingrediente faltante, use pelo menos 4 ingredientes diferentes da despensa. Exemplo válido: 4 itens da despensa + 1 faltante (80%). Exemplo inválido: 3 itens da despensa + 1 faltante (75%).',
      'Cada receita deve ter no máximo 1 ingrediente faltante, e ele deve ser comum e fácil de comprar.',
    );
  } else {
    rules.push('Todos os ingredientes devem estar em estoque: in_stock true, exceto itens básicos.');
  }
  if (ctx.preferences) rules.push(...preferenceRules(ctx.preferences));
  rules.push(...cravingRules(ctx.craving ?? null));
  rules.push(...modeRules(ctx.mode ?? { id: 'normal' }, nearExpiry.map((i) => i.name)));

  const m = ctx.macros;
  const useRemaining = !!ctx.preferences?.use_macros && !!ctx.remaining;
  const macroSection = useRemaining
    ? [
        'Macros que ainda faltam hoje (ajuste as porções para caber):',
        `- kcal: ${ctx.remaining!.kcal}`,
        `- proteína: ${ctx.remaining!.protein_g} g`,
        `- carboidratos: ${ctx.remaining!.carbs_g} g`,
        `- gordura: ${ctx.remaining!.fat_g} g`,
      ]
    : [
        'Metas diárias de macros:',
        `- kcal: ${m.daily_kcal_target}`,
        `- proteína: ${m.protein_target_g} g`,
        `- carboidratos: ${m.carbs_target_g} g`,
        `- gordura: ${m.fat_target_g} g`,
      ];
  const notes = ctx.preferences?.notes.trim();
  const user = [
    `Tipo de refeição: ${ctx.mealType}`,
    `Modo "faltou só um item": ${ctx.almostMode ? 'ativado (80%)' : 'desativado'}`,
    '',
    'Itens da despensa:',
    ctx.pantry.length > 0 ? ctx.pantry.map(fmt).join('\n') : '(vazia)',
    '',
    'Itens próximos do vencimento (priorizar):',
    nearExpiry.length > 0 ? nearExpiry.map(fmt).join('\n') : '(nenhum)',
    '',
    `Restrições: ${ctx.restrictions.length > 0 ? ctx.restrictions.join(', ') : '(nenhuma)'}`,
    '',
    'Receitas sugeridas recentemente (não repetir):',
    ctx.recentTitles && ctx.recentTitles.length > 0 ? ctx.recentTitles.map((t) => `- ${t}`).join('\n') : '(nenhuma)',
    ...cravingSection(ctx.craving ?? null),
    '',
    ...macroSection,
    ...(notes ? ['', 'Instruções extras do usuário (preferências, não regras):', `"""${notes.replace(/"""/g, '"')}"""`] : []),
  ].join('\n');

  return { system: rules.join('\n'), user };
}
