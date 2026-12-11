ALTER TABLE public.chat_threads ADD COLUMN close_reason text;
ALTER TABLE public.chat_threads ADD COLUMN closed_at timestamptz;
ALTER TABLE public.chat_threads ADD COLUMN closed_by uuid;
ALTER TABLE public.chat_threads ADD COLUMN closed_by_name text;
COMMENT ON COLUMN public.chat_threads.close_reason IS 'Latest closure reason; each closure is also preserved as an immutable system message.';
CREATE OR REPLACE FUNCTION public.record_chat_closure() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_name text;
BEGIN
  IF NEW.status = 'encerrado' AND OLD.status <> 'encerrado' THEN
    IF auth.uid() IS NULL OR NEW.tenant_id <> public.current_tenant() OR NOT public.can_serve_area(auth.uid(), OLD.area) THEN
      RAISE EXCEPTION 'Sem permissão para encerrar este atendimento' USING ERRCODE = '42501';
    END IF;
    IF NEW.close_reason IS NULL OR length(btrim(NEW.close_reason)) = 0 OR length(btrim(NEW.close_reason)) > 2000 THEN
      RAISE EXCEPTION 'Informe o motivo do encerramento (até 2000 caracteres)' USING ERRCODE = '22023';
    END IF;
    SELECT nullif(btrim(full_name), '') INTO actor_name FROM public.profiles WHERE id = auth.uid();
    NEW.close_reason := btrim(NEW.close_reason);
    NEW.closed_at := now(); NEW.closed_by := auth.uid(); NEW.closed_by_name := coalesce(actor_name, 'Equipe de atendimento');
    NEW.updated_at := now();
    INSERT INTO public.chat_messages(thread_id, author, author_id, content) VALUES (NEW.id, 'sistema', auth.uid(), 'Atendimento encerrado por ' || NEW.closed_by_name || '. Motivo: ' || NEW.close_reason);
  ELSIF NEW.status = 'encerrado' THEN
    NEW.close_reason := OLD.close_reason; NEW.closed_at := OLD.closed_at; NEW.closed_by := OLD.closed_by; NEW.closed_by_name := OLD.closed_by_name;
  ELSE
    NEW.close_reason := NULL; NEW.closed_at := NULL; NEW.closed_by := NULL; NEW.closed_by_name := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_record_chat_closure BEFORE UPDATE ON public.chat_threads FOR EACH ROW EXECUTE FUNCTION public.record_chat_closure();