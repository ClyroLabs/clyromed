-- Team roles count as staff
CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select exists (select 1 from public.user_roles where user_id = _user_id and role in ('analista','admin','cartorio','caixa','gestor_empresa','operador_empresa','tecnico','juridico','fiscal','atendimento')) $$;

-- Can this user serve a given service area? Admins/analysts/managers serve all areas.
CREATE OR REPLACE FUNCTION public.can_serve_area(_user_id uuid, _area text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select exists (select 1 from public.user_roles where user_id = _user_id and (
  role in ('admin','analista','gestor_empresa') or role::text = _area)) $$;
GRANT EXECUTE ON FUNCTION public.can_serve_area(uuid, text) TO authenticated;

-- SLA tracks on processes
ALTER TABLE public.processes ADD COLUMN IF NOT EXISTS sla_track text NOT NULL DEFAULT 'auto';
ALTER TABLE public.processes ADD CONSTRAINT processes_sla_track_chk CHECK (sla_track IN ('auto','humano'));
ALTER TABLE public.processes ADD COLUMN IF NOT EXISTS review_reason text;
ALTER TABLE public.processes ADD COLUMN IF NOT EXISTS review_area text;
ALTER TABLE public.processes ADD CONSTRAINT processes_review_area_chk CHECK (review_area IS NULL OR review_area IN ('tecnico','juridico','fiscal','atendimento'));

CREATE OR REPLACE FUNCTION public.set_stage_deadline()
returns trigger language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- a stage move by staff resolves the human review and returns to the automated track
    new.sla_track := 'auto'; new.review_reason := null; new.review_area := null;
    update public.human_reviews set status = 'resolvida', resolved_at = now() where process_id = new.id and status = 'aberta';
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.sla_track is distinct from old.sla_track then
    new.stage_started_at := now();
    if new.status in ('indeferido','emitido') then
      new.stage_deadline := null;
    elsif new.sla_track = 'humano' then
      select days into d from public.stage_slas where tenant_id = new.tenant_id and status = new.status;
      new.stage_deadline := now() + make_interval(days => least(3, coalesce(d, 3)));
    else
      new.stage_deadline := now() + interval '30 minutes';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Human reviews
CREATE TABLE public.human_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.current_tenant(),
  process_id uuid NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  reason text NOT NULL,
  detail text,
  area text NOT NULL CHECK (area IN ('tecnico','juridico','fiscal','atendimento')),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_analise','resolvida')),
  assigned_to uuid,
  due_at timestamptz NOT NULL DEFAULT now() + interval '3 days',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.human_reviews TO authenticated;
GRANT ALL ON public.human_reviews TO service_role;
ALTER TABLE public.human_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read reviews" ON public.human_reviews FOR SELECT TO authenticated USING (
  tenant_id = public.current_tenant() and (public.can_serve_area(auth.uid(), area)
  or exists (select 1 from public.processes p where p.id = process_id and p.created_by = auth.uid())));
CREATE POLICY "open reviews" ON public.human_reviews FOR INSERT TO authenticated WITH CHECK (
  tenant_id = public.current_tenant() and exists (select 1 from public.processes p where p.id = process_id
  and (p.created_by = auth.uid() or public.is_staff(auth.uid()))));
CREATE POLICY "serve reviews" ON public.human_reviews FOR UPDATE TO authenticated USING (
  tenant_id = public.current_tenant() and public.can_serve_area(auth.uid(), area));

-- Automated track over 30 minutes -> human review (called when staff/clients open panels)
CREATE OR REPLACE FUNCTION public.escalate_overdue_auto()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare r record; n int := 0;
begin
  for r in select id, tenant_id from public.processes
    where tenant_id = public.current_tenant() and sla_track = 'auto' and stage_deadline < now()
      and status not in ('indeferido','emitido')
  loop
    update public.processes set sla_track = 'humano', review_reason = 'prazo_ia_excedido', review_area = 'tecnico' where id = r.id;
    insert into public.human_reviews (tenant_id, process_id, reason, detail, area, created_by)
      values (r.tenant_id, r.id, 'prazo_ia_excedido', 'A trilha automática passou de 30 minutos.', 'tecnico', null);
    insert into public.process_events (process_id, event_type, payload)
      values (r.id, 'enviado_revisao_humana', jsonb_build_object('motivo','prazo_ia_excedido','area','tecnico'));
    n := n + 1;
  end loop;
  return n;
end $$;
GRANT EXECUTE ON FUNCTION public.escalate_overdue_auto() TO authenticated;

-- Assistant conversations
CREATE TABLE public.chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.current_tenant(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT 'Nova conversa',
  status text NOT NULL DEFAULT 'bot' CHECK (status IN ('bot','aguardando_humano','em_atendimento','encerrado')),
  area text CHECK (area IS NULL OR area IN ('tecnico','juridico','fiscal','atendimento')),
  handoff_reason text,
  due_at timestamptz,
  assigned_to uuid,
  unresolved_count int NOT NULL DEFAULT 0,
  process_id uuid REFERENCES public.processes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_threads TO authenticated;
GRANT ALL ON public.chat_threads TO service_role;
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads threads" ON public.chat_threads FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "team reads threads" ON public.chat_threads FOR SELECT TO authenticated USING (
  tenant_id = public.current_tenant() and status <> 'bot' and area is not null and public.can_serve_area(auth.uid(), area));
CREATE POLICY "owner creates threads" ON public.chat_threads FOR INSERT TO authenticated WITH CHECK (
  user_id = auth.uid() and tenant_id = public.current_tenant() and status = 'bot');
CREATE POLICY "owner deletes threads" ON public.chat_threads FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "team updates threads" ON public.chat_threads FOR UPDATE TO authenticated USING (
  tenant_id = public.current_tenant() and area is not null and public.can_serve_area(auth.uid(), area))
  WITH CHECK (tenant_id = public.current_tenant() and public.is_staff(auth.uid()));

CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('cliente','ia','atendente','sistema')),
  author_id uuid DEFAULT auth.uid(),
  content text NOT NULL,
  confidence numeric,
  sources jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_thread_idx ON public.chat_messages(thread_id, created_at);
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read messages" ON public.chat_messages FOR SELECT TO authenticated USING (
  exists (select 1 from public.chat_threads t where t.id = thread_id));
CREATE POLICY "client writes" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (
  author = 'cliente' and author_id = auth.uid() and exists (select 1 from public.chat_threads t where t.id = thread_id and t.user_id = auth.uid()));
CREATE POLICY "team writes" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (
  author = 'atendente' and author_id = auth.uid() and exists (select 1 from public.chat_threads t where t.id = thread_id
  and t.area is not null and public.can_serve_area(auth.uid(), t.area)));