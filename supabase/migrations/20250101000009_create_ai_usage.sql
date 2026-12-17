-- FitChef AI: limite de uso da IA (AI_Quota_Guard). Migração aditiva.
-- Requirements: 8 (limite diário e Cooldown contados no servidor)
--
-- A contagem fica em public.ai_usage, que o usuário só pode ler. Só o
-- service_role (Edge Functions) escreve, pelas funções abaixo.
-- Espelha o modelo puro quotaDecision de _shared/ai-quota.ts.

CREATE TABLE public.ai_usage (
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day          date        NOT NULL,
  calls        int         NOT NULL DEFAULT 0 CHECK (calls >= 0),
  last_call_at timestamptz,
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

-- Sem políticas de INSERT/UPDATE/DELETE: usuários autenticados não escrevem.
CREATE POLICY "Users read own ai usage" ON public.ai_usage
  FOR SELECT USING (auth.uid() = user_id);

-- reserve_ai_call: reserva uma AI_Call de forma atômica.
-- Garante a linha do dia, bloqueia com FOR UPDATE e só então avalia e atualiza,
-- então chamadas concorrentes do mesmo usuário são serializadas.
-- Recusa ('cooldown' ou 'quota_exceeded') não incrementa.
CREATE OR REPLACE FUNCTION public.reserve_ai_call(
  p_user       uuid,
  p_limit      int,
  p_cooldown_s int,
  p_exempt     boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_day       date := (now() at time zone 'America/Sao_Paulo')::date;
  v_resets_at timestamptz := ((v_day + 1)::timestamp at time zone 'America/Sao_Paulo');
  v_row       public.ai_usage%ROWTYPE;
  v_elapsed   numeric;
  v_retry     int;
BEGIN
  INSERT INTO public.ai_usage (user_id, day)
  VALUES (p_user, v_day)
  ON CONFLICT (user_id, day) DO NOTHING;

  SELECT * INTO v_row
  FROM public.ai_usage
  WHERE user_id = p_user AND day = v_day
  FOR UPDATE;

  IF v_row.last_call_at IS NOT NULL THEN
    v_elapsed := extract(epoch FROM (now() - v_row.last_call_at));
    IF v_elapsed < p_cooldown_s THEN
      v_retry := greatest(1, least(p_cooldown_s, ceil(p_cooldown_s - v_elapsed)::int));
      RETURN jsonb_build_object(
        'ok', false,
        'reason', 'cooldown',
        'day', v_day,
        'used', v_row.calls,
        'limit', p_limit,
        'remaining', greatest(0, p_limit - v_row.calls),
        'retry_after_s', v_retry,
        'resets_at', v_resets_at
      );
    END IF;
  END IF;

  IF NOT p_exempt AND v_row.calls >= p_limit THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'quota_exceeded',
      'day', v_day,
      'used', v_row.calls,
      'limit', p_limit,
      'remaining', greatest(0, p_limit - v_row.calls),
      'retry_after_s', NULL,
      'resets_at', v_resets_at
    );
  END IF;

  UPDATE public.ai_usage
  SET calls = calls + 1, last_call_at = now()
  WHERE user_id = p_user AND day = v_day
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'reason', NULL,
    'day', v_day,
    'used', v_row.calls,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_row.calls),
    'retry_after_s', NULL,
    'resets_at', v_resets_at
  );
END;
$$;

-- refund_ai_call: devolve uma AI_Call (llm_unavailable). Não mexe em
-- last_call_at, então o Cooldown continua valendo.
CREATE OR REPLACE FUNCTION public.refund_ai_call(p_user uuid, p_day date)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  UPDATE public.ai_usage
  SET calls = greatest(calls - 1, 0)
  WHERE user_id = p_user AND day = p_day;
$$;

REVOKE ALL ON FUNCTION public.reserve_ai_call(uuid, int, int, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_call(uuid, int, int, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.refund_ai_call(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_ai_call(uuid, date) TO service_role;
