/**
 * Clyro Med — hook de leitura da API (Etapa 5, C1/C5).
 *
 * Envolve uma função do cliente API (`@/lib/api`) com os três estados
 * que toda rota ligada precisa mostrar: carregando, erro legível e
 * aviso de configuração ausente. Uso:
 *
 * ```tsx
 * const { data, error, isLoading, isNotConfigured, refetch } =
 *   useApiQuery(() => listHealthRecords(), [userId]);
 * if (isLoading) return <p>Carregando…</p>;
 * if (isNotConfigured) return <p>API clínica não configurada…</p>;
 * if (error) return <p>{error.detail}</p>;
 * ```
 *
 * `fetcher` é reexecutado quando `deps` mudam. `refetch` permite
 * recarregar sob demanda (ex.: após uma ação de escrita).
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, isApiConfigured, isNotConfigured } from "./client";

export interface UseApiQueryResult<T> {
  data: T | null;
  error: ApiError | null;
  isLoading: boolean;
  /** true quando NEXT_PUBLIC_API_URL não está definida. */
  isNotConfigured: boolean;
  refetch: () => void;
}

export function useApiQuery<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
): UseApiQueryResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refetch = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    if (!isApiConfigured()) {
      setIsLoading(false);
      setError(
        new ApiError(
          "not_configured",
          "API clínica não configurada: defina NEXT_PUBLIC_API_URL " +
            "(ver frontend/.env.example).",
        ),
      );
      return;
    }
    fetcherRef
      .current()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err
            : new ApiError(
                "network",
                "Não foi possível falar com a API clínica.",
              ),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  return {
    data,
    error,
    isLoading,
    isNotConfigured: isNotConfigured(error),
    refetch,
  };
}
