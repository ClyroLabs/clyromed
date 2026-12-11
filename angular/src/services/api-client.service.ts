/**
 * Clyro Med — cliente da API FastAPI (Etapa 5, C1, Angular).
 *
 * Equivalente Angular de `frontend/src/lib/api/client.ts`. Toda chamada
 * ao backend passa por aqui e anexa `Authorization: Bearer <jwt>` da
 * sessão do Supabase Auth. Nenhum segredo vai para o bundle: o único
 * token no navegador é o JWT da própria sessão do usuário.
 *
 * Sessão: este serviço cria o próprio cliente Supabase a partir de
 * `environment` e lê a sessão do mesmo armazenamento que o
 * `AuthService` usa (mesma URL/anon key). Não há segundo login: é só
 * leitura do token. O supabase-js renova o token expirado ao ler a
 * sessão; em 401, este cliente tenta UMA renovação explícita e repete
 * a chamada uma vez.
 *
 * Comportamento (igual ao Next.js):
 * - Sem `NG_APP_API_URL`: lança `ApiError` de código `not_configured`
 *   NO MOMENTO DA CHAMADA, nunca na construção do serviço.
 * - Sem sessão (`auth: true`, padrão): lança `unauthenticated` sem
 *   nem bater na rede. Rotas públicas (`/health`) usam `auth: false`.
 * - 401 da API: uma renovação de sessão + uma repetição; se continuar
 *   401, lança `unauthenticated`.
 * - Erros do FastAPI (`{detail}`) viram `ApiError` com `status` e
 *   `detail` legível; 422 preserva a lista de erros de validação.
 *
 * A base é `environment.apiUrl`, que já inclui o prefixo `/api/v1`
 * (ver `angular/.env.example`). Os serviços passam só o caminho
 * relativo (`/biometrics/liveness`, ...).
 */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { firstValueFrom } from 'rxjs';
import { environment } from '../environments/environment';
import { ApiError, type ApiErrorCode } from './api-error';

export { ApiError, isApiError, isNotConfigured } from './api-error';
export type { ApiErrorCode } from './api-error';

