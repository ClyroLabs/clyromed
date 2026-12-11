-- ═══════════════════════════════════════════════════════
-- CLYRO MED v3.0 — Supabase Schema
-- PostgreSQL + pgvector + RLS + Audit Trail
-- ═══════════════════════════════════════════════════════

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";  -- pgvector for face embeddings

-- ─── ENUMS ───

CREATE TYPE user_role AS ENUM ('PATIENT', 'DOCTOR', 'ADMIN');
CREATE TYPE plan_type AS ENUM ('free', 'basic', 'premium', 'enterprise');
CREATE TYPE record_type AS ENUM ('CHECKIN', 'EXAM', 'CONSULTATION', 'TRIAGE');
CREATE TYPE consultation_status AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE medical_specialty AS ENUM (
  'general', 'cardiology', 'neurology', 'dermatology', 'orthopedics',
  'psychology', 'nutrition', 'pediatrics', 'gynecology', 'urology',
  'ophthalmology', 'otolaryngology'
);

-- ─── USERS ───

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'PATIENT',
  plan_id plan_type NOT NULL DEFAULT 'free',
  crm TEXT,
  specialty medical_specialty,
  avatar_url TEXT,
  biometric_verified BOOLEAN DEFAULT FALSE,
  face_embedding_id UUID,
  phone TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─── FACE EMBEDDINGS (pgvector) ───

CREATE TABLE IF NOT EXISTS face_embeddings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  embedding VECTOR(512) NOT NULL,  -- ArcFace 512-dim
  quality_score FLOAT NOT NULL CHECK (quality_score >= 0 AND quality_score <= 1),
  liveness_verified BOOLEAN DEFAULT FALSE,
  anti_spoof_score FLOAT DEFAULT 0,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  CONSTRAINT unique_user_embedding UNIQUE (user_id)
);

-- Index for fast similarity search
CREATE INDEX IF NOT EXISTS idx_face_embeddings_vector 
  ON face_embeddings USING ivfflat (embedding vector_cosine_ops) 
  WITH (lists = 100);

-- ─── HEALTH RECORDS ───

CREATE TABLE IF NOT EXISTS health_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_type record_type NOT NULL,
  data JSONB NOT NULL DEFAULT '{}',
  risk_score FLOAT CHECK (risk_score >= 0 AND risk_score <= 100),
  risk_factors TEXT[] DEFAULT '{}',
  provider_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_records_user ON health_records(user_id, created_at DESC);

-- ─── CONSULTATIONS ───

CREATE TABLE IF NOT EXISTS consultations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id UUID NOT NULL REFERENCES users(id),
  doctor_id UUID NOT NULL REFERENCES users(id),
  status consultation_status NOT NULL DEFAULT 'SCHEDULED',
  specialty medical_specialty NOT NULL DEFAULT 'general',
  scheduled_at TIMESTAMPTZ NOT NULL,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  notes TEXT,
  prescription TEXT,
  recording_url TEXT,
  amount_cents INTEGER DEFAULT 0,
  platform_fee_cents INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consultations_patient ON consultations(patient_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS idx_consultations_doctor ON consultations(doctor_id, scheduled_at DESC);

-- ─── PREDICTIVE REPORTS ───

CREATE TABLE IF NOT EXISTS predictive_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_version TEXT NOT NULL,
  overall_risk FLOAT CHECK (overall_risk >= 0 AND overall_risk <= 100),
  risk_scores JSONB NOT NULL DEFAULT '{}',
  shap_explanations JSONB DEFAULT '{}',
  recommendations TEXT[] DEFAULT '{}',
  clinical_summary TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_predictive_user ON predictive_reports(user_id, created_at DESC);

-- ─── AUDIT LOG (LGPD Compliance) ───

CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id UUID,
  ip_address INET,
  user_agent TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_log(resource, resource_id);

-- ─── B2G/B2B ANONYMIZED VIEW ───

CREATE OR REPLACE VIEW anonymized_health_stats AS
SELECT
  DATE_TRUNC('month', hr.created_at) AS period,
  CASE
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.created_at)) < 25 THEN '18-24'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.created_at)) < 35 THEN '25-34'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.created_at)) < 45 THEN '35-44'
    WHEN EXTRACT(YEAR FROM AGE(NOW(), u.created_at)) < 55 THEN '45-54'
    ELSE '55+'
  END AS age_group,
  hr.record_type,
  COUNT(*) AS record_count,
  AVG(hr.risk_score) AS avg_risk_score,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY hr.risk_score) AS median_risk_score
