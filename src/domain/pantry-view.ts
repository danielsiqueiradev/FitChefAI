// Lógica pura da tela da Despensa (sem I/O), testável com Vitest.
import { NEAR_EXPIRY_DAYS } from './pantry';

/** Minúsculas, sem acentos e sem espaços nas pontas. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Itens cujo nome contém a busca, ignorando maiúsculas e acentos. Busca vazia devolve tudo. */
export function filterByName<T extends { name: string }>(items: T[], query: string): T[] {
  const q = normalize(query);
  if (!q) return items;
  return items.filter((i) => normalize(i.name).includes(q));
}

/** Só a primeira letra em maiúscula. Ex.: "peito de frango" -> "Peito de frango". */
export function displayName(name: string): string {
  const t = name.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Duas letras para o avatar do item. Ex.: "Peito de frango" -> "PE". */
export function itemInitials(name: string): string {
  const letters = name.trim().replace(/[^\p{L}\p{N}]/gu, '');
  return (letters.slice(0, 2) || '?').toUpperCase();
}

/** Quantidade no formato brasileiro, até 2 casas. Ex.: 0.85 -> "0,85", 1500 -> "1.500". */
export function formatQuantity(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 100) / 100;
  const [int, dec] = Math.abs(rounded).toFixed(2).split('.');
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decTrim = dec.replace(/0+$/, '');
  return `${rounded < 0 ? '-' : ''}${intFmt}${decTrim ? `,${decTrim}` : ''}`;
}

/**
 * Quantidade para preencher o campo de edição: sem separador de milhar e com vírgula
 * decimal. Ex.: 3125 -> "3125", 0.85 -> "0,85". Assim parseQuantity lê o mesmo valor.
 */
export function formatQuantityInput(n: number): string {
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/** Texto digitado -> número. Aceita vírgula ou ponto decimal. Vazio ou inválido -> NaN. */
export function parseQuantity(text: string): number {
  const t = text.trim().replace(/\s/g, '');
  if (t === '') return NaN;
  // "1.500,5" (milhar com ponto) ou "0,85" ou "0.85"
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Validade digitada -> 'AAAA-MM-DD'. Aceita 'dd/mm/aaaa' ou 'aaaa-mm-dd'.
 * Vazio -> null (sem validade). Data inexistente ou formato errado -> 'invalid'.
 */
export function parseExpiryInput(text: string): string | null | 'invalid' {
  const t = text.trim();
  if (t === '') return null;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : 'invalid';
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidYmd(y, mo, d) ? t : 'invalid';
  }
  return 'invalid';
}

/** 'AAAA-MM-DD' -> 'dd/mm/aaaa' para exibir e editar. */
export function formatExpiry(iso: string | null): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Dias de calendário até a validade (negativo = vencido). Sem validade: null. */
export function daysUntil(iso: string | null, today: Date): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const exp = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((exp - now) / 86_400_000);
}

export type ExpiryTone = 'expired' | 'soon' | 'ok';

/** Etiqueta da validade para o card do item. Sem validade: null. */
export function expiryBadge(iso: string | null, today: Date): { label: string; tone: ExpiryTone } | null {
  const d = daysUntil(iso, today);
  if (d === null) return null;
  if (d < 0) return { label: 'Vencido', tone: 'expired' };
  if (d === 0) return { label: 'Vence hoje', tone: 'soon' };
  if (d === 1) return { label: 'Vence amanhã', tone: 'soon' };
  if (d <= NEAR_EXPIRY_DAYS) return { label: `Vence em ${d} dias`, tone: 'soon' };
  return { label: `Validade ${formatExpiry(iso)}`, tone: 'ok' };
}
