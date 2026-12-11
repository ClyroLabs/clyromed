/**
 * Clyro Med — cliente da API FastAPI (Etapa 5, C1).
 *
 * Ponto único de entrada: `import { apiGet, predictRisk, ... } from
 * "@/lib/api"`. Cada chamada anexa `Authorization: Bearer <jwt>` da
 * sessão do Supabase e lança `ApiError` padronizado em qualquer falha.
 */
export {
  apiDelete,
  apiFetch,
  apiGet,
  apiPatch,
  apiPost,
  apiPostForm,
  isApiConfigured,
} from "./client";
export { ApiError, isApiError, isNotConfigured } from "./errors";
export type { ApiErrorCode } from "./errors";
export {
  checkLiveness,
  enrollBiometrics,
  verifyBiometrics,
} from "./biometrics";
export type { BiometricResult } from "./biometrics";
export {
  aiAnalyzeDocument,
  aiTriage,
  escalateReviews,
  generateReport,
  predictRisk,
  resolveReview,
  runClinicalWorkflow,
} from "./diagnostics";
export type {
  ClinicalReport,
  PredictRequest,
  PredictResponse,
  ReportRequest,
  WorkflowRequest,
  WorkflowResponse,
} from "./diagnostics";
export { executeErasure, getPortability, updateConsents } from "./compliance";
export type { ConsentUpdate } from "./compliance";
export {
  exportDataset,
  getDataPortalStats,
  getDataPortalTrends,
} from "./data-portal";
export type { ExportRequest } from "./data-portal";
export {
  createConsultation,
  getAvailability,
  getConsultation,
  listConsultations,
  updateConsultation,
} from "./appointments";
export type { AvailabilityParams, Consultation } from "./appointments";
export {
  createHealthRecord,
  createVitalSign,
  getHealth,
  getPatient,
  getReadiness,
  listHealthRecords,
  listPatients,
  listVitalSigns,
} from "./health";
export type { HealthRecord, HealthStatus, Patient, VitalSign } from "./health";
export { getMe } from "./auth";
export type { ApiCurrentUser } from "./auth";
export { useApiQuery } from "./use-api";
