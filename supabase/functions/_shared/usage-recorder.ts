// Registra o uso do LLM e envia alertas de cota por email (Resend). Req. 10.
// Nenhuma falha daqui chega ao chamador: só console.error.
import { alertDecision, alertEmail, providerDay, providerResetAt } from './llm-usage.ts';

export type UsageSource = 'generate' | 'substitute' | 'admin_test' | 'vision';

export interface RecordUsageEvent {
  model: string;
  source: UsageSource;
  status: number | null;
  usage: { prompt: number | null; completion: number | null; total: number | null } | null;
}

export interface UsageRecorder {
  recordUsage(event: RecordUsageEvent): Promise<void>;
}

const DEFAULT_ALERT_EMAIL = 'siqdaniel@gmail.com';
const FROM = 'FitChef AI <onboarding@resend.dev>';

// deno-lint-ignore no-explicit-any
type ServiceClient = any;

export function createUsageRecorder(
  service: ServiceClient,
  getEnv: (name: string) => string | undefined,
  fetchImpl: typeof fetch = fetch,
): UsageRecorder {
  async function run(e: RecordUsageEvent): Promise<void> {
    const now = new Date();
    const day = providerDay(now);

    const ins = await service.from('llm_usage_events').insert({
      provider_day: day,
      model: e.model,
      source: e.source,
      http_status: e.status,
      prompt_tokens: e.usage?.prompt ?? null,
      completion_tokens: e.usage?.completion ?? null,
      total_tokens: e.usage?.total ?? null,
    });
    if (ins.error) throw new Error(`insert usage: ${ins.error.message}`);

    const settings = await service
      .from('llm_settings')
      .select('model_daily_limits, alert_email')
      .eq('id', 1)
      .maybeSingle();
    if (settings.error) throw new Error(`read settings: ${settings.error.message}`);
    const limits = (settings.data?.model_daily_limits ?? {}) as Record<string, number>;
    const limit = typeof limits[e.model] === 'number' ? limits[e.model] : null;

    const cnt = await service
      .from('llm_usage_events')
      .select('*', { count: 'exact', head: true })
      .eq('provider_day', day)
      .eq('model', e.model);
    if (cnt.error) throw new Error(`count usage: ${cnt.error.message}`);
    const used = (cnt.count as number | null) ?? 0;

    const alerts = await service
      .from('llm_usage_alerts')
      .select('kind')
      .eq('provider_day', day)
      .eq('model', e.model);
    if (alerts.error) throw new Error(`read alerts: ${alerts.error.message}`);
    const sent = new Set<'low' | 'exhausted'>(
      ((alerts.data ?? []) as { kind: 'low' | 'exhausted' }[]).map((r) => r.kind),
    );

    const decision = alertDecision({ used, limit, status: e.status, sent });
    if (!decision) return;

    const apiKey = getEnv('RESEND_API_KEY');
    if (!apiKey) return; // Req. 10.12: sem chave, não registra nem envia.

    // Inserção atômica: só quem inserir a linha envia o email (Req. 10.16).
    const claim = await service
      .from('llm_usage_alerts')
      .upsert(
        { provider_day: day, model: e.model, kind: decision },
        { onConflict: 'provider_day,model,kind', ignoreDuplicates: true },
      )
      .select();
    if (claim.error) throw new Error(`claim alert: ${claim.error.message}`);
    if (!claim.data || claim.data.length === 0) return;

    const release = async () => {
      const del = await service
        .from('llm_usage_alerts')
        .delete()
        .eq('provider_day', day)
        .eq('model', e.model)
        .eq('kind', decision);
      if (del.error) console.error('usage-recorder: falha ao desfazer alerta', del.error.message);
    };

    try {
      const mail = alertEmail(decision, e.model, used, limit, providerResetAt(now));
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM,
          to: settings.data?.alert_email || DEFAULT_ALERT_EMAIL,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        }),
      });
      if (!res.ok) {
        console.error('usage-recorder: Resend respondeu', res.status);
        await release();
      }
    } catch (err) {
      console.error('usage-recorder: falha ao enviar email', (err as Error).message);
      await release();
    }
  }

  return {
    async recordUsage(e) {
      try {
        await run(e);
      } catch (err) {
        console.error('usage-recorder:', (err as Error).message);
      }
    },
  };
}

/** Executa em segundo plano quando há EdgeRuntime; senão apenas dispara. */
export const waitUntil = (p: Promise<unknown>): void => {
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
  else void p;
};
