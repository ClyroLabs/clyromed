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
  // Etapa 3: a chave do Gemini também vem de variável de build (NG_APP_*).
  // ATENÇÃO: ela vai para o bundle do navegador — o caminho correto é um
  // proxy no backend (Etapa 5). Ver gemini.service.ts.
  geminiApiKey: (import.meta as unknown as { env: Record<string, string | undefined> }).env['NG_APP_GEMINI_API_KEY'] ?? '',
};
