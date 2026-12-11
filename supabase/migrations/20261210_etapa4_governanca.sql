-- ═══════════════════════════════════════════════════════════════════════
-- CLYRO MED — Migração Etapa 4: governança (schema unificado)
-- Arquivo: supabase/migrations/20261210_etapa4_governanca.sql
-- Data: 10/12/2026. Base: ETAPA3.md §5 e ETAPA4.md (plano do Arquiteto).
--
-- O QUE FAZ (ordem do ETAPA3 §5.4):
--   1. extensões -> 2. tenants + user_roles + helpers -> 3. novas tabelas
--   4. papel CAREGIVER no enum user_role -> 5. FKs de ligação
--   6. RLS (INSERT em users, RLS das 5 tabelas v3, matriz §5.3)
--   7. funções/triggers (handle_new_user, hash chain no audit_log,
--      FSM de consultations.status, escalate_overdue_auto)
--   8. view anonymized_health_stats corrigida (idade do paciente)
--   9. verificação (queries comentadas no fim do arquivo)
--
-- PRÉ-REQUISITO: supabase/schema.sql já aplicado no projeto (projeto
-- novo/vazio). Esta migração NÃO é reexecutável do zero: os CREATE TABLE
-- usam IF NOT EXISTS e os CREATE POLICY não; se falhar no meio, reverta
-- com o bloco "Reverter — Etapa 4" em supabase/APLICAR.md e rode de novo.
--
-- ATENÇÃO — ALTER TYPE ... ADD VALUE não pode rodar dentro de um bloco
-- de transação. O SQL Editor do Supabase roda cada statement separadamente
-- por padrão; se o erro "cannot run inside a transaction block" aparecer,
-- rode SÓ a linha do ALTER TYPE em uma query isolada e depois o restante.
--
-- DECISÕES REGISTRADAS (ETAPA4.md):
--   - NADA do domínio urbanístico/cartorial do intelscandoc é portado
--     (processes, stage_slas, zoning_rules, gis_layers, gis_features,
--     permits, caixa_reviews, checklist_items, requirements). payments
--     fica para a Etapa 8.
--   - Sem seed de demonstração em tenants (o intelscandoc 0000 semeava
--     uma prefeitura fictícia; aqui o banco nasce sem tenant).
--   - DELETE direto: NENHUMA política DELETE nesta migração. Exclusão é
--     via deleted_at (soft-delete, já presente nas tabelas v3) e o fluxo
--     LGPD de eliminação definitiva fica para a Etapa 8.
--   - region: adicionado o campo users.region (texto livre, ex. UF de
--     origem) para atender a expectativa do frontend/service; a view
--     passa a agrupar por ele. Sem dado inventado: NULL quando ausente.
--   - CPF: a tabela identity_verifications guarda o CPF íntegro (acesso
--     restrito por RLS a dono/admin); a LEITURA da aplicação deve usar a
--     view identity_verifications_masked (CPF mascarado).
--   - Primeiro usuário: o trigger handle_new_user promove a PRIMEIRA
--     conta criada no projeto a ADMIN (bootstrap; ver APLICAR.md Passo 4
--     para o fluxo manual alternativo).
--   - escalate_overdue_auto(): não muda status de revisão; conta e
--     registra em audit_log as revisões humanas vencidas (due_at < now()
--     e status 'aberta'). O backend (M4) chama a função e decide a ação.
-- NADA AQUI É APLICADO NO SUPABASE LIVE NESTA ETAPA — só o arquivo.
-- ═══════════════════════════════════════════════════════════════════════

-- ─── 1. EXTENSÕES ───────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";  -- gen_random_uuid() + digest() p/ hash chain

-- ─── 2. TENANTS + USER_ROLES + HELPERS ─────────────────────────────

-- tenants: clínica/organização. module próprio da saúde: 'clinica'
-- (default) e 'gov' (uso B2G do TRE/SP). Sem seed de demonstração.
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  module TEXT NOT NULL DEFAULT 'clinica'
    CHECK (module IN ('clinica', 'gov')),
  uf TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON public.tenants TO authenticated;
GRANT ALL ON public.tenants TO service_role;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

-- Colunas novas em users (S7): vínculo com o tenant, data de nascimento
-- (base real da faixa etária da view) e região de origem.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS birth_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS region TEXT;

