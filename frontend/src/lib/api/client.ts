/**
 * Clyro Med — cliente da API FastAPI (Etapa 5, C1).
 *
 * Toda chamada ao backend passa por aqui e anexa
 * `Authorization: Bearer <jwt>` da sessão do Supabase Auth. Nenhum
 * segredo (chave de API, service role, segredo JWT) vai para o bundle:
 * o único token no navegador é o JWT da própria sessão do usuário,
 * que o Supabase já guarda no navegador.
 *
 * Comportamento:
 * - Sem `NEXT_PUBLIC_API_URL`: lança `ApiError` de código
 *   `not_configured` NO MOMENTO DA CHAMADA, nunca na importação
 *   (para não quebrar o build nem a renderização estática).
 * - Sem sessão (`auth: true`, padrão): lança `unauthenticated` sem
 *   nem bater na rede. Rotas públicas do backend (ex.: `/health`)
 *   usam `auth: false`.
 * - 401 da API: tenta UMA renovação de sessão
 *   (`supabase.auth.refreshSession()`) e repete a chamada uma vez;
 *   se continuar 401, lança `unauthenticated`.
 * - Erros do FastAPI (`{detail}`) viram `ApiError` com `status` e
 *   `detail` legível; 422 preserva a lista de erros de validação.
 * - Falha de rede (backend fora do ar, CORS): código `network`.
 *
 * A base é `NEXT_PUBLIC_API_URL`, que já inclui o prefixo `/api/v1`
 * (ver `frontend/.env.example`). Os módulos de recurso passam só o
 * caminho relativo (`/biometrics/liveness`, ...).
 */
import { supabase } from "@/lib/supabase/client";
import { ApiError, type ApiErrorCode } from "./errors";

export { ApiError, isApiError, isNotConfigured } from "./errors";
export type { ApiErrorCode } from "./errors";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export function isApiConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

function getBaseUrl(): string {
  if (!API_BASE_URL) {
    throw new ApiError(
      "not_configured",
      "API clínica não configurada: defina NEXT_PUBLIC_API_URL " +
        "(ver frontend/.env.example).",
    );
  }
  return API_BASE_URL.replace(/\/+$/, "");
}

function joinUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${getBaseUrl()}${clean}`;
}

/** JWT da sessão atual. O supabase-js renova o token expirado ao ler a sessão. */
async function getAccessToken(): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return null;
    return data.session.access_token;
  } catch {
    return null;
  }
}

/** Extrai a mensagem legível de um corpo de erro do FastAPI (`{detail}`). */
function extractDetail(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const messages = detail
        .map((item) =>
          typeof item === "object" && item !== null && "msg" in item
            ? String((item as { msg: unknown }).msg)
            : typeof item === "string"
              ? item
              : JSON.stringify(item),
        )
        .filter(Boolean);
      if (messages.length > 0) return messages.join("; ");
    }
  }
  return fallback;
}

function statusToCode(status: number): ApiErrorCode {
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 422) return "validation";
  return "server";
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function throwFromResponse(response: Response): Promise<never> {
  const body = await parseBody(response);
  const detail = extractDetail(
    body,
    `A API respondeu com status ${response.status}.`,
  );
  const code = statusToCode(response.status);
  throw new ApiError(code, detail, {
    status: response.status,
    validationErrors:
      response.status === 422 &&
      body &&
      typeof body === "object" &&
      Array.isArray((body as { detail?: unknown }).detail)
        ? (body as { detail: unknown }).detail
        : undefined,
  });
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  /** Corpo JSON (serializado aqui). Incompatível com `formData`. */
  json?: unknown;
  /** Corpo multipart (upload de arquivo). O `fetch` define o boundary. */
  formData?: FormData;
  /**
   * Anexar o JWT da sessão (padrão: true). Use `false` só para as
   * rotas públicas do backend (ex.: `/health`).
   */
  auth?: boolean;
}

async function doFetch(
  path: string,
  options: ApiRequestOptions,
  token: string | null,
): Promise<Response> {
  const { json, formData, auth: _auth, ...init } = options;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (json !== undefined) headers.set("Content-Type", "application/json");
  return fetch(joinUrl(path), {
    ...init,
    headers,
    body:
      formData !== undefined
        ? formData
        : json !== undefined
          ? JSON.stringify(json)
          : init.body,
  });
}

/**
 * Chamada autenticada ao FastAPI. Retorna o corpo JSON já parseado
 * (ou `null` para 204/sem corpo). Lança `ApiError` em qualquer falha.
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const needsAuth = options.auth !== false;
  let token: string | null = null;
  if (needsAuth) {
    token = await getAccessToken();
    if (!token) {
      throw new ApiError(
        "unauthenticated",
        "Sessão expirada ou inexistente. Faça login novamente.",
        { status: 401 },
      );
    }
  }

  let response: Response;
  try {
    response = await doFetch(path, options, token);
  } catch (error) {
    throw new ApiError(
      "network",
      "Não foi possível falar com a API clínica. Verifique sua conexão " +
        "e se o backend está no ar.",
      { status: undefined },
    );
  }

  // 401: uma única renovação de sessão + repetição da chamada.
  if (response.status === 401 && needsAuth) {
    const { data } = await supabase.auth.refreshSession();
    const refreshed = data.session?.access_token ?? null;
    if (refreshed && refreshed !== token) {
      try {
        response = await doFetch(path, options, refreshed);
      } catch {
        throw new ApiError(
          "network",
          "Não foi possível falar com a API clínica. Verifique sua conexão " +
            "e se o backend está no ar.",
        );
      }
    }
  }

  if (!response.ok) await throwFromResponse(response);
  return (await parseBody(response)) as T;
}

/** GET autenticado. */
export function apiGet<T = unknown>(
  path: string,
  options?: Omit<ApiRequestOptions, "method" | "json" | "formData">,
): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "GET" });
}

/** POST com corpo JSON. */
export function apiPost<T = unknown>(
  path: string,
  json?: unknown,
  options?: Omit<ApiRequestOptions, "method" | "json" | "formData">,
): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "POST", json });
}

/** PATCH com corpo JSON. */
export function apiPatch<T = unknown>(
  path: string,
  json?: unknown,
  options?: Omit<ApiRequestOptions, "method" | "json" | "formData">,
): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "PATCH", json });
}

/** DELETE. */
export function apiDelete<T = unknown>(
  path: string,
  options?: Omit<ApiRequestOptions, "method" | "json" | "formData">,
): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "DELETE" });
}

/** POST multipart (upload de arquivo). */
export function apiPostForm<T = unknown>(
  path: string,
  formData: FormData,
  options?: Omit<ApiRequestOptions, "method" | "json" | "formData">,
): Promise<T> {
  return apiFetch<T>(path, { ...options, method: "POST", formData });
}
