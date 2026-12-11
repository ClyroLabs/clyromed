// Higiene (Etapa 2): a URL e a chave do Supabase NÃO podem ficar escritas
// neste arquivo. Elas vêm de variáveis de ambiente de build (prefixo NG_APP_,
// builder @angular/build:application, Angular 21). Defina no ambiente de
// build/deploy (Vercel → Environment Variables) ou em angular/.env.local.
// Ver SEGREDOS.md e angular/.env.example.
// PENDENTE (Etapa 3): validar o build com as variáveis definidas.
export const environment = {
  production: false,
  supabaseUrl: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_SUPABASE_URL'] ?? '',
  supabaseKey: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_SUPABASE_ANON_KEY'] ?? '',
  // Etapa 5 (C4): a chave do Gemini NÃO vai mais para o bundle — as
  // análises de IA passam pelo proxy autenticado do FastAPI
  // (`POST /ai/analyze-document`, `POST /ai/triage`). Ver gemini.service.ts.
  // Etapa 5 (B2/B3): base da API FastAPI (sem segredo — o JWT da
  // sessão Supabase vai no header Authorization de cada chamada).
  apiUrl: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_API_URL'] ?? 'http://localhost:8000/api/v1',
};