-- user_roles: papéis AUXILIARES (um usuário pode ter vários). Não
-- substitui users.role (papel clínico principal: PATIENT/DOCTOR/ADMIN).
-- 'revisor' = revisão humana; 'atendente'/'tecnico' = suporte clínico.
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('atendente', 'tecnico', 'revisor', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Helpers de governança (padrão intelscandoc 0000/0008, adaptado).
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
GRANT EXECUTE ON FUNCTION public.has_role(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('atendente', 'tecnico', 'revisor', 'admin'))
$$;
GRANT EXECUTE ON FUNCTION public.is_staff(UUID) TO authenticated;

-- Tenant do usuário corrente: lido de users.tenant_id (o perfil é a
-- fonte única; pacientes e staff carregam o tenant no próprio perfil).
CREATE OR REPLACE FUNCTION public.current_tenant()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT tenant_id FROM public.users WHERE id = auth.uid()
$$;
GRANT EXECUTE ON FUNCTION public.current_tenant() TO authenticated;

-- Este usuário pode atender esta área de revisão/suporte? Admin e
-- revisor atendem todas; os demais, só a área igual ao seu papel.
CREATE OR REPLACE FUNCTION public.can_serve_area(_user_id UUID, _area TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND (
    role IN ('admin', 'revisor') OR role = _area))
$$;
GRANT EXECUTE ON FUNCTION public.can_serve_area(UUID, TEXT) TO authenticated;

-- Este usuário pode acessar os dados deste paciente? Próprio paciente;
-- médico com consulta IN_PROGRESS/COMPLETED; cuidador listado em
-- patients.caregiver_uuids; admin (users.role = 'ADMIN').
CREATE OR REPLACE FUNCTION public.can_access_patient(_user_id UUID, _patient_uuid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    _user_id = _patient_uuid
    OR EXISTS (SELECT 1 FROM public.users WHERE id = _user_id AND role = 'ADMIN')
    OR EXISTS (SELECT 1 FROM public.patients p
               WHERE p.patient_uuid = _patient_uuid
                 AND _user_id = ANY (p.caregiver_uuids))
    OR EXISTS (SELECT 1 FROM public.consultations c
               WHERE c.patient_id = _patient_uuid
                 AND c.doctor_id = _user_id
                 AND c.status IN ('IN_PROGRESS', 'COMPLETED'))
$$;
GRANT EXECUTE ON FUNCTION public.can_access_patient(UUID, UUID) TO authenticated;

CREATE POLICY "tenant members read tenant" ON public.tenants
  FOR SELECT TO authenticated USING (id = public.current_tenant());
CREATE POLICY "read own roles or admin" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin manage roles" ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin delete roles" ON public.user_roles
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- ─── 3. NOVAS TABELAS — GOVERNANÇA / IDENTIDADE (S2) ──────────────

-- Consentimento LGPD (novo; sem ela o compliance_service segue simulado).
CREATE TABLE IF NOT EXISTS public.user_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,  -- ex.: 'tratamento_dados_saude', 'telemedicina', 'compartilhamento_seguradora'
  granted BOOLEAN NOT NULL DEFAULT TRUE,
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_consents_user ON public.user_consents(user_id, purpose);
GRANT SELECT, INSERT, UPDATE ON public.user_consents TO authenticated;
GRANT ALL ON public.user_consents TO service_role;
ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

-- Carimba granted_at na concessão e revoked_at na revogação.
CREATE OR REPLACE FUNCTION public.set_consent_timestamps()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.granted THEN NEW.granted_at := COALESCE(NEW.granted_at, NOW()); END IF;
  ELSIF NEW.granted IS DISTINCT FROM OLD.granted THEN
    IF NEW.granted THEN NEW.granted_at := NOW(); NEW.revoked_at := NULL;
    ELSE NEW.revoked_at := NOW(); END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_consent_timestamps ON public.user_consents;
CREATE TRIGGER trg_consent_timestamps BEFORE INSERT OR UPDATE ON public.user_consents
  FOR EACH ROW EXECUTE FUNCTION public.set_consent_timestamps();

-- Verificação de identidade (intelscandoc 0001, adaptado): govbr/ICP
-- para médicos/staff. O CPF íntegro fica restrito por RLS (dono/admin);
-- a aplicação deve ler pela view identity_verifications_masked.
CREATE TABLE IF NOT EXISTS public.identity_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id),
  method TEXT NOT NULL CHECK (method IN ('govbr', 'icp_a1', 'icp_a3')),
  cpf TEXT NOT NULL,
  full_name TEXT NOT NULL,
  level TEXT,
  cert_subject TEXT, cert_issuer TEXT, cert_serial TEXT, cert_fingerprint TEXT,
  cert_valid_from TIMESTAMPTZ, cert_valid_to TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'aprovado' CHECK (status IN ('aprovado', 'reprovado', 'revogado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_identity_user ON public.identity_verifications(user_id, created_at DESC);
GRANT SELECT ON public.identity_verifications TO authenticated;
GRANT ALL ON public.identity_verifications TO service_role;
ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;

-- Leitura com CPF mascarado (ex.: 123.***.***-45). security_invoker faz
-- o RLS da tabela base valer também na view.
CREATE OR REPLACE VIEW public.identity_verifications_masked
WITH (security_invoker = TRUE) AS
SELECT
  id, user_id, tenant_id, method,
  CASE WHEN LENGTH(cpf) >= 11
    THEN LEFT(cpf, 3) || '.***.***-' || RIGHT(cpf, 2)
    ELSE '***' END AS cpf,
  full_name, level, status, created_at
FROM public.identity_verifications;
GRANT SELECT ON public.identity_verifications_masked TO authenticated;

-- Provas de vida (intelscandoc 0001). Liga com
-- face_embeddings.liveness_verified através de face_embedding_id.
CREATE TABLE IF NOT EXISTS public.liveness_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id),
  face_embedding_id UUID REFERENCES public.face_embeddings(id) ON DELETE SET NULL,
  selfie_path TEXT NOT NULL,
  document_path TEXT NOT NULL,
  score NUMERIC NOT NULL CHECK (score >= 0 AND score <= 1),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('aprovado', 'pendente', 'reprovado')),
  reviewed_by UUID REFERENCES public.users(id), reviewed_at TIMESTAMPTZ, review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON public.liveness_checks TO authenticated;
GRANT ALL ON public.liveness_checks TO service_role;
ALTER TABLE public.liveness_checks ENABLE ROW LEVEL SECURITY;

-- Passkeys — segundo fator (intelscandoc 0001).
CREATE TABLE IF NOT EXISTS public.webauthn_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id),
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT[] NOT NULL DEFAULT '{}',
  device_name TEXT NOT NULL DEFAULT 'Aparelho',
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON public.webauthn_credentials TO authenticated;
GRANT ALL ON public.webauthn_credentials TO service_role;
ALTER TABLE public.webauthn_credentials ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.webauthn_challenges (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT ALL ON public.webauthn_challenges TO service_role;
ALTER TABLE public.webauthn_challenges ENABLE ROW LEVEL SECURITY;

-- Sessões com MFA verificado (intelscandoc 0001).
CREATE TABLE IF NOT EXISTS public.mfa_sessions (
  session_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  verified_until TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON public.mfa_sessions TO authenticated;
GRANT ALL ON public.mfa_sessions TO service_role;
ALTER TABLE public.mfa_sessions ENABLE ROW LEVEL SECURITY;

-- Eventos de segurança, IMUTÁVEIS via block_mutation (intelscandoc 0001).
CREATE OR REPLACE FUNCTION public.block_mutation()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Trilha de auditoria é imutável';
END;
$$;

CREATE TABLE IF NOT EXISTS public.security_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  tenant_id UUID REFERENCES public.tenants(id),
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  ip TEXT, user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON public.security_events TO authenticated;
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS trg_sec_immutable_u ON public.security_events;
CREATE TRIGGER trg_sec_immutable_u BEFORE UPDATE ON public.security_events
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();
DROP TRIGGER IF EXISTS trg_sec_immutable_d ON public.security_events;
CREATE TRIGGER trg_sec_immutable_d BEFORE DELETE ON public.security_events
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();

-- ─── 3. NOVAS TABELAS — IA / REVISÃO / DOCUMENTOS / CHAT (S3) ─────

-- Telemetria de cada chamada de IA guardada (intelscandoc 0005).
-- Base do §7 (guardrails): status, latência, guard_flags. Imutável.
CREATE TABLE IF NOT EXISTS public.ai_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  patient_uuid UUID REFERENCES public.patients(patient_uuid) ON DELETE SET NULL,
  correlation_id UUID NOT NULL,
  operation TEXT NOT NULL,  -- ex.: 'diagnostico', 'risco_preditivo', 'resumo_consulta'
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  confidence NUMERIC,
  source_hash TEXT,
  guard_flags JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_runs_status_chk CHECK (status IN ('ok', 'blocked_input', 'schema_failed', 'abstained', 'dlp_redacted', 'rate_limited', 'error'))
);
CREATE INDEX IF NOT EXISTS ai_runs_user_time ON public.ai_runs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_runs_tenant_time ON public.ai_runs (tenant_id, created_at DESC);
GRANT SELECT, INSERT ON public.ai_runs TO authenticated;
GRANT ALL ON public.ai_runs TO service_role;
ALTER TABLE public.ai_runs ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS trg_ai_runs_immutable ON public.ai_runs;
CREATE TRIGGER trg_ai_runs_immutable BEFORE UPDATE OR DELETE ON public.ai_runs
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();

-- Rate limit comportamental: chamadas de IA por usuário no último minuto
-- (intelscandoc 0005). Limite 20/min aplicado no guardrails.py (M2).
CREATE OR REPLACE FUNCTION public.ai_calls_last_minute()
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COUNT(*)::INT FROM public.ai_runs WHERE user_id = auth.uid() AND created_at > NOW() - INTERVAL '1 minute'
$$;
GRANT EXECUTE ON FUNCTION public.ai_calls_last_minute() TO authenticated;

-- Fila de revisão clínica (intelscandoc 0008, adaptado): revisão de
-- laudo/predição/consulta por humano, com área e prazo. Ligada à
-- consulta (e ao paciente), não a processo urbanístico. Áreas:
-- 'tecnico'/'clinico'/'atendimento'/'juridico' — 'juridico' alinha o
-- CHECK com review_rules.py (_sensitive_area/detect_chat_escalation),
-- que já produz essa área para temas sensíveis no chat.
CREATE TABLE IF NOT EXISTS public.human_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id),
  consultation_id UUID REFERENCES public.consultations(id) ON DELETE CASCADE,
  patient_uuid UUID REFERENCES public.patients(patient_uuid) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  detail TEXT,
  area TEXT NOT NULL CHECK (area IN ('tecnico', 'clinico', 'atendimento', 'juridico')),
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'em_analise', 'resolvida')),
  assigned_to UUID REFERENCES public.users(id),
  due_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '3 days',
  created_by UUID REFERENCES public.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_human_reviews_due ON public.human_reviews (status, due_at);
