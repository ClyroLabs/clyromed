/**
 * Clyro Med — saúde (registros, vitais, pacientes) via FastAPI (Etapa 5, C1).
 *
 * Endpoints: `GET /health` (pública — `auth: false`), `GET
 * /health/ready`, `GET|POST /health/records`, `GET|POST /health/vitals`,
 * `GET /health/patients`, `GET /health/patients/{id}`.
 */
import { apiGet, apiPost } from "./client";

export type HealthRecord = Record<string, unknown>;
export type VitalSign = Record<string, unknown>;
export type Patient = Record<string, unknown>;

export interface HealthStatus {
  status?: string;
  [key: string]: unknown;
}

/** Liveness do backend — rota pública, sem JWT. */
export function getHealth(): Promise<HealthStatus> {
  return apiGet<HealthStatus>("/health", { auth: false });
}

/** Readiness (banco/Supabase) — rota pública, sem JWT. */
export function getReadiness(): Promise<HealthStatus> {
  return apiGet<HealthStatus>("/health/ready", { auth: false });
}

export function listHealthRecords(
  params?: Record<string, string>,
): Promise<HealthRecord[]> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<HealthRecord[]>(`/health/records${query}`);
}

export function createHealthRecord(
  payload: Record<string, unknown>,
): Promise<HealthRecord> {
  return apiPost<HealthRecord>("/health/records", payload);
}

export function listVitalSigns(
  params?: Record<string, string>,
): Promise<VitalSign[]> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<VitalSign[]>(`/health/vitals${query}`);
}

export function createVitalSign(payload: Record<string, unknown>): Promise<VitalSign> {
  return apiPost<VitalSign>("/health/vitals", payload);
}

export function listPatients(params?: Record<string, string>): Promise<Patient[]> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<Patient[]>(`/health/patients${query}`);
}

export function getPatient(patientId: string): Promise<Patient> {
  return apiGet<Patient>(`/health/patients/${encodeURIComponent(patientId)}`);
}
