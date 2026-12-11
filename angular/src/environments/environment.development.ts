// Higiene (Etapa 2): a URL e a chave do Supabase NÃO podem ficar escritas
// neste arquivo. Elas vêm de variáveis de ambiente de build (prefixo NG_APP_,
// builder @angular/build:application, Angular 21). Defina no ambiente de
// build/deploy (Vercel → Environment Variables) ou em angular/.env.local.
// Ver SEGREDOS.md e angular/.env.example.
// PENDENTE (Etapa 3): validar o build com as variáveis definidas.
// NOTA: o angular.json não referencia este arquivo em nenhuma configuração
// (não há fileReplacement para development) — hoje ele não é usado pelo build.
// O valor de `production` abaixo foi preservado como estava no original.
export const environment = {
  production: true,
  supabaseUrl: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_SUPABASE_URL'] ?? '',
  supabaseKey: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_SUPABASE_ANON_KEY'] ?? '',
  // Etapa 3: ver environment.ts (mesmo padrão NG_APP_*).
  geminiApiKey: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_GEMINI_API_KEY'] ?? '',
};