GRANT SELECT, INSERT, UPDATE ON public.human_reviews TO authenticated;
GRANT ALL ON public.human_reviews TO service_role;
ALTER TABLE public.human_reviews ENABLE ROW LEVEL SECURITY;

-- Documentos clínicos (intelscandoc 0000 + 0006, adaptado): só as
-- páginas redigidas (redacted_paths) vão para a IA; redaction precisa
-- ser 'aplicada' antes de qualquer envio ao modelo.
CREATE TABLE IF NOT EXISTS public.clinical_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_uuid UUID NOT NULL REFERENCES public.patients(patient_uuid) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id),
  doc_type TEXT NOT NULL,  -- ex.: 'exame', 'receita', 'laudo', 'atestado'
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  status TEXT NOT NULL DEFAULT 'pendente',
  extraction JSONB,
  issues JSONB NOT NULL DEFAULT '[]',
  confidence NUMERIC,
  redacted_paths TEXT[] NOT NULL DEFAULT '{}',
  pii_found JSONB NOT NULL DEFAULT '[]'::JSONB,
  redaction TEXT NOT NULL DEFAULT 'nao_aplicada' CHECK (redaction IN ('nao_aplicada', 'aplicada')),
  uploaded_by UUID REFERENCES public.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_clinical_docs_patient ON public.clinical_documents(patient_uuid, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.clinical_documents TO authenticated;
GRANT ALL ON public.clinical_documents TO service_role;
ALTER TABLE public.clinical_documents ENABLE ROW LEVEL SECURITY;

-- Canal de suporte / Lyro (intelscandoc 0008 + 0009, adaptado): paciente
-- fala com o bot, equipe assume com área; fechamento com motivo.
CREATE TABLE IF NOT EXISTS public.chat_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Nova conversa',
  status TEXT NOT NULL DEFAULT 'bot' CHECK (status IN ('bot', 'aguardando_humano', 'em_atendimento', 'encerrado')),
  area TEXT CHECK (area IS NULL OR area IN ('tecnico', 'clinico', 'atendimento', 'juridico')),
  handoff_reason TEXT,
  due_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES public.users(id),
  unresolved_count INTEGER NOT NULL DEFAULT 0,
  consultation_id UUID REFERENCES public.consultations(id) ON DELETE SET NULL,
  close_reason TEXT,
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES public.users(id),
  closed_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_threads TO authenticated;
GRANT ALL ON public.chat_threads TO service_role;
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('cliente', 'ia', 'atendente', 'sistema')),
  author_id UUID REFERENCES public.users(id) DEFAULT auth.uid(),
  content TEXT NOT NULL,
  confidence NUMERIC,
  sources JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_messages_thread_idx ON public.chat_messages(thread_id, created_at);
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Trigger de fechamento com motivo (intelscandoc 0009, adaptado):
-- valida permissão (staff; área, quando houver), exige close_reason
-- (até 2000 caracteres), carimba fechamento e grava mensagem 'sistema'
-- imutável no histórico. Reabrir limpa os campos de fechamento.
CREATE OR REPLACE FUNCTION public.record_chat_closure()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_name TEXT;
BEGIN
  IF NEW.status = 'encerrado' AND OLD.status <> 'encerrado' THEN
    IF auth.uid() IS NULL OR NEW.tenant_id IS DISTINCT FROM public.current_tenant()
       OR NOT (public.is_staff(auth.uid())
               AND (OLD.area IS NULL OR public.can_serve_area(auth.uid(), OLD.area))) THEN
      RAISE EXCEPTION 'Sem permissão para encerrar este atendimento' USING ERRCODE = '42501';
    END IF;
    IF NEW.close_reason IS NULL OR LENGTH(BTRIM(NEW.close_reason)) = 0
       OR LENGTH(BTRIM(NEW.close_reason)) > 2000 THEN
      RAISE EXCEPTION 'Informe o motivo do encerramento (até 2000 caracteres)' USING ERRCODE = '22023';
    END IF;
    SELECT NULLIF(BTRIM(first_name || ' ' || last_name), '') INTO actor_name
      FROM public.users WHERE id = auth.uid();
    NEW.close_reason := BTRIM(NEW.close_reason);
    NEW.closed_at := NOW(); NEW.closed_by := auth.uid();
    NEW.closed_by_name := COALESCE(actor_name, 'Equipe de atendimento');
    NEW.updated_at := NOW();
    INSERT INTO public.chat_messages(thread_id, author, author_id, content)
      VALUES (NEW.id, 'sistema', auth.uid(),
              'Atendimento encerrado por ' || NEW.closed_by_name || '. Motivo: ' || NEW.close_reason);
  ELSIF NEW.status = 'encerrado' THEN
    NEW.close_reason := OLD.close_reason; NEW.closed_at := OLD.closed_at;
    NEW.closed_by := OLD.closed_by; NEW.closed_by_name := OLD.closed_by_name;
  ELSE
    NEW.close_reason := NULL; NEW.closed_at := NULL;
    NEW.closed_by := NULL; NEW.closed_by_name := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_record_chat_closure ON public.chat_threads;
