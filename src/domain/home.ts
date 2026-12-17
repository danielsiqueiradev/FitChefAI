// Lógica pura da tela inicial (sem I/O), testável com Vitest.

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export const ZERO_MACROS: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** "Bom dia" (5h–11h), "Boa tarde" (12h–17h) ou "Boa noite" (18h–4h). */
export function greeting(date: Date): string {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Ex.: "Quarta, 16 de dezembro". Não depende de Intl, que varia entre plataformas. */
export function formatLongDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/** Inteiro com separador de milhar pt-BR. Ex.: 1330 -> "1.330". */
export function formatInt(n: number): string {
  const v = Math.round(Number.isFinite(n) ? n : 0);
  const sign = v < 0 ? '-' : '';
  return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Soma os macros de várias receitas. Valores ausentes ou inválidos contam como zero. */
export function sumMacros(list: Array<Partial<Macros> | null | undefined>): Macros {
  return list.reduce<Macros>(
    (acc, m) => ({
      kcal: acc.kcal + num(m?.kcal),
      protein_g: acc.protein_g + num(m?.protein_g),
      carbs_g: acc.carbs_g + num(m?.carbs_g),
      fat_g: acc.fat_g + num(m?.fat_g),
    }),
    { ...ZERO_MACROS },
  );
}

/** Progresso de 0 a 100, para a largura das barras. Sem meta: 0. */
export function progressPercent(consumed: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((num(consumed) / target) * 100)));
}

/** Quanto falta para a meta (nunca negativo). */
export function remaining(consumed: number, target: number): number {
  return Math.max(0, Math.round(num(target) - num(consumed)));
}

/** Início do dia local de `date`, em ISO (para filtrar `cooked_at >= hoje`). */
export function startOfLocalDayIso(date: Date): string {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString();
}

/** "hoje", "ontem" ou "há N dias", comparando dias de calendário locais. */
export function relativeDay(iso: string, now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return 'hoje';
  if (diff === 1) return 'ontem';
  return `há ${diff} dias`;
}

/** Primeiro nome dos metadados do usuário, se houver. */
export function firstName(meta: Record<string, unknown> | null | undefined): string | null {
  const raw = [meta?.full_name, meta?.name, meta?.first_name].find((v) => typeof v === 'string' && v.trim() !== '');
  if (typeof raw !== 'string') return null;
  const first = raw.trim().split(/\s+/)[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** Inicial para o avatar: do nome, ou do e-mail, ou "?". */
export function avatarInitial(name: string | null, email: string | null | undefined): string {
  const source = name ?? email ?? '';
  const ch = source.trim().charAt(0);
  return ch ? ch.toUpperCase() : '?';
}
