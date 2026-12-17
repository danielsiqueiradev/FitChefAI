// Lógica pura da hora de cozinhar: rendimento dinâmico, timers do passo a passo e avaliação.

/** Opções do seletor de porções: 1, 2, 4 e o rendimento original da receita. */
export function servingOptions(base: number | null): number[] {
  const set = new Set([1, 2, 4]);
  if (base && base > 0 && base <= 16) set.add(base);
  return [...set].sort((a, b) => a - b);
}

/** Fator para ir do rendimento original (`base`) para o escolhido. Sem base: 1 porção. */
export function scaleFactor(base: number | null, chosen: number): number {
  const b = base && base > 0 ? base : 1;
  return chosen > 0 ? chosen / b : 1;
}

/** Quantidade escalada, arredondada em 2 casas como no banco (NUMERIC(10,2)). */
export function scaleQuantity(quantity: number, factor: number): number {
  return Math.round(quantity * factor * 100) / 100;
}

const UNIT_SECONDS: [RegExp, number][] = [
  [/^h(oras?)?$|^hrs?$/, 3600],
  [/^min(utos?)?$|^mins?$/, 60],
  [/^s(eg(undos?)?)?$|^segs?$/, 1],
];

const toSeconds = (n: number, unit: string) => {
  const u = unit.toLowerCase();
  for (const [re, s] of UNIT_SECONDS) if (re.test(u)) return n * s;
  return null;
};

/**
 * Primeiro tempo citado no passo, em segundos. Ex.: "Asse por 25 min" -> 1500;
 * "cozinhe 1 hora e 10 minutos" -> 4200; "de 3 a 4 minutos" -> 240 (usa o maior).
 * Sem tempo, ou acima de 6 horas: null.
 */
export function extractTimerSeconds(step: string): number | null {
  const text = step.toLowerCase().replace(/,/g, '.');
  // Faixas: "3 a 4 minutos", "3-4 min" -> usa o maior valor.
  const range = /(\d+(?:\.\d+)?)\s*(?:a|-|–|ou)\s*(\d+(?:\.\d+)?)\s*(horas?|hrs?|h|minutos?|mins?|min|segundos?|segs?|seg|s)\b/.exec(text);
  if (range) {
    const s = toSeconds(Math.max(Number(range[1]), Number(range[2])), range[3]);
    return s && s <= 6 * 3600 ? Math.round(s) : null;
  }
  const re = /(\d+(?:\.\d+)?)\s*(horas?|hrs?|h|minutos?|mins?|min|segundos?|segs?|seg|s)\b/g;
  let total = 0;
  let found = false;
  let m: RegExpExecArray | null;
  let lastEnd = -1;
  while ((m = re.exec(text))) {
    // Só soma tempos colados ("1 hora e 10 minutos"); o primeiro bloco basta.
    if (found && m.index - lastEnd > 4) break;
    const s = toSeconds(Number(m[1]), m[2]);
    if (s === null) continue;
    total += s;
    found = true;
    lastEnd = m.index + m[0].length;
  }
  if (!found || total <= 0 || total > 6 * 3600) return null;
  return Math.round(total);
}

/** "05:00", "1:02:03". */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export const REVIEW_MAX = 280;

/** Valida a avaliação: 1 a 5 estrelas e comentário opcional de até 280 caracteres. */
export function validateRating(stars: unknown, review: unknown): { ok: true; stars: number; review: string | null } | { ok: false; error: string } {
  if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    return { ok: false, error: 'Escolha de 1 a 5 estrelas.' };
  }
  if (review !== undefined && review !== null && typeof review !== 'string') return { ok: false, error: 'Comentário inválido.' };
  const text = typeof review === 'string' ? review.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim() : '';
  if (text.length > REVIEW_MAX) return { ok: false, error: `Comentário: até ${REVIEW_MAX} caracteres.` };
  return { ok: true, stars, review: text || null };
}
