/**
 * Clyro Med — erros padronizados do cliente da API (Etapa 5, C1).
 *
 * Toda falha de uma chamada ao FastAPI chega ao código da tela como um
 * `ApiError`, nunca como um `TypeError` de fetch nem como o JSON bruto
 * do FastAPI. O código (`code`) é estável e serve para a tela decidir
 * o que mostrar; `detail` é a mensagem legível (pt-BR quando o
 * backend a fornece).
 */
export type ApiErrorCode =
  | "not_configured" // NEXT_PUBLIC_API_URL ausente (ver frontend/.env.example)
  | "unauthenticated" // sem sessão, token inválido/expirado, ou 401 do backend
  | "forbidden" // 403 — papel insuficiente
  | "validation" // 422 — corpo/params rejeitados pelo FastAPI
  | "not_found" // 404 — rota ou recurso inexistente
  | "server" // 5xx do backend (inclui 503 de JWT não configurado no servidor)
  | "network"; // fetch falhou (backend fora do ar, CORS, rede)

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** Status HTTP, quando houve resposta. Ausente em erro de rede. */
  readonly status?: number;
  /** Detalhe legível vindo do backend (`detail`) ou gerado aqui. */
  readonly detail: string;
  /** Erros de validação do FastAPI (lista de `detail`), quando houver. */
  readonly validationErrors?: unknown;

  constructor(
    code: ApiErrorCode,
    detail: string,
    options?: { status?: number; validationErrors?: unknown },
  ) {
    super(detail);
    this.name = "ApiError";
    this.code = code;
    this.detail = detail;
    this.status = options?.status;
    this.validationErrors = options?.validationErrors;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Atalho para o caso que as telas tratam à parte: API não configurada. */
export function isNotConfigured(error: unknown): boolean {
  return error instanceof ApiError && error.code === "not_configured";
}
