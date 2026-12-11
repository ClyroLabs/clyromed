ALTER TABLE public.process_events ADD COLUMN IF NOT EXISTS ip text;
CREATE OR REPLACE FUNCTION public.set_event_ip()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE h json;
BEGIN
  BEGIN
    h := nullif(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN others THEN h := NULL;
  END;
  IF h IS NOT NULL THEN
    NEW.ip := coalesce(nullif(split_part(h->>'x-forwarded-for', ',', 1), ''), h->>'cf-connecting-ip', h->>'x-real-ip');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_aa_event_ip ON public.process_events;
CREATE TRIGGER trg_aa_event_ip BEFORE INSERT ON public.process_events FOR EACH ROW EXECUTE FUNCTION public.set_event_ip();