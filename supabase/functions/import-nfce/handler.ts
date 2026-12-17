// Handler da Edge Function import-nfce com dependências injetáveis (sem imports de Deno/supabase-js).
// Registra a chave de uma NFC-e do RJ já lida pelo app (deduplicação por usuário). A busca do cupom
// e a extração dos itens acontecem no aparelho do usuário, porque a Sefaz do RJ bloqueia IPs de
// servidor. Aqui não há consulta à Sefaz, nem gravação de despensa, nem chamada ao LLM.
import { RJ_UF } from '../_shared/nfce.ts';

export type ErrorCode = 'unauthorized' | 'invalid_qr' | 'other_state' | 'internal_error';

export interface ImportResponse {
  nfce_key: string;
  already_imported: boolean;
}

export interface ImportDeps {
  authenticate(req: Request): Promise<{ id: string } | null>;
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
        return err(400, 'invalid_qr', 'Corpo deve ser um JSON com { nfce_key }');
      }
      const key = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).nfce_key : undefined;
      if (typeof key !== 'string' || !/^\d{44}$/.test(key)) return err(400, 'invalid_qr', 'Chave da NFC-e ausente ou inválida');
      if (key.slice(0, 2) !== RJ_UF) return err(422, 'other_state', 'Só notas do RJ são aceitas nesta versão');

      const { alreadyImported } = await deps.checkAndRecordKey(req, user.id, key);
      const response: ImportResponse = { nfce_key: key, already_imported: alreadyImported };
      return json(200, response);
    } catch (e) {
      console.error(`[import-nfce] erro inesperado: ${e instanceof Error ? e.message : String(e)}`);
      return err(500, 'internal_error', 'Erro interno ao registrar a nota');
    }
  };
}
