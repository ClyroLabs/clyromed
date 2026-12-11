-- ═══════════════════════════════════════════════════════════════
-- CLYRO MED — Etapa 5 (Trilha 1, A4): jobs de exportação do portal
-- Arquivo: supabase/migrations/20261210_etapa5_data_export_jobs.sql
-- Data: 11/12/2026. NÃO aplicado no Supabase live — só o arquivo
-- existe (aplicar pelo painel, ver supabase/APLICAR.md § Etapa 5).
-- Pré-requisito: schema da Etapa 3 + migração da Etapa 4 aplicadas.
--
-- POST /api/v1/data-portal/export cria uma linha aqui (status
-- `queued`) e devolve o job_id persistido; GET /export/{job_id}
-- devolve o status real. O worker que gera o arquivo (CSV/JSON/FHIR
-- a partir da view anonymized_health_stats, k >= 5) atualiza
-- status → processing → done (+ storage_path no bucket
-- clinical-documents) ou failed (+ error). Sem worker, o job fica
-- `queued` — e é isso que a API responde, sem fingir que o arquivo
-- existe.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.data_export_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  format TEXT NOT NULL CHECK (format IN ('csv', 'json', 'fhir')),
  region TEXT,
  k_anonymity INTEGER NOT NULL DEFAULT 5 CHECK (k_anonymity >= 5),
  epsilon NUMERIC NOT NULL DEFAULT 1.0,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'done', 'failed')),
  storage_path TEXT,
  error TEXT,
  requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_status
  ON public.data_export_jobs (status, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.data_export_jobs TO authenticated;
GRANT ALL ON public.data_export_jobs TO service_role;
ALTER TABLE public.data_export_jobs ENABLE ROW LEVEL SECURITY;

-- Quem pediu lê o próprio job; ADMIN lê todos. (O worker usa service
-- role e contorna o RLS; a API faz o enforcement por JWT.)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                 AND tablename = 'data_export_jobs'
                 AND policyname = 'export_jobs_own_read') THEN
    CREATE POLICY export_jobs_own_read ON public.data_export_jobs
      FOR SELECT TO authenticated USING (
        requested_by = auth.uid()
        OR public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                 AND tablename = 'data_export_jobs'
                 AND policyname = 'export_jobs_own_insert') THEN
    CREATE POLICY export_jobs_own_insert ON public.data_export_jobs
      FOR INSERT TO authenticated WITH CHECK (requested_by = auth.uid());
  END IF;
END $$;

-- Verificação (SQL Editor, só leitura):
-- select table_name from information_schema.tables where table_schema = 'public'
--   and table_name = 'data_export_jobs'; -- esperado: 1 linha
-- select * from data_export_jobs limit 5; -- esperado: 0 linhas (banco vazio)
