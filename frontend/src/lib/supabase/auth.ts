/**
 * Clyro Med — helpers de autenticação (Etapa 3).
 *
 * Fluxo: Supabase Auth cria o usuário (auth.users); a linha de perfil
 * vai para a tabela pública `users` (id = id do Auth). O papel canônico
 * vive em `users.role` (PATIENT | DOCTOR | ADMIN).
 *
 * GARGALO CONHECIDO (plano de schema unificado, ETAPA3.md): o schema
 * atual NÃO tem política INSERT em `users`. Enquanto a Etapa 4 não
 * adicionar a política (ou o trigger handle_new_user), a criação do
 * perfil pode falhar com erro de RLS. `ensureUserProfile` trata isso
 * com honestidade: tenta persistir; se não conseguir, devolve um perfil
 * transitório (montado a partir do usuário Auth) e `persisted: false`,
 * para o app continuar funcionando e o painel avisar o usuário.
 */
import type { User as AuthUser } from "@supabase/supabase-js";
import { supabase } from "./client";
import type { MedicalSpecialty, PlanType, UserProfile } from "@/types/database";

export interface SignUpInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: "PATIENT" | "DOCTOR";
  crm?: string;
  specialty?: MedicalSpecialty;
}

export interface EnsureProfileResult {
  profile: UserProfile | null;
  /** false quando o perfil não pôde ser gravado em `users` (RLS). */
  persisted: boolean;
  error?: string;
}

function mapRowToProfile(row: {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: "PATIENT" | "DOCTOR" | "ADMIN";
  plan_id: PlanType;
  crm: string | null;
  specialty: MedicalSpecialty | null;
  biometric_verified: boolean;
}): UserProfile {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    planId: row.plan_id,
    crm: row.crm ?? undefined,
    specialty: (row.specialty ?? undefined) as MedicalSpecialty | undefined,
    biometricVerified: row.biometric_verified,
  };
}

function transientProfile(user: AuthUser): UserProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: user.id,
    email: user.email ?? "",
    firstName: (meta.first_name as string) ?? "",
    lastName: (meta.last_name as string) ?? "",
    role: meta.role === "DOCTOR" ? "DOCTOR" : "PATIENT",
    planId: "free",
    crm: (meta.crm as string) ?? undefined,
    specialty: (meta.specialty as MedicalSpecialty) ?? undefined,
    biometricVerified: false,
  };
}

export async function getProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .single();
  if (error || !data) return null;
  return mapRowToProfile(data);
}

/**
 * Garante a linha de perfil em `users` para um usuário Auth.
 * 1) Lê a linha; se existir, devolve (persisted: true).
 * 2) Se não existir, tenta inserir a partir dos metadados do Auth.
 * 3) Se a inserção falhar (ex.: falta a política INSERT do RLS),
 *    devolve o perfil transitório com persisted: false.
 */
export async function ensureUserProfile(user: AuthUser): Promise<EnsureProfileResult> {
  const existing = await getProfile(user.id);
  if (existing) return { profile: existing, persisted: true };

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const { error } = await supabase.from("users").insert({
    id: user.id,
    email: user.email ?? "",
    first_name: (meta.first_name as string) ?? "",
    last_name: (meta.last_name as string) ?? "",
    role: meta.role === "DOCTOR" ? "DOCTOR" : "PATIENT",
    plan_id: "free",
    crm: (meta.crm as string) ?? null,
    specialty: (meta.specialty as string) ?? null,
    avatar_url: null,
    face_embedding_id: null,
    biometric_verified: false,
  });
  if (!error) {
    const created = await getProfile(user.id);
    if (created) return { profile: created, persisted: true };
  }
  return {
    profile: transientProfile(user),
    persisted: false,
    error:
      error?.message ??
      "Perfil não encontrado em `users` e não pôde ser criado (verifique a política INSERT do RLS — Etapa 4).",
  };
}

export async function signInWithEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUpWithEmail(input: SignUpInput) {
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        first_name: input.firstName,
        last_name: input.lastName,
        role: input.role,
        crm: input.crm ?? null,
        specialty: input.specialty ?? null,
      },
    },
  });
  return { data, error };
}

export async function signOut() {
  await supabase.auth.signOut();
}
