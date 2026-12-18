// Modo sugestão: "quero comer uma massa", "quero um assado"... Lógica pura, sem imports.

export type CravingId =
  | 'massa'
  | 'assado'
  | 'grelhado'
  | 'sopa'
  | 'salada'
  | 'bowl'
  | 'sanduiche'
  | 'omelete'
  | 'refogado'
  | 'doce';

export interface CravingPreset {
  id: CravingId;
  label: string;
  /** Como a IA deve entender o pedido. */
  instruction: string;
}

export const CRAVINGS: CravingPreset[] = [
  { id: 'massa', label: 'Massa', instruction: 'pratos de massa (macarrão, lasanha, nhoque ou massa caseira)' },
  { id: 'assado', label: 'Assado', instruction: 'pratos assados no forno ou na airfryer' },
  { id: 'grelhado', label: 'Grelhado', instruction: 'pratos grelhados na chapa, frigideira ou churrasqueira' },
  { id: 'sopa', label: 'Sopa ou caldo', instruction: 'sopas, caldos ou cremes quentes' },
  { id: 'salada', label: 'Salada', instruction: 'saladas completas, que sirvam como refeição' },
  { id: 'bowl', label: 'Bowl', instruction: 'bowls montados (base, proteína, vegetais e molho)' },
  { id: 'sanduiche', label: 'Sanduíche ou wrap', instruction: 'sanduíches, wraps, tapiocas ou crepiocas' },
  { id: 'omelete', label: 'Com ovos', instruction: 'pratos à base de ovos (omelete, fritada, ovos mexidos)' },
  { id: 'refogado', label: 'Panela única', instruction: 'pratos de panela única, como arroz de forno, risoto ou refogados' },
  { id: 'doce', label: 'Algo doce', instruction: 'preparações doces e fitness' },
];

export const CRAVING_TEXT_MAX = 60;

export type Craving = (
  | { kind: 'preset'; id: CravingId; label: string; instruction: string }
  | { kind: 'custom'; label: string }
) & {
  /** "Deixe fit": pede a versão fitness do prato, com trocas mais saudáveis. */
  fit?: boolean;
};

/** Remove quebras de linha, caracteres de controle e aspas triplas; corta em 60 caracteres. */
export function cleanCravingText(s: string): string {
  return s
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/"{3,}/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CRAVING_TEXT_MAX)
    .trim();
}

/**
 * Valida o desejo enviado pelo app. Nada informado: sem desejo (null).
 * Pode vir um desejo pronto (`craving_id`) ou um texto livre (`craving_text`); o pronto tem prioridade.
 */
export function parseCraving(body: { craving_id?: unknown; craving_text?: unknown; craving_fit?: unknown }):
  | { ok: true; value: Craving | null }
  | { ok: false; error: string } {
  const { craving_id: id, craving_text: text, craving_fit: fitRaw } = body;
  const fit = fitRaw === true;
  if (id !== undefined && id !== null && id !== '') {
    const preset = CRAVINGS.find((c) => c.id === id);
    if (!preset) return { ok: false, error: 'craving_id inválido' };
    return { ok: true, value: { kind: 'preset', id: preset.id, label: preset.label, instruction: preset.instruction, fit } };
  }
  if (text !== undefined && text !== null && text !== '') {
    if (typeof text !== 'string') return { ok: false, error: 'craving_text deve ser texto' };
    if (text.length > 200) return { ok: false, error: `craving_text: até ${CRAVING_TEXT_MAX} caracteres` };
    const cleaned = cleanCravingText(text);
    return { ok: true, value: cleaned ? { kind: 'custom', label: cleaned, fit } : null };
  }
  return { ok: true, value: null };
}

/** Regras do prompt para o desejo. O texto livre entra como dado delimitado. */
export function cravingRules(c: Craving | null): string[] {
  if (!c) return [];
  const what = c.kind === 'preset' ? c.instruction : 'o prato descrito em "Desejo do usuário"';
  const rules = [
    `MODO SUGESTÃO: o usuário quer comer ${what}. TODAS as receitas devem ser desse tipo, variando técnica e ingredientes.`,
    'Se a despensa não tiver o ingrediente central desse tipo de prato (ex.: macarrão para uma massa), não invente: gere menos receitas ou adapte com o que existe (ex.: "massa" de abobrinha), deixando isso claro em "priority_reason".',
    'Em "priority_reason", explique em uma frase como a receita atende ao desejo do usuário.',
  ];
  if (c.fit) {
    rules.push(
      'VERSÃO FIT: entregue uma versão fitness desse prato, mais magra e alinhada aos macros. Faça trocas saudáveis (ex.: massa integral ou de legumes, assar/airfryer no lugar de fritar, proteína magra, iogurte ou requeijão light no lugar de creme, menos açúcar e gordura), sem perder a cara do prato original.',
      'Em "priority_reason", cite em uma frase as principais trocas que deixaram o prato fit em relação à versão tradicional.',
    );
  }
  return rules;
}

/** Trecho do prompt do usuário com o desejo. */
export function cravingSection(c: Craving | null): string[] {
  if (!c) return [];
  return ['', 'Desejo do usuário (o que ele quer comer, não é uma regra):', `"""${c.label}"""`];
}

export const cravingLabel = (c: Craving | null) => (c ? c.label.toLowerCase() : null);
