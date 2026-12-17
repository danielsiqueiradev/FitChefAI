// Handler da Edge Function import-nfce com dependências injetáveis (sem imports de Deno/supabase-js).
// Lê o QR Code de uma NFC-e do RJ, consulta a Sefaz e devolve os itens para revisão. Não grava despensa
// e não chama o LLM (sem cota de IA).
import { normalizeNfceUnit, parseNfceItems, parseNfceQr } from '../_shared/nfce.ts';
import type { Unit } from '../_shared/recipe-schema.ts';

export type ErrorCode =
  | 'unauthorized'
  | 'invalid_qr'
  | 'other_state'
  | 'sefaz_unavailable'
  | 'no_items'
  | 'internal_error';

export interface ImportItem {
  name: string;
  quantity: number;
  unit: Unit;
}

export interface ImportResponse {
  items: ImportItem[];
  nfce_key: string;
  already_imported: boolean;
}

export interface ImportDeps {
  authenticate(req: Request): Promise<{ id: string } | null>;
  /** Busca o HTML da consulta pública da Sefaz. Falha de rede/timeout/status != 2xx => { ok: false }. */
  fetchCoupon(url: string): Promise<{ ok: true; html: string } | { ok: false }>;
  /** Informa se a chave já foi importada pelo usuário e registra quando for nova. */
  checkAndRecordKey(req: Request, userId: string, key: string): Promise<{ alreadyImported: boolean }>;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

const err = (status: number, code: ErrorCode, message: string) => json(status, { error: { code, message } });

export function createImportHandler(deps: ImportDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    if (req.method !== 'POST') return err(405, 'invalid_qr', 'Use POST');

    try {
      const user = await deps.authenticate(req).catch(() => null);
      if (!user) return err(401, 'unauthorized', 'Sessão inválida ou ausente');

      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return err(400, 'invalid_qr', 'Corpo deve ser um JSON com { qr }');
      }
      const qr = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).qr : undefined;
      if (typeof qr !== 'string' || qr.trim() === '') return err(400, 'invalid_qr', 'QR Code ausente ou inválido');

      const parsed = parseNfceQr(qr);
      if (!parsed.ok) {
        if (parsed.reason === 'other_state') return err(422, 'other_state', 'Só notas do RJ são aceitas nesta versão');
        return err(400, 'invalid_qr', 'QR Code não é de uma NFC-e válida');
      }

      const coupon = await deps.fetchCoupon(parsed.url);
      if (!coupon.ok) return err(502, 'sefaz_unavailable', 'Não foi possível consultar a Sefaz agora. Tente novamente');

      const rawItems = parseNfceItems(coupon.html);
      if (rawItems.length === 0) return err(422, 'no_items', 'Não encontramos itens nesta nota');

      const items: ImportItem[] = rawItems.map((i) => ({
        name: i.description,
        quantity: i.quantity,
        unit: normalizeNfceUnit(i.unit),
      }));

      const { alreadyImported } = await deps.checkAndRecordKey(req, user.id, parsed.key);
      const response: ImportResponse = { items, nfce_key: parsed.key, already_imported: alreadyImported };
      return json(200, response);
    } catch (e) {
      console.error(`[import-nfce] erro inesperado: ${e instanceof Error ? e.message : String(e)}`);
      return err(500, 'internal_error', 'Erro interno ao importar a nota');
    }
  };
}
