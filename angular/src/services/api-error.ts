/**
 * Clyro Med — erro padronizado do cliente da API (Etapa 5, C1, Angular).
 *
 * Espelho de `frontend/src/lib/api/errors.ts`: o mesmo conjunto de
 * códigos nos dois frontends, para as telas decidirem o que mostrar
 * sem depender do corpo bruto do FastAPI.
 */
export type ApiErrorCode =
  | 'not_configured' // NG_APP_API_URL ausente (ver angular/.env.example)
  | 'unauthenticated' // sem sessão, token inválido/expirado, ou 401 do backend
  | 'forbidden' // 403 — papel insuficiente
  | 'validation' // 422 — corpo/params rejeitados pelo FastAPI
  | 'not_found' // 404 — rota ou recurso inexistente
  | 'server' // 5xx do backend (inclui 503 de JWT não configurado no servidor)
  | 'network'; // HttpClient falhou (backend fora do ar, CORS, rede)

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
    this.name = 'ApiError';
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
  return error instanceof ApiError && error.code === 'not_configured';
}
