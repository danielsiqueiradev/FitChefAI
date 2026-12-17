// Modelo de referência puro (sem I/O) da função SQL reserve_ai_call.
import { isNearExpiryItem } from './prompt.ts';

export const AI_DAILY_LIMIT = 20;
export const AI_COOLDOWN_S = 10;
export const PROMPT_PANTRY_CAP = 80;

export type QuotaState = { calls: number; lastCallAt: number | null };

export type QuotaDecision =
  | { ok: true; state: QuotaState }
  | { ok: false; reason: 'quota_exceeded' | 'cooldown'; retryAfterS?: number };

export function quotaDecision(
  state: QuotaState,
  now: number,
  opts: { limit: number; cooldownS: number; exempt: boolean },
): QuotaDecision {
  if (state.lastCallAt != null) {
    const elapsed = now - state.lastCallAt;
    if (elapsed < opts.cooldownS * 1000) {
      const raw = Math.ceil((opts.cooldownS * 1000 - elapsed) / 1000);
      const retryAfterS = Math.min(Math.max(raw, 1), Math.max(opts.cooldownS, 1));
      return { ok: false, reason: 'cooldown', retryAfterS };
    }
  }
  if (!opts.exempt && state.calls >= opts.limit) {
    return { ok: false, reason: 'quota_exceeded' };
  }
  return { ok: true, state: { calls: state.calls + 1, lastCallAt: now } };
}

export function refund(state: QuotaState): QuotaState {
  return { calls: Math.max(0, state.calls - 1), lastCallAt: state.lastCallAt };
}

/** Dia 'YYYY-MM-DD' no fuso America/Sao_Paulo. */
export function quotaDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function byExpiry<T extends { expires_at: string | null }>(a: T, b: T): number {
  if (a.expires_at == null && b.expires_at == null) return 0;
  if (a.expires_at == null) return 1;
  if (b.expires_at == null) return -1;
  return a.expires_at < b.expires_at ? -1 : a.expires_at > b.expires_at ? 1 : 0;
}

export function capPantryForPrompt<T extends { expires_at: string | null }>(
  items: T[],
  today: Date,
  cap: number = PROMPT_PANTRY_CAP,
): T[] {
  const near = items.filter((i) => isNearExpiryItem(i.expires_at, today)).sort(byExpiry);
  const others = items.filter((i) => !isNearExpiryItem(i.expires_at, today)).sort(byExpiry);
  return [...near, ...others].slice(0, Math.max(0, cap));
}

export function remainingLabel(used: number, limit: number): string {
  const remaining = Math.max(0, limit - used);
  return `${remaining} de ${limit} gerações hoje`;
}
