// Edge Function import-nfce (Deno). Usa o JWT do usuário (RLS). Não chama o LLM nem a Sefaz.
// Só deduplica a chave da NFC-e: a leitura do cupom acontece no aparelho do usuário.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { createImportHandler, type ImportDeps } from './handler.ts';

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

const deps: ImportDeps = {
  async authenticate(req) {
    const jwt = bearer(req);
    if (!jwt) return null;
    const { data, error } = await userClient(req).auth.getUser(jwt);
    return error || !data.user ? null : { id: data.user.id };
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
