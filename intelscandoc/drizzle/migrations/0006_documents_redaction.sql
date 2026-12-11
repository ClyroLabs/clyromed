ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS redacted_paths text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS pii_found jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS redaction text NOT NULL DEFAULT 'nao_aplicada';
COMMENT ON COLUMN public.documents.redacted_paths IS 'Pages with personal data blacked out; only these are sent to the AI';