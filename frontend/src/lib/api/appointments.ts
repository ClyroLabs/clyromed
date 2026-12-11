/**
 * Clyro Med — consultas (appointments) via FastAPI (Etapa 5, C1).
 *
 * Endpoints: `GET /appointments/availability`, `GET /appointments/`,
 * `POST /appointments/`, `GET|PATCH /appointments/{id}`. A máquina de
 * estados de `consultations` é aplicada no backend; transições
 * inválidas voltam como 422.
 */
import { apiGet, apiPatch, apiPost } from "./client";

export type Consultation = Record<string, unknown>;

export interface AvailabilityParams {
  doctor_id?: string;
  date?: string;
}

export function getAvailability(
  params?: AvailabilityParams,
): Promise<Record<string, unknown>> {
  const query = params
    ? `?${new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][],
      ).toString()}`
    : "";
  return apiGet<Record<string, unknown>>(`/appointments/availability${query}`);
}

export function listConsultations(
  params?: Record<string, string>,
): Promise<Consultation[]> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<Consultation[]>(`/appointments/${query}`);
}

export function createConsultation(
  payload: Record<string, unknown>,
): Promise<Consultation> {
  return apiPost<Consultation>("/appointments/", payload);
}

export function getConsultation(consultationId: string): Promise<Consultation> {
  return apiGet<Consultation>(
    `/appointments/${encodeURIComponent(consultationId)}`,
  );
}

export function updateConsultation(
  consultationId: string,
  payload: Record<string, unknown>,
): Promise<Consultation> {
  return apiPatch<Consultation>(
    `/appointments/${encodeURIComponent(consultationId)}`,
    payload,
  );
}
