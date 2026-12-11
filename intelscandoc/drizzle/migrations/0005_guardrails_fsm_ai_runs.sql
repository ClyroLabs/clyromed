-- Deterministic FSM guard: mirrors TRANSITIONS in src/lib/workflow.ts
CREATE OR REPLACE FUNCTION public.enforce_status_transition()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
declare ok boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  ok := case old.status::text
    when 'triagem' then new.status::text in ('analise','exigencias','indeferido')
    when 'analise' then new.status::text in ('exigencias','deferido','indeferido')
    when 'exigencias' then new.status::text in ('analise')
    when 'deferido' then new.status::text in ('emitido')
    else false end;
  if not ok then
    raise exception 'Transição de status não permitida: % -> %', old.status, new.status using errcode = '22023';
  end if;
  return new;
end $$;
CREATE TRIGGER trg_enforce_status_transition BEFORE UPDATE OF status ON public.processes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_status_transition();

-- AI run telemetry (logs + metrics for every guarded AI call)
CREATE TABLE public.ai_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.current_tenant(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  correlation_id uuid NOT NULL,
  operation text NOT NULL,
  model text NOT NULL,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  latency_ms integer NOT NULL DEFAULT 0,
  confidence numeric,
  source_hash text,
  guard_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_runs_status_chk CHECK (status IN ('ok','blocked_input','schema_failed','abstained','dlp_redacted','rate_limited','error'))
);
CREATE INDEX ai_runs_user_time ON public.ai_runs (user_id, created_at DESC);
CREATE INDEX ai_runs_tenant_time ON public.ai_runs (tenant_id, created_at DESC);
GRANT SELECT, INSERT ON public.ai_runs TO authenticated;
GRANT ALL ON public.ai_runs TO service_role;
ALTER TABLE public.ai_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "insert own ai runs" ON public.ai_runs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND tenant_id = public.current_tenant());
CREATE POLICY "read own or admin ai runs" ON public.ai_runs FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant() AND (user_id = auth.uid() OR public.has_role(auth.uid(),'admin')));
CREATE TRIGGER trg_ai_runs_immutable BEFORE UPDATE OR DELETE ON public.ai_runs
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();

-- Behavioral rate limit: calls per user in the last minute
CREATE OR REPLACE FUNCTION public.ai_calls_last_minute()
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select count(*)::int from public.ai_runs where user_id = auth.uid() and created_at > now() - interval '1 minute' $$;
GRANT EXECUTE ON FUNCTION public.ai_calls_last_minute() TO authenticated;