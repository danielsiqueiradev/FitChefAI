// Uso do Gemini e alerta por email: funções puras (sem I/O). Req. 10.

export const LOW_QUOTA_RATIO = 0.1;

export interface UsageEvent {
  provider_day: string;
  model: string;
  source: string;
  http_status: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
}

export interface ModelUsage {
  model: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  limit: number | null;
  remaining: number | null;
  remainingPct: number | null;
}

const LA = 'America/Los_Angeles';

function laParts(d: Date): { y: number; m: number; d: number; h: number; min: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') % 24, min: get('minute') };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Dia do provedor (YYYY-MM-DD no fuso America/Los_Angeles). */
export function providerDay(now: Date): string {
  const p = laParts(now);
  return `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}`;
}

/** Próxima meia-noite de Los Angeles, estritamente depois de `now`. */
export function providerResetAt(now: Date): Date {
  const p = laParts(now);
  // Meia-noite LA do dia seguinte é 07:00 ou 08:00 UTC, conforme o horário de verão.
  for (const offset of [7, 8]) {
    const cand = new Date(Date.UTC(p.y, p.m - 1, p.d + 1, offset, 0, 0));
    const c = laParts(cand);
    if (c.h === 0 && c.min === 0 && cand.getTime() > now.getTime()) return cand;
  }
  return new Date(now.getTime() + 24 * 3600 * 1000);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Lê tokens do formato OpenAI (`usage`) ou do Gemini (`usageMetadata`). Ausente vira null. */
export function readUsage(body: unknown): {
  prompt: number | null;
  completion: number | null;
  total: number | null;
} {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const u = b.usage && typeof b.usage === 'object' ? (b.usage as Record<string, unknown>) : null;
  const g =
    b.usageMetadata && typeof b.usageMetadata === 'object'
      ? (b.usageMetadata as Record<string, unknown>)
      : null;
  return {
    prompt: num(u?.prompt_tokens) ?? num(g?.promptTokenCount),
    completion: num(u?.completion_tokens) ?? num(g?.candidatesTokenCount),
    total: num(u?.total_tokens) ?? num(g?.totalTokenCount),
  };
}

export function summarizeUsage(
  events: UsageEvent[],
  limits: Record<string, number>,
  day: string,
): ModelUsage[] {
  const map = new Map<string, ModelUsage>();
  for (const e of events) {
    if (e.provider_day !== day) continue;
    let m = map.get(e.model);
    if (!m) {
      m = {
        model: e.model,
        requests: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        limit: null,
        remaining: null,
        remainingPct: null,
      };
      map.set(e.model, m);
    }
    m.requests += 1;
    m.promptTokens += e.prompt_tokens ?? 0;
    m.completionTokens += e.completion_tokens ?? 0;
    m.totalTokens += e.total_tokens ?? 0;
  }
  const out = [...map.values()];
  for (const m of out) {
    const limit = Object.prototype.hasOwnProperty.call(limits, m.model) ? limits[m.model] : null;
    m.limit = limit ?? null;
    if (m.limit == null) {
      m.remaining = null;
      m.remainingPct = null;
    } else {
      m.remaining = Math.max(0, m.limit - m.requests);
      m.remainingPct = m.remaining / m.limit;
    }
  }
  return out.sort((a, b) => b.requests - a.requests || (a.model < b.model ? -1 : a.model > b.model ? 1 : 0));
}

export function validateDailyLimit(
  v: unknown,
): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1_000_000) {
    return { ok: true, value: v };
  }
  return { ok: false, error: 'O limite diário deve ser um número inteiro entre 1 e 1.000.000.' };
}

export function alertDecision(u: {
  used: number;
  limit: number | null;
  status: number | null;
  sent: Set<'low' | 'exhausted'>;
}): 'low' | 'exhausted' | null {
  if (u.status === 429 && !u.sent.has('exhausted')) return 'exhausted';
  if (u.limit != null && u.limit - u.used <= LOW_QUOTA_RATIO * u.limit && !u.sent.has('low')) {
    return 'low';
  }
  return null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function alertEmail(
  kind: 'low' | 'exhausted',
  model: string,
  used: number,
  limit: number | null,
  resetAt: Date,
): { subject: string; text: string; html: string } {
  const resetStr = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(resetAt);

  const subject =
    kind === 'exhausted'
      ? `FitChef AI: cota do Gemini esgotada (${model})`
      : `FitChef AI: cota do Gemini quase no fim (${model})`;

  const lines: string[] = [];
  lines.push(
    kind === 'exhausted'
      ? `O Gemini recusou chamadas do modelo ${model} por falta de cota.`
      : `A cota diária do modelo ${model} está acabando.`,
  );
  if (limit != null) {
    const remaining = Math.max(0, limit - used);
    const pct = limit > 0 ? Math.round((remaining / limit) * 100) : 0;
    lines.push(`Uso hoje: ${used} de ${limit} requisições.`);
    lines.push(`Restante: ${pct}%.`);
  } else {
    lines.push(`Uso hoje: ${used} requisições (limite não configurado).`);
  }
  lines.push(`A cota renova em ${resetStr} (horário de Brasília).`);

  const text = lines.join('\n');
  const html = `<div>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div>`;
  return { subject, text, html };
}