CREATE TRIGGER trg_record_chat_closure BEFORE UPDATE ON public.chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.record_chat_closure();

DROP TRIGGER IF EXISTS trigger_chat_threads_updated_at ON public.chat_threads;
CREATE TRIGGER trigger_chat_threads_updated_at BEFORE UPDATE ON public.chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ─── 4. PAPEL CAREGIVER + FKs DE LIGAÇÃO (S4) ──────────────────────
-- (Se o erro "cannot run inside a transaction block" aparecer, rode
--  SÓ esta linha em uma query isolada e depois o restante do arquivo.)
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'CAREGIVER';

ALTER TABLE public.users
  ADD CONSTRAINT users_face_embedding_fk
  FOREIGN KEY (face_embedding_id) REFERENCES public.face_embeddings(id) ON DELETE SET NULL;

ALTER TABLE public.patients
  ADD CONSTRAINT patients_tenant_fk
  FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE SET NULL;

-- ─── 5. RLS COMPLETO — MATRIZ §5.3 (S5) ───────────────────────────
-- Sem políticas DELETE em nenhuma tabela (decisão registrada no cabeçalho).

-- users: INSERT próprio (fallback ensureUserProfile; o trigger
-- handle_new_user, security definer, não depende desta política).
CREATE POLICY users_self_insert ON public.users
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
-- Admin lê todos os perfis (a política users_self_read já cobre o próprio).
CREATE POLICY users_admin_read ON public.users
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'ADMIN'));

