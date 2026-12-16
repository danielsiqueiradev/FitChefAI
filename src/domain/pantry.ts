import type { PantryItem } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const NEAR_EXPIRY_DAYS = 3;

/** Converte 'YYYY-MM-DD' (ou ISO com hora) em número de dias desde a época, ignorando horário. */
function dateStringToDay(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? NaN : Math.floor(parsed / MS_PER_DAY);
}

/** Dia do calendário local de `date`, em dias desde a época. */
function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;
}

/**
 * Ordena por `expires_at` crescente; itens sem validade ficam ao final.
 * Não altera o array original; a ordenação é estável.
 */
export function sortPantry(items: PantryItem[]): PantryItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aNull = a.item.expires_at == null;
      const bNull = b.item.expires_at == null;
      if (aNull || bNull) {
        if (aNull && bNull) return a.index - b.index;
        return aNull ? 1 : -1;
      }
      const diff = dateStringToDay(a.item.expires_at as string) - dateStringToDay(b.item.expires_at as string);
      return diff !== 0 && !Number.isNaN(diff) ? diff : a.index - b.index;
    })
    .map(({ item }) => item);
}

/**
 * Verdadeiro quando a validade é no máximo 3 dias após `today` (dias de calendário).
 * Itens já vencidos também retornam verdadeiro; sem validade retorna falso.
 */
export function isNearExpiry(expiresAt: string | null, today: Date): boolean {
  if (expiresAt == null) return false;
  const expiryDay = dateStringToDay(expiresAt);
  if (Number.isNaN(expiryDay)) return false;
  return expiryDay - localDay(today) <= NEAR_EXPIRY_DAYS;
}
