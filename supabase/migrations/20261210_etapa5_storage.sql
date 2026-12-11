-- ═══════════════════════════════════════════════════════════════
-- CLYRO MED — Etapa 5 (Trilha 2, B1): buckets do Storage
-- Arquivo: supabase/migrations/20261210_etapa5_storage.sql
-- Data: 11/12/2026. NÃO aplicado no Supabase live — só o arquivo
-- existe (aplicar pelo painel, ver supabase/APLICAR.md § Etapa 5).
-- Pré-requisito: schema da Etapa 3 + migração da Etapa 4 aplicadas
-- (as políticas abaixo usam public.has_role e
-- public.can_access_patient, criados na Etapa 4).
--
-- Buckets (privados — public = false; acesso só por URL assinada):
--   avatars             — foto de perfil: <user_id>/avatar.<ext>
--                          e selfie de liveness: <user_id>/liveness/<id>.jpg
--   clinical-documents  — originais: <patient_uuid>/original/<doc_id>/<nome>
--                          redigidos: <patient_uuid>/redacted/<doc_id>.<ext>
--                          (patient_uuid = users.id do paciente, ver
--                          supabase/schema.sql: patients.patient_uuid PK
--                          referencia users(id)).
-- Nenhum bucket público expõe dado sensível. A URL pública nunca é
-- persistida: users.avatar_url guarda o CAMINHO no bucket
-- ("avatars/<user_id>/avatar.jpg") e o cliente resolve uma URL
-- assinada (1 h) em GET /api/v1/storage/avatar-url.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1. Buckets ────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', false, 5242880,
   ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('clinical-documents', 'clinical-documents', false, 20971520,
   ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
          'text/plain', 'text/markdown', 'text/csv'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ─── 2. Políticas de Storage (storage.objects) ────────────────
-- Convenção de caminho: o 1º segmento é sempre o dono
-- (user_id no avatars; patient_uuid no clinical-documents).
-- storage.foldername(name)[1] devolve esse segmento como texto.
-- O RLS de storage.objects já vem ligado no Supabase; as políticas
-- abaixo são o enforcement. ADMIN = papel ADMIN em public.users
-- (public.has_role, Etapa 4). Médico lê os documentos dos seus
-- pacientes via public.can_access_patient (Etapa 4: consulta
-- IN_PROGRESS/COMPLETED ou cuidador). O cast para UUID é guardado
-- por regex para não quebrar com nomes fora do padrão.

DO $$
BEGIN
  -- avatars: dono lê o próprio; ADMIN lê todos.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'avatars_select_own') THEN
    CREATE POLICY avatars_select_own ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'avatars' AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR public.has_role(auth.uid(), 'admin')));
  END IF;

  -- avatars: dono escreve/atualiza/remove o próprio; ADMIN tudo.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'avatars_write_own') THEN
    CREATE POLICY avatars_write_own ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'avatars' AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR public.has_role(auth.uid(), 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'avatars_update_own') THEN
    CREATE POLICY avatars_update_own ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'avatars' AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR public.has_role(auth.uid(), 'admin')))
      WITH CHECK (bucket_id = 'avatars' AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR public.has_role(auth.uid(), 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'avatars_delete_own') THEN
    CREATE POLICY avatars_delete_own ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'avatars' AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR public.has_role(auth.uid(), 'admin')));
  END IF;

  -- clinical-documents: dono/médico do paciente/cuidador/ADMIN leem.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'clinical_docs_storage_read') THEN
    CREATE POLICY clinical_docs_storage_read ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'clinical-documents' AND (
        public.has_role(auth.uid(), 'admin')
        OR ((storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
            AND public.can_access_patient(auth.uid(), ((storage.foldername(name))[1])::uuid))));
  END IF;

  -- clinical-documents: só quem pode acessar o paciente envia.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage'
                 AND tablename = 'objects' AND policyname = 'clinical_docs_storage_write') THEN
    CREATE POLICY clinical_docs_storage_write ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'clinical-documents' AND (
        public.has_role(auth.uid(), 'admin')
        OR ((storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
            AND public.can_access_patient(auth.uid(), ((storage.foldername(name))[1])::uuid))));
  END IF;

  -- clinical-documents: sem UPDATE/DELETE direto pelo cliente — o
  -- original é imutável no fluxo da API (substituição = novo upload
  -- com novo doc_id; exclusão lógica via clinical_documents, não
  -- via Storage). Não criar políticas UPDATE/DELETE aqui é intencional.
END $$;
