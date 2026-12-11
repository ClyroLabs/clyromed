/**
 * Clyro Med v3.0 — Database Type Definitions
 * Auto-generated from Supabase schema (placeholder for supabase gen types)
 */

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          first_name: string;
          last_name: string;
          role: "PATIENT" | "DOCTOR" | "ADMIN";
          plan_id: PlanType;
          crm: string | null;
          specialty: string | null;
          avatar_url: string | null;
          biometric_verified: boolean;
          face_embedding_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["users"]["Row"], "created_at" | "updated_at">;
        Update: Partial<Database["public"]["Tables"]["users"]["Insert"]>;
      };
      face_embeddings: {
        Row: {
          id: string;
          user_id: string;
          embedding: number[]; // 512-dim ArcFace vector
          quality_score: number;
          liveness_verified: boolean;
          created_at: string;
          metadata: FaceEmbeddingMetadata;
        };
        Insert: Omit<Database["public"]["Tables"]["face_embeddings"]["Row"], "created_at">;
        Update: Partial<Database["public"]["Tables"]["face_embeddings"]["Insert"]>;
      };
      health_records: {
        Row: {
          id: string;
          user_id: string;
          record_type: "CHECKIN" | "EXAM" | "CONSULTATION" | "TRIAGE";
          data: Record<string, unknown>;
          risk_score: number | null;
          risk_factors: string[];
          created_at: string;
          provider_id: string | null;
        };
        Insert: Omit<Database["public"]["Tables"]["health_records"]["Row"], "created_at">;
        Update: Partial<Database["public"]["Tables"]["health_records"]["Insert"]>;
      };
      consultations: {
        Row: {
          id: string;
          patient_id: string;
          doctor_id: string;
          status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
          specialty: MedicalSpecialty;
          scheduled_at: string;
          started_at: string | null;
          ended_at: string | null;
          notes: string | null;
          prescription: string | null;
          recording_url: string | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["consultations"]["Row"], "created_at">;
        Update: Partial<Database["public"]["Tables"]["consultations"]["Insert"]>;
      };
      predictive_reports: {
        Row: {
          id: string;
          user_id: string;
          model_version: string;
          risk_scores: Record<MedicalSpecialty, number>;
          shap_explanations: Record<string, number>;
          recommendations: string[];
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["predictive_reports"]["Row"], "created_at">;
        Update: Partial<Database["public"]["Tables"]["predictive_reports"]["Insert"]>;
      };
      audit_log: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          resource: string;
          resource_id: string | null;
          ip_address: string | null;
          user_agent: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["audit_log"]["Row"], "id" | "created_at">;
        Update: never;
      };
    };
    Views: Record<string, never>;
    Functions: {
      match_face_embedding: {
        Args: {
          query_embedding: number[];
          match_threshold: number;
          match_count: number;
        };
        Returns: Array<{
          user_id: string;
          similarity: number;
        }>;
      };
      get_anonymized_health_stats: {
        Args: {
          region?: string;
          age_range?: [number, number];
          date_range?: [string, string];
        };
        Returns: Array<AnonymizedHealthStat>;
      };
    };
    Enums: {
      plan_type: PlanType;
      user_role: "PATIENT" | "DOCTOR" | "ADMIN";
      medical_specialty: MedicalSpecialty;
    };
  };
}

// ─── Domain Types ───

export type PlanType = "free" | "basic" | "premium" | "enterprise";

export type MedicalSpecialty =
  | "general"
  | "cardiology"
  | "neurology"
  | "dermatology"
  | "orthopedics"
  | "psychology"
  | "nutrition"
  | "pediatrics"
  | "gynecology"
  | "urology"
  | "ophthalmology"
  | "otolaryngology";

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "PATIENT" | "DOCTOR" | "ADMIN";
  planId: PlanType;
  crm?: string;
  specialty?: MedicalSpecialty;
  avatarUrl?: string;
  biometricVerified: boolean;
}

export interface FaceEmbeddingMetadata {
  captureDevice: string;
  lightingCondition: "good" | "moderate" | "poor";
  faceAngle: { yaw: number; pitch: number; roll: number };
  antiSpoofScore: number;
}

export interface PredictiveRiskScore {
  specialty: MedicalSpecialty;
  score: number; // 0-100
  confidence: number; // 0-1
  topFactors: Array<{
    name: string;
    impact: number; // SHAP value
    direction: "positive" | "negative";
  }>;
}

export interface AnonymizedHealthStat {
  region: string;
  ageGroup: string;
  symptomCategory: string;
  count: number;
  avgRiskScore: number;
  period: string;
}

// ─── SaaS Configuration ───

export const PLATFORM_FEE_PERCENTAGE = 0.15; // 15% marketplace take rate

export const FEATURE_ACCESS: Record<string, PlanType[]> = {
  dashboard: ["free", "basic", "premium", "enterprise"],
  profile: ["free", "basic", "premium", "enterprise"],
  telemedicine: ["free", "basic", "premium", "enterprise"],
  "video-room": ["basic", "premium", "enterprise"],
  "ai-insights": ["premium", "enterprise"],
  "predictive-diagnostics": ["premium", "enterprise"],
  "biometric-auth": ["basic", "premium", "enterprise"],
  "file-upload": ["basic", "premium", "enterprise"],
  "hd-video": ["premium", "enterprise"],
  "b2g-api": ["enterprise"],
  admin: ["free", "basic", "premium", "enterprise"],
};

export const PLANS_CONFIG = {
  free: {
    label: "Free",
    price: 0,
    telemedCoverage: 0,
    features: [
      "Digital Records",
      "Basic Profile",
      "Manual Check-in",
      "AI Triage (limited)",
    ],
  },
  basic: {
    label: "Basic",
    price: 49,
    telemedCoverage: 70,
    features: [
      "Telemedicine (SD)",
      "Smart Triage",
      "File Sharing",
      "Facial Biometrics",
      "Digital Records",
    ],
  },
  premium: {
    label: "Premium",
    price: 99,
    telemedCoverage: 150,
    features: [
      "Unlimited Video (HD)",
      "Predictive Diagnostics",
      "Deep AI Insights",
      "Quantum-Enhanced Matching",
      "Priority Support",
    ],
  },
  enterprise: {
    label: "Enterprise",
    price: 299,
    telemedCoverage: 500,
    features: [
      "Everything in Premium",
      "B2G/B2B Data API",
      "Custom Integrations",
      "FHIR R4 Export",
      "Dedicated Support",
      "SLA 99.9%",
    ],
  },
} as const;
