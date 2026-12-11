export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_runs: {
        Row: {
          attempts: number
          confidence: number | null
          correlation_id: string
          created_at: string
          guard_flags: Json
          id: string
          latency_ms: number
          model: string
          operation: string
          source_hash: string | null
          status: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          attempts?: number
          confidence?: number | null
          correlation_id: string
          created_at?: string
          guard_flags?: Json
          id?: string
          latency_ms?: number
          model: string
          operation: string
          source_hash?: string | null
          status: string
          tenant_id?: string
          user_id?: string
        }
        Update: {
          attempts?: number
          confidence?: number | null
          correlation_id?: string
          created_at?: string
          guard_flags?: Json
          id?: string
          latency_ms?: number
          model?: string
          operation?: string
          source_hash?: string | null
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: []
      }
      caixa_reviews: {
        Row: {
          checklist: Json
          created_at: string
          faixa: string | null
          id: string
          notes: string | null
          process_id: string
          program: string
          reviewer: string
          status: string
          updated_at: string
          valor_financiamento: number | null
        }
        Insert: {
          checklist?: Json
          created_at?: string
          faixa?: string | null
          id?: string
          notes?: string | null
          process_id: string
          program?: string
          reviewer?: string
          status?: string
          updated_at?: string
          valor_financiamento?: number | null
        }
        Update: {
          checklist?: Json
          created_at?: string
          faixa?: string | null
          id?: string
          notes?: string | null
          process_id?: string
          program?: string
          reviewer?: string
          status?: string
          updated_at?: string
          valor_financiamento?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "caixa_reviews_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          author: string
          author_id: string | null
          confidence: number | null
          content: string
          created_at: string
          id: string
          sources: Json
          thread_id: string
        }
        Insert: {
          author: string
          author_id?: string | null
          confidence?: number | null
          content: string
          created_at?: string
          id?: string
          sources?: Json
          thread_id: string
        }
        Update: {
          author?: string
          author_id?: string | null
          confidence?: number | null
          content?: string
          created_at?: string
          id?: string
          sources?: Json
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          area: string | null
          assigned_to: string | null
          close_reason: string | null
          closed_at: string | null
          closed_by: string | null
          closed_by_name: string | null
          created_at: string
          due_at: string | null
          handoff_reason: string | null
          id: string
          process_id: string | null
          status: string
          tenant_id: string
          title: string
          unresolved_count: number
          updated_at: string
          user_id: string
        }
        Insert: {
          area?: string | null
          assigned_to?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          created_at?: string
          due_at?: string | null
          handoff_reason?: string | null
          id?: string
          process_id?: string | null
          status?: string
          tenant_id?: string
          title?: string
          unresolved_count?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          area?: string | null
          assigned_to?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          created_at?: string
          due_at?: string | null
          handoff_reason?: string | null
          id?: string
          process_id?: string | null
          status?: string
          tenant_id?: string
          title?: string
          unresolved_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_threads_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_items: {
        Row: {
          created_at: string
          expected: string | null
          found: string | null
          id: string
          item: string
          process_id: string
          source: string | null
          status: string
        }
        Insert: {
          created_at?: string
          expected?: string | null
          found?: string | null
          id?: string
          item: string
          process_id: string
          source?: string | null
          status: string
        }
        Update: {
          created_at?: string
          expected?: string | null
          found?: string | null
          id?: string
          item?: string
          process_id?: string
          source?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_items_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          confidence: number | null
          created_at: string
          doc_type: string
          extraction: Json | null
          file_name: string
          id: string
          issues: Json
          mime_type: string | null
          pii_found: Json
          process_id: string
          redacted_paths: string[]
          redaction: string
          status: string
          storage_path: string
          tenant_id: string
          uploaded_by: string
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          doc_type: string
          extraction?: Json | null
          file_name: string
          id?: string
          issues?: Json
          mime_type?: string | null
          pii_found?: Json
          process_id: string
          redacted_paths?: string[]
          redaction?: string
          status?: string
          storage_path: string
          tenant_id?: string
          uploaded_by?: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          doc_type?: string
          extraction?: Json | null
          file_name?: string
          id?: string
          issues?: Json
          mime_type?: string | null
          pii_found?: Json
          process_id?: string
          redacted_paths?: string[]
          redaction?: string
          status?: string
          storage_path?: string
          tenant_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      gis_features: {
        Row: {
          geom: unknown
          id: string
          layer_id: string
          props: Json
          tenant_id: string
        }
        Insert: {
          geom: unknown
          id?: string
          layer_id: string
          props?: Json
          tenant_id: string
        }
        Update: {
          geom?: unknown
          id?: string
          layer_id?: string
          props?: Json
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gis_features_layer_id_fkey"
            columns: ["layer_id"]
            isOneToOne: false
            referencedRelation: "gis_layers"
            referencedColumns: ["id"]
          },
        ]
      }
      gis_layers: {
        Row: {
          color: string
          created_at: string
          id: string
          kind: string
          name: string
          tenant_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          kind: string
          name: string
          tenant_id?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          kind?: string
          name?: string
          tenant_id?: string
        }
        Relationships: []
      }
      human_reviews: {
        Row: {
          area: string
          assigned_to: string | null
          created_at: string
          created_by: string | null
          detail: string | null
          due_at: string
          id: string
          process_id: string
          reason: string
          resolved_at: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          area: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          due_at?: string
          id?: string
          process_id: string
          reason: string
          resolved_at?: string | null
          status?: string
          tenant_id?: string
        }
        Update: {
          area?: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          due_at?: string
          id?: string
          process_id?: string
          reason?: string
          resolved_at?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "human_reviews_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_verifications: {
        Row: {
          cert_fingerprint: string | null
          cert_issuer: string | null
          cert_serial: string | null
          cert_subject: string | null
          cert_valid_from: string | null
          cert_valid_to: string | null
          cpf: string
          created_at: string
          full_name: string
          id: string
          level: string | null
          method: string
          status: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          cert_fingerprint?: string | null
          cert_issuer?: string | null
          cert_serial?: string | null
          cert_subject?: string | null
          cert_valid_from?: string | null
          cert_valid_to?: string | null
          cpf: string
          created_at?: string
          full_name: string
          id?: string
          level?: string | null
          method: string
          status?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          cert_fingerprint?: string | null
          cert_issuer?: string | null
          cert_serial?: string | null
          cert_subject?: string | null
          cert_valid_from?: string | null
          cert_valid_to?: string | null
          cpf?: string
          created_at?: string
          full_name?: string
          id?: string
          level?: string | null
          method?: string
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: []
      }
      liveness_checks: {
        Row: {
          created_at: string
          document_path: string
          id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          score: number
          selfie_path: string
          status: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          document_path: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score: number
          selfie_path: string
          status?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_path?: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score?: number
          selfie_path?: string
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: []
      }
      mfa_sessions: {
        Row: {
          created_at: string
          session_id: string
          user_id: string
          verified_until: string
        }
        Insert: {
          created_at?: string
          session_id: string
          user_id: string
          verified_until: string
        }
        Update: {
          created_at?: string
          session_id?: string
          user_id?: string
          verified_until?: string
        }
        Relationships: []
      }
      permits: {
        Row: {
          averbado_at: string | null
          code: string
          data: Json
          hash: string
          id: string
          issued_at: string
          issued_by: string
          kind: string
          process_id: string
          tenant_id: string
        }
        Insert: {
          averbado_at?: string | null
          code: string
          data?: Json
          hash: string
          id?: string
          issued_at?: string
          issued_by?: string
          kind: string
          process_id: string
          tenant_id: string
        }
        Update: {
          averbado_at?: string | null
          code?: string
          data?: Json
          hash?: string
          id?: string
          issued_at?: string
          issued_by?: string
          kind?: string
          process_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permits_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      process_events: {
        Row: {
          actor: string | null
          actor_name: string | null
          created_at: string
          event_type: string
          hash: string | null
          id: number
          ip: string | null
          payload: Json
          prev_hash: string | null
          process_id: string
        }
        Insert: {
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          event_type: string
          hash?: string | null
          id?: number
          ip?: string | null
          payload?: Json
          prev_hash?: string | null
          process_id: string
        }
        Update: {
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          event_type?: string
          hash?: string | null
          id?: number
          ip?: string | null
          payload?: Json
          prev_hash?: string | null
          process_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "process_events_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      processes: {
        Row: {
          address: string | null
          applicant_doc: string | null
          applicant_name: string | null
          assigned_to: string | null
          code: string
          created_at: string
          created_by: string
          extracted: Json
          id: string
          lot_geom: unknown
          pavt: Json | null
          pre_parecer: string | null
          review_area: string | null
          review_reason: string | null
          sla_track: string
          stage_deadline: string | null
          stage_started_at: string
          status: Database["public"]["Enums"]["process_status"]
          tenant_id: string
          title: string
          type: Database["public"]["Enums"]["process_type"]
          updated_at: string
          use_type: string | null
          zone_code: string | null
        }
        Insert: {
          address?: string | null
          applicant_doc?: string | null
          applicant_name?: string | null
          assigned_to?: string | null
          code?: string
          created_at?: string
          created_by?: string
          extracted?: Json
          id?: string
          lot_geom?: unknown
          pavt?: Json | null
          pre_parecer?: string | null
          review_area?: string | null
          review_reason?: string | null
          sla_track?: string
          stage_deadline?: string | null
          stage_started_at?: string
          status?: Database["public"]["Enums"]["process_status"]
          tenant_id?: string
          title: string
          type: Database["public"]["Enums"]["process_type"]
          updated_at?: string
          use_type?: string | null
          zone_code?: string | null
        }
        Update: {
          address?: string | null
          applicant_doc?: string | null
          applicant_name?: string | null
          assigned_to?: string | null
          code?: string
          created_at?: string
          created_by?: string
          extracted?: Json
          id?: string
          lot_geom?: unknown
          pavt?: Json | null
          pre_parecer?: string | null
          review_area?: string | null
          review_reason?: string | null
          sla_track?: string
          stage_deadline?: string | null
          stage_started_at?: string
          status?: Database["public"]["Enums"]["process_status"]
          tenant_id?: string
          title?: string
          type?: Database["public"]["Enums"]["process_type"]
          updated_at?: string
          use_type?: string | null
          zone_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "processes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          tenant_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          tenant_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      requirements: {
        Row: {
          created_at: string
          created_by: string
          description: string
          due_date: string | null
          id: string
          process_id: string
          resolved_at: string | null
          response: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string
          description: string
          due_date?: string | null
          id?: string
          process_id: string
          resolved_at?: string | null
          response?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string
          due_date?: string | null
          id?: string
          process_id?: string
          resolved_at?: string | null
          response?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requirements_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
        ]
      }
      security_events: {
        Row: {
          created_at: string
          event_type: string
          id: number
          ip: string | null
          payload: Json
          tenant_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          event_type: string
          id?: never
          ip?: string | null
          payload?: Json
          tenant_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: never
          ip?: string | null
          payload?: Json
          tenant_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      stage_slas: {
        Row: {
          days: number
          status: Database["public"]["Enums"]["process_status"]
          tenant_id: string
        }
        Insert: {
          days?: number
          status: Database["public"]["Enums"]["process_status"]
          tenant_id: string
        }
        Update: {
          days?: number
          status?: Database["public"]["Enums"]["process_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_slas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          created_at: string
          id: string
          module: string
          name: string
          uf: string
        }
        Insert: {
          created_at?: string
          id?: string
          module?: string
          name: string
          uf?: string
        }
        Update: {
          created_at?: string
          id?: string
          module?: string
          name?: string
          uf?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      webauthn_challenges: {
        Row: {
          challenge: string
          created_at: string
          kind: string
          user_id: string
        }
        Insert: {
          challenge: string
          created_at?: string
          kind: string
          user_id: string
        }
        Update: {
          challenge?: string
          created_at?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      webauthn_credentials: {
        Row: {
          counter: number
          created_at: string
          credential_id: string
          device_name: string
          id: string
          last_used_at: string | null
          public_key: string
          revoked_at: string | null
          tenant_id: string
          transports: string[]
          user_id: string
        }
        Insert: {
          counter?: number
          created_at?: string
          credential_id: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          public_key: string
          revoked_at?: string | null
          tenant_id: string
          transports?: string[]
          user_id: string
        }
        Update: {
          counter?: number
          created_at?: string
          credential_id?: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          public_key?: string
          revoked_at?: string | null
          tenant_id?: string
          transports?: string[]
          user_id?: string
        }
        Relationships: []
      }
      zoning_rules: {
        Row: {
          ca_max: number | null
          created_at: string
          gabarito_max: number | null
          id: string
          name: string
          recuo_frontal: number | null
          recuo_fundo: number | null
          recuo_lateral: number | null
          tenant_id: string
          to_max: number | null
          usos: string[]
          zone_code: string
        }
        Insert: {
          ca_max?: number | null
          created_at?: string
          gabarito_max?: number | null
          id?: string
          name: string
          recuo_frontal?: number | null
          recuo_fundo?: number | null
          recuo_lateral?: number | null
          tenant_id: string
          to_max?: number | null
          usos?: string[]
          zone_code: string
        }
        Update: {
          ca_max?: number | null
          created_at?: string
          gabarito_max?: number | null
          id?: string
          name?: string
          recuo_frontal?: number | null
          recuo_fundo?: number | null
          recuo_lateral?: number | null
          tenant_id?: string
          to_max?: number | null
          usos?: string[]
          zone_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "zoning_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ai_calls_last_minute: { Args: never; Returns: number }
      analyze_lot: { Args: { _process_id: string }; Returns: Json }
      can_serve_area: {
        Args: { _area: string; _user_id: string }
        Returns: boolean
      }
      current_module: { Args: never; Returns: string }
      current_tenant: { Args: never; Returns: string }
      escalate_overdue_auto: { Args: never; Returns: number }
      get_security_status: { Args: never; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_geojson_layer: {
        Args: { _color: string; _geojson: Json; _kind: string; _name: string }
        Returns: string
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      layers_geojson: { Args: never; Returns: Json }
      process_type_module: {
        Args: { _t: Database["public"]["Enums"]["process_type"] }
        Returns: string
      }
      set_lot_geometry: {
        Args: { _geojson: Json; _process_id: string }
        Returns: undefined
      }
      validate_permit: {
        Args: { _code: string }
        Returns: {
          address: string
          averbado_at: string
          code: string
          hash: string
          issued_at: string
          kind: string
          process_code: string
          tenant_name: string
          title: string
        }[]
      }
    }
    Enums: {
      app_role:
        | "requerente"
        | "rt"
        | "analista"
        | "cartorio"
        | "admin"
        | "caixa"
        | "gestor_empresa"
        | "operador_empresa"
        | "cliente_pf"
        | "cliente_pj"
        | "tecnico"
        | "juridico"
        | "fiscal"
        | "atendimento"
      process_status:
        | "triagem"
        | "analise"
        | "exigencias"
        | "deferido"
        | "indeferido"
        | "emitido"
      process_type:
        | "alvara_construcao"
        | "habite_se"
        | "reurb"
        | "habitacional_caixa"
        | "registro_imoveis"
        | "documentos_empresariais"
        | "kyc_cadastro"
        | "credito_imobiliario"
        | "contrato_aditivo"
        | "admissao"
        | "cadastro_restaurante"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "requerente",
        "rt",
        "analista",
        "cartorio",
        "admin",
        "caixa",
        "gestor_empresa",
        "operador_empresa",
        "cliente_pf",
        "cliente_pj",
        "tecnico",
        "juridico",
        "fiscal",
        "atendimento",
      ],
      process_status: [
        "triagem",
        "analise",
        "exigencias",
        "deferido",
        "indeferido",
        "emitido",
      ],
      process_type: [
        "alvara_construcao",
        "habite_se",
        "reurb",
        "habitacional_caixa",
        "registro_imoveis",
        "documentos_empresariais",
        "kyc_cadastro",
        "credito_imobiliario",
        "contrato_aditivo",
        "admissao",
        "cadastro_restaurante",
      ],
    },
  },
} as const
