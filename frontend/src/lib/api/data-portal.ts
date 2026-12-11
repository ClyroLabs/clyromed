/**
 * Clyro Med — data-portal via FastAPI (Etapa 5, C1).
 *
 * Endpoints: `GET /data-portal/stats`, `GET /data-portal/trends`,
 * `POST /data-portal/export`. As estatísticas são anonimizadas no
 * servidor (k-anonimato >= 5); nenhuma resposta deve carregar
 * `mock: true` depois da Trilha 1 (A4).
 */
import { apiGet, apiPost } from "./client";

export interface ExportRequest {
  /** Filtros do conjunto a exportar (formato definido pelo backend). */
  filters?: Record<string, unknown>;
  format?: string;
}

export function getDataPortalStats(
  params?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<Record<string, unknown>>(`/data-portal/stats${query}`);
}

export function getDataPortalTrends(
  params?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return apiGet<Record<string, unknown>>(`/data-portal/trends${query}`);
}

export function exportDataset(payload: ExportRequest): Promise<Record<string, unknown>> {
  return apiPost<Record<string, unknown>>("/data-portal/export", payload);
}