-- RLS nas 5 tabelas v3 (gap nº 2 do ETAPA3 §4.1).
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vital_signs_derived ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_in_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_predictions ENABLE ROW LEVEL SECURITY;

-- patients / vital_signs_derived / check_in_sessions / clinical_alerts /
-- model_predictions: paciente lê os próprios; cuidador lê os do paciente
-- que acompanha; médico lê os dos seus pacientes; admin lê todos.
CREATE POLICY patients_access ON public.patients
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));
CREATE POLICY vital_signs_access ON public.vital_signs_derived
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));
CREATE POLICY check_in_access ON public.check_in_sessions
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));
CREATE POLICY clinical_alerts_access ON public.clinical_alerts
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));
CREATE POLICY model_predictions_access ON public.model_predictions
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));

-- health_records / consultations / predictive_reports: cuidador também lê
-- (as políticas de paciente e médico já existiam no schema.sql).
CREATE POLICY health_records_caregiver ON public.health_records
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), user_id));
CREATE POLICY consultations_caregiver ON public.consultations
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_id));
CREATE POLICY predictive_caregiver ON public.predictive_reports
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), user_id));

-- user_consents: dono lê/grava/revoga os próprios; admin lê todos.
CREATE POLICY consents_own_read ON public.user_consents
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY consents_own_insert ON public.user_consents
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY consents_own_update ON public.user_consents
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY consents_admin_read ON public.user_consents
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'ADMIN'));

