/**
 * Clyro Med — Supabase browser client (Etapa 3).
 *
 * O frontend é o esqueleto único (Next.js, decisão do Bruno). O Auth do
 * Supabase é a fonte de verdade para login/registro; o RLS do banco
 * protege as tabelas no acesso direto pelo navegador.
 *
 * Quando as variáveis não estão definidas, o client exportado falha com
 * mensagem clara NO PRIMEIRO USO — nunca em tempo de importação (para
 * não quebrar o build nem a renderização estática). As páginas mostram
 * um aviso de configuração nesse caso.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const CONFIG_ERROR =
  "Supabase não configurado: defina NEXT_PUBLIC_SUPABASE_URL e " +
  "NEXT_PUBLIC_SUPABASE_ANON_KEY (ver frontend/.env.example).";

function createUnconfiguredClient(): SupabaseClient<Database> {
  return new Proxy({} as SupabaseClient<Database>, {
    get() {
      throw new Error(CONFIG_ERROR);
    },
  });
}

export const supabase: SupabaseClient<Database> = isSupabaseConfigured
  ? createClient<Database>(supabaseUrl as string, supabaseAnonKey as string)
  : createUnconfiguredClient();