FROM health_records hr
JOIN users u ON hr.user_id = u.id
GROUP BY period, age_group, hr.record_type
HAVING COUNT(*) >= 5;  -- k-anonymity: k=5

-- ─── FUNCTIONS ───

-- Face embedding matching function (cosine similarity)
CREATE OR REPLACE FUNCTION match_face_embedding(
  query_embedding VECTOR(512),
  match_threshold FLOAT DEFAULT 0.68,
  match_count INT DEFAULT 1
)
RETURNS TABLE (
  user_id UUID,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    fe.user_id,
    1 - (fe.embedding <=> query_embedding) AS similarity
  FROM face_embeddings fe
  WHERE fe.liveness_verified = TRUE
    AND 1 - (fe.embedding <=> query_embedding) > match_threshold
  ORDER BY fe.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- Auto-update timestamps trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- ─── ROW LEVEL SECURITY (RLS) ───

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictive_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE face_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- Users can read/update own data
CREATE POLICY users_self_read ON users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY users_self_update ON users
  FOR UPDATE USING (auth.uid() = id);

-- Health records: user sees own, doctor sees patient's
CREATE POLICY health_records_self ON health_records
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY health_records_doctor ON health_records
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM consultations c
      WHERE c.doctor_id = auth.uid()
      AND c.patient_id = health_records.user_id
      AND c.status IN ('IN_PROGRESS', 'COMPLETED')
    )
  );

-- Predictive reports: user sees own
CREATE POLICY predictive_self ON predictive_reports
  FOR SELECT USING (auth.uid() = user_id);

-- Consultations: participant access only
CREATE POLICY consultations_participant ON consultations
  FOR SELECT USING (auth.uid() IN (patient_id, doctor_id));

-- Face embeddings: user sees own
CREATE POLICY face_self ON face_embeddings
  FOR ALL USING (auth.uid() = user_id);

-- Audit log: admin only
CREATE POLICY audit_admin ON audit_log
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'ADMIN')
  );

-- ═══════════════════════════════════════════════════════
-- SDD CLYRO MED v3.0 — LangGraph & VibeShield Extensions
-- ═══════════════════════════════════════════════════════

-- ─── PATIENTS (Extended FHIR Profile) ───
CREATE TABLE IF NOT EXISTS patients (
  patient_uuid UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  external_fhir_id TEXT UNIQUE,
  caregiver_uuids UUID[] DEFAULT '{}',
  tenant_id UUID,
  enrolled_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- ─── VITAL SIGNS (rPPG & Multimodal) ───
CREATE TABLE IF NOT EXISTS vital_signs_derived (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_uuid UUID NOT NULL REFERENCES patients(patient_uuid) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  heart_rate_bpm FLOAT,
  hrv_ms FLOAT,
  respiratory_rate FLOAT,
  stress_index FLOAT,
  source TEXT NOT NULL, -- 'rPPG', 'manual', 'wearable'
  tenant_id UUID,
  deleted_at TIMESTAMPTZ
) PARTITION BY RANGE (timestamp);

-- Default partition for current data
CREATE TABLE vital_signs_derived_default PARTITION OF vital_signs_derived DEFAULT;

-- ─── CHECK-IN SESSIONS (Gamification) ───
CREATE TABLE IF NOT EXISTS check_in_sessions (
  session_uuid UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_uuid UUID NOT NULL REFERENCES patients(patient_uuid) ON DELETE CASCADE,
  start_ts TIMESTAMPTZ DEFAULT NOW(),
  completion_status BOOLEAN DEFAULT FALSE,
  adherence_score FLOAT,
  mood_self_report TEXT,
  tenant_id UUID,
  deleted_at TIMESTAMPTZ
);

-- ─── CLINICAL ALERTS (SOAR & Caregivers) ───
CREATE TABLE IF NOT EXISTS clinical_alerts (
  alert_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_uuid UUID NOT NULL REFERENCES patients(patient_uuid) ON DELETE CASCADE,
  severity TEXT NOT NULL, -- 'low', 'medium', 'high', 'critical'
  title TEXT NOT NULL,
  description TEXT,
  recommended_action TEXT,
  status TEXT DEFAULT 'ACTIVE',
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- ─── MODEL PREDICTIONS (Deterministic Validator Trail) ───
CREATE TABLE IF NOT EXISTS model_predictions (
  prediction_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_uuid UUID NOT NULL REFERENCES patients(patient_uuid) ON DELETE CASCADE,
  model_version TEXT NOT NULL,
  predicted_risk_score FLOAT NOT NULL,
  features_json JSONB DEFAULT '{}',
  explanation_text TEXT,
  validated_by_critic BOOLEAN DEFAULT FALSE,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);