export interface ApiRequestOptions {
  /**
   * Anexar o JWT da sessão (padrão: true). Use `false` só para as
   * rotas públicas do backend (ex.: `/health`).
   */
  auth?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ApiClientService {
  private http = inject(HttpClient);
  private supabase: SupabaseClient;

  constructor() {
    this.supabase = createClient(environment.supabaseUrl, environment.supabaseKey);
  }

  get isApiConfigured(): boolean {
    return Boolean(environment.apiUrl);
  }

  private getBaseUrl(): string {
    if (!environment.apiUrl) {
      throw new ApiError(
        'not_configured',
        'API clínica não configurada: defina NG_APP_API_URL ' +
          '(ver angular/.env.example).',
      );
    }
    return environment.apiUrl.replace(/\/+$/, '');
  }

  private joinUrl(path: string): string {
    const clean = path.startsWith('/') ? path : `/${path}`;
    return `${this.getBaseUrl()}${clean}`;
  }

  /** JWT da sessão atual. O supabase-js renova o token expirado ao ler a sessão. */
  async getAccessToken(): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.auth.getSession();
      if (error || !data.session) return null;
      return data.session.access_token;
    } catch {
      return null;
    }
  }

  private async requireToken(): Promise<string> {
    const token = await this.getAccessToken();
    if (!token) {
      throw new ApiError(
        'unauthenticated',
        'Sessão expirada ou inexistente. Faça login novamente.',
        { status: 401 },
      );
    }
    return token;
  }

  private headersFor(token: string | null): HttpHeaders {
    let headers = new HttpHeaders();
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  /** Extrai a mensagem legível de um corpo de erro do FastAPI (`{detail}`). */
  private extractDetail(body: unknown, fallback: string): string {
    if (body && typeof body === 'object' && 'detail' in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === 'string' && detail) return detail;
      if (Array.isArray(detail) && detail.length > 0) {
        const messages = detail
          .map((item) =>
            typeof item === 'object' && item !== null && 'msg' in item
              ? String((item as { msg: unknown }).msg)
              : typeof item === 'string'
                ? item
                : JSON.stringify(item),
          )
          .filter(Boolean);
        if (messages.length > 0) return messages.join('; ');
      }
    }
    return fallback;
  }

  private statusToCode(status: number): ApiErrorCode {
    if (status === 401) return 'unauthenticated';
    if (status === 403) return 'forbidden';
    if (status === 404) return 'not_found';
    if (status === 422) return 'validation';
    return 'server';
  }

  private toApiError(error: HttpErrorResponse): ApiError {
    // status 0 = a requisição nem saiu (backend fora do ar, CORS, rede).
    if (error.status === 0) {
      return new ApiError(
        'network',
        'Não foi possível falar com a API clínica. Verifique sua conexão ' +
          'e se o backend está no ar.',
      );
    }
    const body = error.error as unknown;
    const detail = this.extractDetail(body, `A API respondeu com status ${error.status}.`);
    const code = this.statusToCode(error.status);
    return new ApiError(code, detail, {
      status: error.status,
      validationErrors:
        error.status === 422 &&
        body &&
        typeof body === 'object' &&
        Array.isArray((body as { detail?: unknown }).detail)
          ? (body as { detail: unknown }).detail
          : undefined,
    });
  }

  /**
   * Executa a requisição com o token dado; em 401, renova a sessão
   * UMA vez e repete. Lança `ApiError` em qualquer falha.
   */
  private async requestWithRetry<T>(
    run: (token: string | null) => Promise<T>,
    needsAuth: boolean,
  ): Promise<T> {
    let token: string | null = null;
    if (needsAuth) token = await this.requireToken();
    try {
      return await run(token);
    } catch (error) {
      const is401 = error instanceof HttpErrorResponse && error.status === 401;
      if (is401 && needsAuth) {
        const { data } = await this.supabase.auth.refreshSession();
        const refreshed = data.session?.access_token ?? null;
        if (refreshed && refreshed !== token) {
          try {
            return await run(refreshed);
          } catch (retryError) {
            throw this.normalizeError(retryError);
          }
        }
      }
      throw this.normalizeError(error);
    }
  }

  private normalizeError(error: unknown): ApiError {
    if (error instanceof ApiError) return error;
    if (error instanceof HttpErrorResponse) return this.toApiError(error);
    return new ApiError(
      'network',
      'Não foi possível falar com a API clínica. Verifique sua conexão ' +
        'e se o backend está no ar.',
    );
  }

  /** GET autenticado. */
  get<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const needsAuth = options.auth !== false;
    return this.requestWithRetry(
      (token) =>
        firstValueFrom(
          this.http.get<T>(this.joinUrl(path), {
            headers: this.headersFor(token),
          }),
        ),
      needsAuth,
    );
  }

  /** POST com corpo JSON. */
  post<T>(path: string, body?: unknown, options: ApiRequestOptions = {}): Promise<T> {
    const needsAuth = options.auth !== false;
    return this.requestWithRetry(
      (token) =>
        firstValueFrom(
          this.http.post<T>(this.joinUrl(path), body ?? {}, {
            headers: this.headersFor(token),
          }),
        ),
      needsAuth,
    );
  }

  /** PATCH com corpo JSON. */
  patch<T>(path: string, body?: unknown, options: ApiRequestOptions = {}): Promise<T> {
    const needsAuth = options.auth !== false;
    return this.requestWithRetry(
      (token) =>
        firstValueFrom(
          this.http.patch<T>(this.joinUrl(path), body ?? {}, {
            headers: this.headersFor(token),
          }),
        ),
      needsAuth,
    );
  }

  /** DELETE. */
  delete<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const needsAuth = options.auth !== false;
    return this.requestWithRetry(
      (token) =>
        firstValueFrom(
          this.http.delete<T>(this.joinUrl(path), {
            headers: this.headersFor(token),
          }),
        ),
      needsAuth,
    );
  }

  /** POST multipart (upload de arquivo). */
  postForm<T>(path: string, formData: FormData, options: ApiRequestOptions = {}): Promise<T> {
    const needsAuth = options.auth !== false;
    return this.requestWithRetry(
      (token) =>
        firstValueFrom(
          this.http.post<T>(this.joinUrl(path), formData, {
            headers: this.headersFor(token),
          }),
        ),
      needsAuth,
    );
  }
}
