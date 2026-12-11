/**
 * Clyro Med — diagnósticos e proxy de IA via FastAPI (Etapa 5, C1/C4).
 *
 * Endpoints: `POST /diagnostics/predict|report`, `POST
 * /diagnostics/workflow/run`, `POST /diagnostics/reviews/escalate`
 * (ADMIN), `PATCH /diagnostics/reviews/{id}/resolve` (DOCTOR/ADMIN).
 *
 * Proxy do Gemini (contrato da Trilha 1, A7): `POST /ai/analyze-document`
 * (multipart com o exame; responde `{markers: string[]}`) e `POST
 * /ai/triage` (`{symptoms}`; responde `{specialtyKey: string}`). Nenhuma
 * chamada ao Gemini parte do navegador — a chave vive só no servidor.
 * Enquanto o endpoint de A7 não existir no backend, o servidor responde
 * 404 e estas funções lançam `ApiError` de código `not_found`; não há
 * fallback silencioso para chamada direta nem para resposta simulada.
 */
import { apiPatch, apiPost, apiPostForm } from "./client";

export interface PredictRequest {
  user_id: string;
  symptoms?: string;
  biomarkers?: Array<Record<string, unknown>>;
  checkin_data?: Record<string, unknown>;
}

export interface PredictResponse {
  user_id: string;
  model_version?: string;
  scores?: Record<string, number>;
  overall_risk?: number | string;
  shap?: unknown;
  mock?: boolean;
  note?: string;
}

export interface ReportRequest {
  user_id: string;
  symptoms?: string;
}

export interface ClinicalReport extends Record<string, unknown> {
  mock?: boolean;
  gemini_configured?: boolean;
  abstained?: boolean;
  guard_flags?: string[];
  human_review_id?: string | null;
}

export interface WorkflowRequest {
  patient_id: string;
  session_id: string;
}

export interface WorkflowResponse extends Record<string, unknown> {
  patient_id?: string;
  session_id?: string;
  risk_score?: number;
  mock?: boolean;
}

/** Predição de risco por especialidade. */
export function predictRisk(payload: PredictRequest): Promise<PredictResponse> {
  return apiPost<PredictResponse>("/diagnostics/predict", payload);
}

/** Relatório clínico: predição + interpretação Gemini (via backend). */
export function generateReport(payload: ReportRequest): Promise<ClinicalReport> {
  return apiPost<ClinicalReport>("/diagnostics/report", payload);
}

/** Executa o grafo clínico (multimodal → reasoning → critic). */
export function runClinicalWorkflow(payload: WorkflowRequest): Promise<WorkflowResponse> {
  return apiPost<WorkflowResponse>("/diagnostics/workflow/run", payload);
}

/** Dispara o escalonamento de revisões vencidas (ADMIN). */
export function escalateReviews(): Promise<{ escalated: number }> {
  return apiPost<{ escalated: number }>("/diagnostics/reviews/escalate");
}

/** Resolve uma revisão humana (DOCTOR/ADMIN da área). */
export function resolveReview(
  reviewId: string,
  note?: string,
): Promise<{ review: Record<string, unknown>; note?: string }> {
  return apiPatch<{ review: Record<string, unknown>; note?: string }>(
    `/diagnostics/reviews/${encodeURIComponent(reviewId)}/resolve`,
    { note: note ?? null },
  );
}

/** Proxy de IA: extrai marcadores de um exame (imagem/PDF) via backend. */
export async function aiAnalyzeDocument(file: File | Blob): Promise<string[]> {
  const form = new FormData();
  form.append("file", file);
  const data = await apiPostForm<{ markers?: string[] }>("/ai/analyze-document", form);
  return data.markers ?? [];
}

/** Proxy de IA: triagem de sintomas → chave da especialidade sugerida. */
export async function aiTriage(symptoms: string): Promise<string> {
  const data = await apiPost<{ specialtyKey?: string; specialty_key?: string }>(
    "/ai/triage",
    { symptoms },
  );
  // O serviço do backend devolve `specialty_key` (snake_case); aceita
  // também `specialtyKey` caso a rota normalize para camelCase.
  return data.specialtyKey ?? data.specialty_key ?? "specGeneral";
}