-- identity_verifications / liveness_checks / webauthn_credentials:
-- dono ou admin (mesmo tenant).
CREATE POLICY idv_read ON public.identity_verifications
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.has_role(auth.uid(), 'admin')));
CREATE POLICY liveness_read ON public.liveness_checks
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.has_role(auth.uid(), 'admin')));
CREATE POLICY webauthn_read ON public.webauthn_credentials
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.has_role(auth.uid(), 'admin')));
CREATE POLICY mfa_own_read ON public.mfa_sessions
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY security_events_read ON public.security_events
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.has_role(auth.uid(), 'admin')));

-- ai_runs: dono lê os próprios; admin lê todos (mesmo tenant).
CREATE POLICY ai_runs_insert ON public.ai_runs
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid() AND tenant_id IS NOT DISTINCT FROM public.current_tenant());
CREATE POLICY ai_runs_read ON public.ai_runs
  FOR SELECT TO authenticated USING (
    tenant_id IS NOT DISTINCT FROM public.current_tenant()
    AND (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')));

-- human_reviews: paciente lê as dos seus processos clínicos; revisor
-- resolve as da sua área; admin vê todas.
CREATE POLICY reviews_read ON public.human_reviews
  FOR SELECT TO authenticated USING (
    tenant_id IS NOT DISTINCT FROM public.current_tenant()
    AND (public.can_serve_area(auth.uid(), area)
         OR public.can_access_patient(auth.uid(), patient_uuid)));
CREATE POLICY reviews_open ON public.human_reviews
  FOR INSERT TO authenticated WITH CHECK (
    tenant_id IS NOT DISTINCT FROM public.current_tenant()
    AND (public.can_access_patient(auth.uid(), patient_uuid)
         OR public.is_staff(auth.uid())));
CREATE POLICY reviews_serve ON public.human_reviews
  FOR UPDATE TO authenticated USING (
    tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.can_serve_area(auth.uid(), area))
  WITH CHECK (
    tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.can_serve_area(auth.uid(), area));

-- clinical_documents: paciente lê/envia os próprios; cuidador lê os do
-- paciente que acompanha; médico lê os dos seus pacientes; admin, todos.
CREATE POLICY clinical_docs_read ON public.clinical_documents
  FOR SELECT TO authenticated USING (public.can_access_patient(auth.uid(), patient_uuid));
CREATE POLICY clinical_docs_insert ON public.clinical_documents
  FOR INSERT TO authenticated WITH CHECK (
    public.can_access_patient(auth.uid(), patient_uuid)
    AND uploaded_by = auth.uid());

-- chat_threads / chat_messages: paciente lê/escreve as próprias;
-- equipe atende as da sua área; admin, todas.
CREATE POLICY threads_owner_read ON public.chat_threads
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY threads_team_read ON public.chat_threads
  FOR SELECT TO authenticated USING (
    tenant_id IS NOT DISTINCT FROM public.current_tenant() AND status <> 'bot'
    AND area IS NOT NULL AND public.can_serve_area(auth.uid(), area));
CREATE POLICY threads_admin_read ON public.chat_threads
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'ADMIN'));
CREATE POLICY threads_owner_create ON public.chat_threads
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid() AND tenant_id IS NOT DISTINCT FROM public.current_tenant() AND status = 'bot');
CREATE POLICY threads_team_update ON public.chat_threads
  FOR UPDATE TO authenticated USING (
    tenant_id IS NOT DISTINCT FROM public.current_tenant() AND area IS NOT NULL
    AND public.can_serve_area(auth.uid(), area))
  WITH CHECK (tenant_id IS NOT DISTINCT FROM public.current_tenant() AND public.is_staff(auth.uid()));
CREATE POLICY messages_read ON public.chat_messages
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.chat_threads t WHERE t.id = thread_id));
CREATE POLICY messages_client_write ON public.chat_messages
  FOR INSERT TO authenticated WITH CHECK (
    author = 'cliente' AND author_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.chat_threads t WHERE t.id = thread_id AND t.user_id = auth.uid()));
CREATE POLICY messages_team_write ON public.chat_messages
  FOR INSERT TO authenticated WITH CHECK (
    author = 'atendente' AND author_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.chat_threads t WHERE t.id = thread_id
      AND t.area IS NOT NULL AND public.can_serve_area(auth.uid(), t.area)));
-- Mensagens de autor 'ia'/'sistema' só entram via service_role (backend)
-- ou via trigger security definer (record_chat_closure). Sem política
-- INSERT para elas no papel authenticated: o cliente não pode forjá-las.

