// Edge Function import-nfce (Deno). Usa o JWT do usuário (RLS). Não chama o LLM.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { ALLOWED_HOSTS } from '../_shared/nfce.ts';
import { createImportHandler, type ImportDeps } from './handler.ts';

const FETCH_TIMEOUT_MS = 12000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function userClient(req: Request): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
}

function bearer(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '');
  return m ? m[1] : null;
}

// Defesa em profundidade contra SSRF: mesmo vindo de parseNfceQr, a URL é revalidada antes do fetch.
function isAllowedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      ALLOWED_HOSTS.includes(u.hostname.toLowerCase()) &&
      u.port === '' &&
      u.username === '' &&
      u.password === ''
    );
  } catch {
    return false;
  }
}

const deps: ImportDeps = {
  async authenticate(req) {
    const jwt = bearer(req);
    if (!jwt) return null;
    const { data, error } = await userClient(req).auth.getUser(jwt);
    return error || !data.user ? null : { id: data.user.id };
  },

  async fetchCoupon(url) {
    if (!isAllowedUrl(url)) return { ok: false };
    try {
      // redirect: 'error' impede que um redirecionamento leve a um host fora da lista.
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
        redirect: 'error',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return { ok: false };
      return { ok: true, html: await res.text() };
    } catch {
      return { ok: false };
    }
  },

  async checkAndRecordKey(req, userId, key) {
    const client = userClient(req);
    const { data, error } = await client
      .from('nfce_imports')
      .select('nfce_key')
      .eq('user_id', userId)
      .eq('nfce_key', key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return { alreadyImported: true };

    const { error: insertError } = await client
      .from('nfce_imports')
      .upsert({ user_id: userId, nfce_key: key }, { onConflict: 'user_id,nfce_key', ignoreDuplicates: true });
    if (insertError) throw new Error(insertError.message);
    return { alreadyImported: false };
  },
};

Deno.serve(createImportHandler(deps));
