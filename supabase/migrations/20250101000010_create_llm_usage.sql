-- FitChef AI: uso do Gemini e alerta por email. Migração aditiva.
-- Requirements: 10.4, 10.7, 10.16, 10.18
--
-- llm_usage_events registra cada chamada ao provedor (dia do provedor, modelo,
-- origem, status HTTP e tokens). llm_usage_alerts evita enviar o mesmo alerta
-- duas vezes no mesmo dia. Só o service_role (Edge Functions) acessa as duas.

CREATE TABLE public.llm_usage_events (
  id                bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at                timestamptz NOT NULL DEFAULT now(),
  provider_day      date        NOT NULL,
  model             text        NOT NULL,
  source            text        NOT NULL CHECK (source IN ('generate', 'substitute', 'admin_test', 'vision')),
  http_status       int,
  prompt_tokens     int,
  completion_tokens int,
  total_tokens      int
);

CREATE INDEX llm_usage_events_day_model_idx
  ON public.llm_usage_events (provider_day, model);

CREATE TABLE public.llm_usage_alerts (
  provider_day date        NOT NULL,
  model        text        NOT NULL,
  kind         text        NOT NULL CHECK (kind IN ('low', 'exhausted')),
  sent_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_day, model, kind)
);

-- RLS ligado e sem políticas: só o service_role (que ignora RLS) acessa.
ALTER TABLE public.llm_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.llm_usage_alerts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.llm_usage_events FROM anon, authenticated;
REVOKE ALL ON public.llm_usage_alerts FROM anon, authenticated;

-- Limite diário por modelo e email de alerta, configuráveis pelo admin.
ALTER TABLE public.llm_settings
  ADD COLUMN IF NOT EXISTS model_daily_limits jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.llm_settings
  ADD COLUMN IF NOT EXISTS alert_email text DEFAULT 'siqdaniel@gmail.com';