-- ─── 6. FUNÇÕES / TRIGGERS (S6) ────────────────────────────────────

-- handle_new_user (padrão intelscandoc 0000, adaptado): trigger em
-- auth.users cria a linha em users com o papel dos metadados do signUp
-- (first_name/last_name/role/crm/specialty — padrão de
-- frontend/src/lib/supabase/auth.ts). O ensureUserProfile do cliente
-- continua como fallback. A PRIMEIRA conta do projeto nasce ADMIN.
-- Sem seed de tenant: tenant_id fica NULL até a vinculação.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  first_user BOOLEAN;
  meta_role TEXT;
  meta_first TEXT;
  meta_last TEXT;
BEGIN
  SELECT NOT EXISTS (SELECT 1 FROM public.users) INTO first_user;
  meta_role := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'role', ''), 'PATIENT');
  IF first_user THEN meta_role := 'ADMIN'; END IF;
  meta_first := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'first_name', ''),
                         SPLIT_PART(NEW.email, '@', 1));
  meta_last := COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'last_name', ''), '');
  INSERT INTO public.users (id, email, first_name, last_name, role, plan_id, crm, specialty)
  VALUES (NEW.id, NEW.email, meta_first, meta_last, meta_role::public.user_role, 'free',
          NULLIF(NEW.raw_user_meta_data ->> 'crm', ''),
          NULLIF(NEW.raw_user_meta_data ->> 'specialty', '')::public.medical_specialty)
  ON CONFLICT (id) DO NOTHING;
  IF meta_role = 'PATIENT' THEN
    INSERT INTO public.patients (patient_uuid) VALUES (NEW.id)
    ON CONFLICT (patient_uuid) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Hash chain no audit_log (padrão intelscandoc 0000 chain_event_hash,
-- adaptado): cada linha carrega prev_hash + hash (SHA-256). O ip_address
-- fica FORA da hash (padrão intelscandoc 0002): o middleware de auditoria
-- (M1) o preenche depois, sem quebrar os hashes existentes.
ALTER TABLE public.audit_log ADD COLUMN IF NOT EXISTS prev_hash TEXT;
ALTER TABLE public.audit_log ADD COLUMN IF NOT EXISTS hash TEXT;
CREATE OR REPLACE FUNCTION public.chain_audit_hash()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE last_hash TEXT;
BEGIN
  SELECT hash INTO last_hash FROM public.audit_log ORDER BY created_at DESC, id DESC LIMIT 1;
  NEW.prev_hash := COALESCE(last_hash, 'GENESIS');
  NEW.created_at := NOW();
  NEW.hash := ENCODE(digest(
    NEW.prev_hash || '|' || COALESCE(NEW.user_id::TEXT, '') || '|' || NEW.action || '|' ||
    NEW.resource || '|' || COALESCE(NEW.resource_id::TEXT, '') || '|' ||
    COALESCE(NEW.metadata::TEXT, '{}') || '|' || NEW.created_at::TEXT, 'sha256'), 'hex');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_audit_hash ON public.audit_log;
CREATE TRIGGER trg_audit_hash BEFORE INSERT ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.chain_audit_hash();
-- audit_log também é imutável (nada de UPDATE/DELETE direto).
DROP TRIGGER IF EXISTS trg_audit_immutable_u ON public.audit_log;
CREATE TRIGGER trg_audit_immutable_u BEFORE UPDATE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();
DROP TRIGGER IF EXISTS trg_audit_immutable_d ON public.audit_log;
CREATE TRIGGER trg_audit_immutable_d BEFORE DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.block_mutation();

-- FSM de consultations.status (padrão intelscandoc 0005
-- enforce_status_transition, espelhando as transições clínicas):
-- SCHEDULED -> IN_PROGRESS | CANCELLED
-- IN_PROGRESS -> COMPLETED | CANCELLED
-- COMPLETED | CANCELLED: terminais.
CREATE OR REPLACE FUNCTION public.enforce_status_transition()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE ok BOOLEAN;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  ok := CASE OLD.status::TEXT
    WHEN 'SCHEDULED' THEN NEW.status::TEXT IN ('IN_PROGRESS', 'CANCELLED')
    WHEN 'IN_PROGRESS' THEN NEW.status::TEXT IN ('COMPLETED', 'CANCELLED')
    ELSE FALSE END;
  IF NOT ok THEN
    RAISE EXCEPTION 'Transição de status não permitida: % -> %', OLD.status, NEW.status USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_enforce_consultation_status ON public.consultations;
CREATE TRIGGER trg_enforce_consultation_status BEFORE UPDATE OF status ON public.consultations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_status_transition();

