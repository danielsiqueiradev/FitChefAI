// Edge Function admin-llm-config (Deno).
// O JWT identifica o usuário; app_admins e llm_settings são acessados com o service_role,
// que só existe no servidor (SUPABASE_SERVICE_ROLE_KEY é injetada pelo Supabase).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { testLlmConnection, type LlmSettingsRow } from '../_shared/llm-settings.ts';
import type { UsageEvent } from '../_shared/llm-usage.ts';
import { createAdminHandler } from './handler.ts';

const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(
  createAdminHandler({
    async authenticate(req) {
      const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '');
      if (!m) return null;
      const { data, error } = await service.auth.getUser(m[1]);
      return error || !data.user ? null : { id: data.user.id };
    },

    async isAdmin(userId) {
      const { data, error } = await service.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle();
      if (error) throw new Error(error.message);
      return !!data;
    },

    async loadSettings() {
      const { data, error } = await service
        .from('llm_settings')
        .select('api_key, api_url, model, fallback_models, updated_at, model_daily_limits, alert_email')
        .eq('id', 1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as LlmSettingsRow | null) ?? null;
    },

    async saveSettings(row, userId) {
      const { error } = await service.from('llm_settings').upsert({
        id: 1,
        api_key: row.api_key,
        api_url: row.api_url,
        model: row.model,
        fallback_models: row.fallback_models ?? [],
        updated_at: new Date().toISOString(),
        updated_by: userId,
      });
      if (error) throw new Error(error.message);
    },

    async clearSettings() {
      const { error } = await service.from('llm_settings').delete().eq('id', 1);
      if (error) throw new Error(error.message);
    },

    async loadUsageEvents(day) {
      const { data, error } = await service
        .from('llm_usage_events')
        .select('provider_day, model, source, http_status, prompt_tokens, completion_tokens, total_tokens')
        .eq('provider_day', day);
      if (error) throw new Error(error.message);
      return (data ?? []) as UsageEvent[];
    },

    async loadRecentUsageEvents(sinceDay) {
      const { data, error } = await service
        .from('llm_usage_events')
        .select('provider_day, model, source, http_status, prompt_tokens, completion_tokens, total_tokens')
        .gte('provider_day', sinceDay);
      if (error) throw new Error(error.message);
      return (data ?? []) as UsageEvent[];
    },

    async saveModelLimits(limits) {
      const { error } = await service
        .from('llm_settings')
        .upsert({ id: 1, model_daily_limits: limits, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    },

    async saveAlertEmail(email) {
      const { error } = await service
        .from('llm_settings')
        .upsert({ id: 1, alert_email: email, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    },

    env: Deno.env,
    testLlm: (config) => testLlmConnection(config),
  }),
);
