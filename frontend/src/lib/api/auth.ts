/**
 * Clyro Med — sessão no FastAPI (Etapa 5, C1).
 *
 * `GET /auth/me` devolve o usuário decodificado do JWT pelo backend —
 * é o teste mais direto de que o Bearer da sessão do Supabase está
 * sendo aceito (gate de execução, A9).
 */
import { apiGet } from "./client";

export interface ApiCurrentUser {
  user_id?: string;
  email?: string | null;
  role?: string | null;
  [key: string]: unknown;
}

export function getMe(): Promise<ApiCurrentUser> {
  return apiGet<ApiCurrentUser>("/auth/me");
}
