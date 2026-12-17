// Importação de NFC-e do RJ: validação do QR Code e leitura dos itens da consulta da Sefaz.
// Lógica pura (sem I/O), compatível com Deno e Vitest.

import type { Unit } from './recipe-schema.ts';

// Hosts da Sefaz do RJ que podem aparecer no QR do cupom (inclui os antigos).
export const ALLOWED_HOSTS = [
  'consultadfe.fazenda.rj.gov.br',
  'www4.fazenda.rj.gov.br',
  'www.fazenda.rj.gov.br',
  'fazenda.rj.gov.br',
];
// Host atual da consulta. Os antigos (ex.: www4) saíram do ar, então a consulta sempre
// usa este, mantendo a mesma chave e os mesmos parâmetros do QR.
export const QUERY_HOST = 'consultadfe.fazenda.rj.gov.br';
export const RJ_UF = '33';

const QR_PATH_SUFFIX = '/consultanfce/qrcode';

export type NfceQrResult =
  | { ok: true; url: string; key: string }
  | { ok: false; reason: 'invalid_qr' | 'other_state' };

export type NfceItem = { description: string; quantity: number; unit: string };

const INVALID: NfceQrResult = { ok: false, reason: 'invalid_qr' };

// Valida o QR e reconstrói a URL a partir das partes validadas (nunca usa a string crua),
// mantendo o fetch posterior preso ao host da Sefaz do RJ. O cupom impresso usa http; a URL
// reconstruída sempre usa https, então a consulta sai segura mesmo com o QR em http.
export function parseNfceQr(raw: string): NfceQrResult {
  if (typeof raw !== 'string') return INVALID;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return INVALID;
  }
  // O QR da nota costuma vir em http; aceitamos http e https e forçamos https na saída.
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return INVALID;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.includes(host)) return INVALID;
  if (parsed.username !== '' || parsed.password !== '') return INVALID;
  if (!parsed.pathname.toLowerCase().endsWith(QR_PATH_SUFFIX)) return INVALID;

  const p = parsed.searchParams.get('p');
  if (p === null) return INVALID;
  const key = p.split('|')[0];
  if (!/^\d{44}$/.test(key)) return INVALID;
  if (key.slice(0, 2) !== RJ_UF) return { ok: false, reason: 'other_state' };

  return {
    ok: true,
    // Consulta sempre pelo host atual, mesmo que o QR aponte para um host antigo.
    url: `https://${QUERY_HOST}/consultaNFCe/QRCode?p=${encodeURIComponent(p)}`,
    key,
  };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)));
}

function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function parseDecimal(s: string): number {
  // "1.234,56" -> 1234.56; "1,5" -> 1.5; "2.5" -> 2.5
  const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return Number(t);
}

// ATENÇÃO: o layout do HTML da Sefaz é externo e pode mudar. Este parser é tolerante e
// deve ser refinado com páginas reais. Se nada casar, devolve [] (o serviço responde no_items).
export function parseNfceItems(html: string): NfceItem[] {
  if (typeof html !== 'string' || html.length === 0) return [];

  // Cada item começa em um elemento de título (class "txtTit") ou numa linha <tr> de item.
  const titleRe = /<[a-z0-9]+[^>]*class\s*=\s*["'][^"']*\btxtTit\b[^"']*["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/gi;
  const starts: { index: number; end: number; description: string }[] = [];
  for (const m of html.matchAll(titleRe)) {
    const description = stripTags(m[1]);
    if (description) starts.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, description });
  }

  const items: NfceItem[] = [];
  for (let i = 0; i < starts.length; i++) {
    const segment = html.slice(starts[i].end, i + 1 < starts.length ? starts[i + 1].index : html.length);
    const text = stripTags(segment);
    const qty = /Qtde\.?\s*(?:total\s+de\s+itens)?\s*:?\s*(\d+(?:[.,]\d+)*)/i.exec(text);
    if (!qty) continue;
    const quantity = parseDecimal(qty[1]);
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const un = /\bUN\s*:\s*([^\s:]+)/i.exec(text);
    items.push({ description: starts[i].description, quantity, unit: un ? un[1] : '' });
  }
  return items;
}

function foldToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
}

const UNIT_MAP: Record<string, Unit> = {
  KG: 'kg',
  G: 'g',
  GR: 'g',
  GRAMA: 'g',
  L: 'l',
  LT: 'l',
  LITRO: 'l',
  ML: 'ml',
  UN: 'un',
  UND: 'un',
  UNID: 'un',
  PC: 'un',
  DZ: 'un',
  CX: 'un',
  PCT: 'un',
};

export function normalizeNfceUnit(raw: string): Unit {
  if (typeof raw !== 'string') return 'un';
  return UNIT_MAP[foldToken(raw)] ?? 'un';
}
