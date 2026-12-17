import { supabase } from './supabase';
import { isNetworkError } from './network-error';

export interface ReviewItem {
  name: string;
  quantity: number;
  unit: string;
}

export type NfceErrorCode =
  | 'invalid_qr'
  | 'other_state'
  | 'sefaz_unavailable'
  | 'no_items'
  | 'unauthorized'
  | 'network'
  | 'unknown';

export type ImportNfceResult =
  | { ok: true; items: ReviewItem[]; nfceKey: string; alreadyImported: boolean }
  | { ok: false; code: NfceErrorCode; message: string };

const KNOWN_CODES: NfceErrorCode[] = ['invalid_qr', 'other_state', 'sefaz_unavailable', 'no_items', 'unauthorized', 'network'];

async function extractErrorCode(error: unknown): Promise<{ code: NfceErrorCode; message: string }> {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof (context as Response).json === 'function') {
    try {
      const body = await (context as Response).json();
      const code = body?.error?.code;
      if (KNOWN_CODES.includes(code)) return { code, message: body.error.message ?? message };
    } catch {
      // corpo não é JSON; cai no padrão
    }
  }
  if (!context && isNetworkError(error)) return { code: 'network', message };
  return { code: 'unknown', message };
}

function toReviewItems(raw: unknown): ReviewItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((i): i is { name: string; quantity?: unknown; unit?: unknown } => !!i && typeof (i as { name?: unknown }).name === 'string')
    .map((i) => ({
      name: i.name,
      quantity: typeof i.quantity === 'number' && Number.isFinite(i.quantity) ? i.quantity : 1,
      unit: typeof i.unit === 'string' ? i.unit : 'un',
    }));
}

/** Importa uma NFC-e (RJ) a partir do texto do QR Code. Não consome a cota de IA. */
export async function importNfce(qr: string): Promise<ImportNfceResult> {
  const { data, error } = await supabase.functions.invoke('import-nfce', { body: { qr } });
  if (error) return { ok: false, ...(await extractErrorCode(error)) };
  if (data?.error?.code) {
    const code = KNOWN_CODES.includes(data.error.code) ? (data.error.code as NfceErrorCode) : 'unknown';
    return { ok: false, code, message: data.error.message ?? '' };
  }
  return {
    ok: true,
    items: toReviewItems(data?.items),
    nfceKey: typeof data?.nfce_key === 'string' ? data.nfce_key : '',
    alreadyImported: data?.already_imported === true,
  };
}
