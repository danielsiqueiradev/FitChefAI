import { normalizeNfceUnit, parseNfceItems, parseNfceQr } from '../../supabase/functions/_shared/nfce';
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

/**
 * Importa uma NFC-e do RJ a partir do texto do QR Code.
 *
 * A leitura do cupom é feita AQUI, no aparelho do usuário (IP residencial), porque a Sefaz do
 * RJ bloqueia o acesso vindo de servidores/datacenter. O QR é validado localmente, o cupom é
 * baixado do site da Sefaz e os itens são extraídos no cliente. Só a chave vai ao servidor, que
 * cuida da deduplicação (sem gravar despensa e sem usar cota de IA).
 */
export async function importNfce(qr: string): Promise<ImportNfceResult> {
  const parsed = parseNfceQr(qr);
  if (!parsed.ok) {
    return parsed.reason === 'other_state'
      ? { ok: false, code: 'other_state', message: 'Só notas do RJ são aceitas nesta versão.' }
      : { ok: false, code: 'invalid_qr', message: 'QR Code não é de uma NFC-e do RJ.' };
  }

  // Baixa o cupom direto do aparelho. A Sefaz aceita IP residencial, não o do servidor.
  let html: string;
  try {
    const res = await fetch(parsed.url, {
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { ok: false, code: 'sefaz_unavailable', message: 'A Sefaz não respondeu. Tente de novo.' };
    html = await res.text();
  } catch {
    return { ok: false, code: 'sefaz_unavailable', message: 'Não foi possível consultar a Sefaz agora. Verifique a internet e tente de novo.' };
  }

  const rawItems = parseNfceItems(html);
  if (rawItems.length === 0) return { ok: false, code: 'no_items', message: 'Não encontramos itens nesta nota. Confira o cupom e tente de novo.' };
  const items: ReviewItem[] = rawItems.map((i) => ({ name: i.description, quantity: i.quantity, unit: normalizeNfceUnit(i.unit) }));

  // O servidor só confere e registra a chave (deduplicação por usuário).
  let alreadyImported = false;
  const { data, error } = await supabase.functions.invoke('import-nfce', { body: { nfce_key: parsed.key } });
  if (error) {
    const extracted = await extractErrorCode(error);
    // Falha na dedup não impede a revisão: seguimos com os itens, sem marcar "já importada".
    if (extracted.code === 'unauthorized') return { ok: false, ...extracted };
  } else if (data?.already_imported === true) {
    alreadyImported = true;
  }

  return { ok: true, items, nfceKey: parsed.key, alreadyImported };
}
