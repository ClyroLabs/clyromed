/**
 * Clyro Med — compliance LGPD via FastAPI (Etapa 5, C1).
 *
 * Endpoints: `POST /compliance/consents`, `GET
 * /compliance/portability/{user_id}`, `POST /compliance/erasure/{user_id}`.
 * Portabilidade e apagamento são do próprio usuário ou de ADMIN — o
 * backend aplica essa regra; o cliente só repassa o JWT da sessão.
 */
import { apiGet, apiPost } from "./client";

export interface ConsentUpdate {
  user_id: string;
  /** Mapa livre de consentimentos (ex.: `{ dados_saude: true }`). */
  consents: Record<string, boolean>;
}

export function updateConsents(payload: ConsentUpdate): Promise<Record<string, unknown>> {
  return apiPost<Record<string, unknown>>("/compliance/consents", payload);
}

export function getPortability(userId: string): Promise<Record<string, unknown>> {
  return apiGet<Record<string, unknown>>(
    `/compliance/portability/${encodeURIComponent(userId)}`,
  );
}

export function executeErasure(userId: string): Promise<Record<string, unknown>> {
  return apiPost<Record<string, unknown>>(
    `/compliance/erasure/${encodeURIComponent(userId)}`,
  );
}