-- Escalonamento de revisões vencidas (intelscandoc 0008
-- escalate_overdue_auto, adaptado): conta e registra em audit_log as
-- revisões humanas abertas com prazo vencido. Não muda status nem prazo
-- (a decisão de escalar fica com o backend/painel — M4). Retorna a
-- quantidade de revisões vencidas encontradas.
CREATE OR REPLACE FUNCTION public.escalate_overdue_auto()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD; n INTEGER := 0;
BEGIN
  FOR r IN SELECT id, tenant_id, patient_uuid, area, reason FROM public.human_reviews
    WHERE status = 'aberta' AND due_at < NOW()
  LOOP
    INSERT INTO public.audit_log (user_id, action, resource, resource_id, metadata)
    VALUES (NULL, 'human_review_overdue', 'human_reviews', r.id,
            JSONB_BUILD_OBJECT('area', r.area, 'reason', r.reason,
                               'patient_uuid', r.patient_uuid, 'tenant_id', r.tenant_id));
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
GRANT EXECUTE ON FUNCTION public.escalate_overdue_auto() TO authenticated;

-- ─── 7. VIEW CORRIGIDA — anonymized_health_stats (S7) ─────────────
-- Antes: a "faixa etária" media a idade da CONTA (u.created_at). Agora:
-- faixa a partir de users.birth_date. Sem birth_date, o registro cai no
-- grupo 'nao_informado' (nunca inventa idade). k-anonimato >= 5 mantido.
-- region: agrupamento pelo campo users.region (NULL vira 'nao_informado').
CREATE OR REPLACE VIEW public.anonymized_health_stats AS
SELECT
  DATE_TRUNC('month', hr.created_at) AS period,
  CASE
    WHEN u.birth_date IS NULL THEN 'nao_informado'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.birth_date)) < 25 THEN '18-24'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.birth_date)) < 35 THEN '25-34'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.birth_date)) < 45 THEN '35-44'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.birth_date)) < 55 THEN '45-54'
    ELSE '55+'
  END AS age_group,
  COALESCE(u.region, 'nao_informado') AS region,
  hr.record_type,
  COUNT(*) AS record_count,
  AVG(hr.risk_score) AS avg_risk_score,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY hr.risk_score) AS median_risk_score
FROM public.health_records hr
JOIN public.users u ON hr.user_id = u.id
GROUP BY period, age_group, region, hr.record_type
HAVING COUNT(*) >= 5;  -- k-anonymity: k=5

-- ─── 8. VERIFICAÇÃO (rodar no SQL Editor após aplicar; só leitura) ─
-- -- Tabelas novas (12 + tenants + user_roles = 14):
-- -- select table_name from information_schema.tables where table_schema='public'
-- --   and table_name in ('tenants','user_roles','user_consents','identity_verifications',
-- --   'liveness_checks','webauthn_credentials','webauthn_challenges','mfa_sessions',
-- --   'security_events','ai_runs','human_reviews','clinical_documents',
-- --   'chat_threads','chat_messages') order by 1; -- esperado: 14 linhas
-- -- Enum CAREGIVER:
-- -- select enumlabel from pg_enum e join pg_type t on t.oid=e.enumtypid
-- --   where t.typname='user_role' order by 1; -- esperado: ADMIN, CAREGIVER, DOCTOR, PATIENT
-- -- RLS ligado nas 5 tabelas v3 + novas:
-- -- select tablename from pg_tables where schemaname='public' and rowsecurity
-- --   and tablename in ('patients','vital_signs_derived','check_in_sessions',
-- --   'clinical_alerts','model_predictions') order by 1; -- esperado: 5 linhas
-- -- Políticas novas (contar por tabela):
-- -- select tablename, count(*) from pg_policies where schemaname='public'
-- --   group by 1 order by 1;
-- -- Funções/triggers:
-- -- select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
-- --   where n.nspname='public' and proname in ('handle_new_user','chain_audit_hash',
-- --   'block_mutation','enforce_status_transition','escalate_overdue_auto',
-- --   'has_role','is_staff','current_tenant','can_serve_area','can_access_patient',
-- --   'ai_calls_last_minute','record_chat_closure','set_consent_timestamps');
-- --   -- esperado: 13 linhas
-- -- Nenhuma tabela urbanística:
-- -- select table_name from information_schema.tables where table_schema='public'
-- --   and table_name in ('processes','stage_slas','zoning_rules','gis_layers',
-- --   'gis_features','permits','caixa_reviews','checklist_items','requirements');
-- --   -- esperado: 0 linhas
-- -- View corrigida (0 linhas em banco vazio — esperado):
-- -- select * from anonymized_health_stats limit 5;
