# Segredos — Clyro Med (Etapa 2)

## Status — NADA foi rotacionado

**Decisão do Bruno (10/12/2026): não rotacionar agora.** Este arquivo é o
manual de rotação: o que precisa ser trocado, por quê, e o passo a passo
exato para quando chegar a hora. **Quando for a hora, avise a BlueSky antes
de começar** — ela confirma a ordem e valida cada passo depois.

**Nenhum valor de segredo está escrito neste arquivo, neste repositório ou
em nenhum relatório.** Os valores antigos nunca foram copiados para cá.

## Regras de ouro

1. Nenhum segredo por chat, e-mail, print, planilha ou arquivo. Só nos
   campos próprios de cada painel.
2. Ao gerar um valor novo, copie e cole direto no destino (o campo de
   variável de ambiente). Não anote em arquivo local.
3. Depois de trocar, teste o serviço afetado e só então apague a chave antiga.
4. Os **7 arquivos `.env` / `.env.local` antigos** (que viajaram dentro dos
   ZIPs) são considerados **TODOS comprometidos**. Não reutilize nenhum valor
   deles — nem para "testar rapidinho".
5. Os relatórios de varredura antigos (`trivy_report*.txt`, fora deste
   repositório) contêm trechos de segredos capturados do `.env` antigo
   (string de conexão do banco). **Não copie esses relatórios para nenhum
   repositório.**

## Quando rotacionar

- **ANTES do primeiro deploy com dados reais (Etapa 9)** — obrigatório.
- Imediatamente, se houver qualquer suspeita de vazamento.
- **Prioridade 1 (fazer primeiro):** senha do Postgres (vazou no relatório
  de varredura) e anon key do Supabase (estava escrita no código).
- **Prioridade 2:** service role key, JWT secret, Gemini, OpenAI, Z-API,
  Lovable, Resend.

---

## 1. Supabase — anon key (publishable key) do projeto ativo — PRIORIDADE 1

- **O quê:** a chave pública do Supabase, usada pelo código do navegador
  (Angular e frontend) para falar com o projeto.
- **Por que trocar:** ela estava escrita direto no código Angular
  (`src/environments/`, removida na Etapa 2). Quem teve acesso ao código
  antigo teve acesso à chave. A chave antiga continua válida no projeto
  até ser trocada.
- **Passo a passo:**
  1. Abra o painel do Supabase e entre no **projeto ativo da Clyro Med**
     (confirmado pelo Bruno em 10/12/2026).
  2. No menu lateral, abra **Settings → API**.
  3. Na seção de chaves do projeto, encontre a **anon key** e clique em
     **"Generate new anon key"** (o nome do botão pode variar — é o de
     gerar/rotacionar a chave pública).
  4. Confirme a operação. O painel mostra a nova chave — **copie**.
  5. Cole a nova chave onde ela é usada: variável
     `NG_APP_SUPABASE_ANON_KEY` no ambiente de build/deploy (Vercel →
     Environment Variables) e no `angular/.env.local` (copiado de
     `angular/.env.example`). Se o frontend Next.js estiver em uso,
     atualize também `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  6. Teste o login do app. Funcionando, confirme na tela que a chave
     antiga foi invalidada.
  7. Avise a BlueSky que trocou, para ela validar que nenhum arquivo do
     repositório ainda referencia a chave antiga.

## 2. Supabase — service role key — PRIORIDADE 2

- **O quê:** a chave de serviço (poder total no banco). Nunca esteve no
  código do navegador; só nos `.env` antigos.
- **Passo a passo:**
  1. No mesmo painel (**Settings → API**), encontre a **service_role key**
     e clique em gerar uma nova.
  2. Copie e cole **somente nos servidores**: `backend-v3` e `intelscandoc`
     (via `.env` local ou painel do host). **Nunca** no código do navegador
     nem no frontend.
  3. Teste os servidores e apague a chave antiga no painel.

## 3. Supabase — senha do Postgres (usuário `postgres`) — PRIORIDADE 1

- **O quê:** a senha do banco de dados.
- **Por que trocar:** o relatório de varredura antigo capturou a string de
  conexão (`DIRECT_URL`) com a senha — vazou.
- **Passo a passo:**
  1. No painel do Supabase, abra **Settings → Database**.
  2. Clique em **"Reset database password"** (ou "Change password").
  3. Clique em gerar uma senha nova (ou digite uma senha forte, com pelo
     menos 16 caracteres, misturando letras, números e símbolos).
  4. Confirme. Anote a senha nova **só** no gerenciador de senhas — nunca
     em arquivo do projeto.
  5. Hoje nenhum serviço do repositório usa a senha direta (`DIRECT_URL`)
     — o `schema.sql` não contém senha. Se algum serviço passar a usar,
     coloque a nova senha na variável de ambiente dele, nunca no código.

## 4. Supabase — URL do projeto

- Não é segredo, é identificador. **Não precisa rotacionar.** A URL
  continua a mesma; só as chaves mudam.

## 5. JWT secret — backend-v3

> **Correção (Etapa 3, 10/12/2026):** a versão anterior desta seção estava errada — mandava gerar um valor aleatório com `openssl rand -hex 32`. NÃO faça isso. O `deps.py` da API valida os JWTs emitidos pelo Supabase, então o valor tem de ser o **JWT Secret do projeto Supabase** (o mesmo que o Supabase usa para assinar os tokens). Um valor aleatório quebraria o login.

- **O quê:** o segredo que o Supabase usa para assinar os tokens que a API valida. O código traz o padrão `"change-me-in-production"` — isso **não** é um segredo real, é um placeholder.
- **Passo a passo:**
  1. Abra o painel do Supabase → projeto da Clyro Med → **Settings** → **API** → copie o valor de **JWT Secret**.
  2. Cole esse valor em `JWT_SECRET_KEY` no `.env` do `backend-v3` (ou no painel do host da API quando ela for hospedada).
  3. Nunca mande o valor no chat.

## 6. Gemini API key (Google AI)

- **O quê:** chave do Gemini, usada pelo `backend-v3`, pelo frontend e
  pelo Angular.
- **Passo a passo:**
  1. Abra o Google AI Studio e clique em **"Get API key"** → **"Create
     API key"**.
  2. Copie e cole em `GEMINI_API_KEY` (`backend-v3`, `frontend`,
     `angular/.env.local`).
  3. Se existir uma chave antiga nos `.env` que viajaram no ZIP: no
     Google AI Studio → API keys → **apague a antiga (Delete)** depois
     de confirmar que os serviços usam a nova.

## 7. OpenAI API key (bot Flask — `backend/`)

- **O quê:** chave da OpenAI (GPT-4o) do bot de WhatsApp.
- **Passo a passo:**
  1. Abra a plataforma da OpenAI → **API keys** → **"Create new secret
     key"**.
  2. Copie e cole em `OPENAI_API_KEY` no `.env` do `backend/`.
  3. Apague a antiga no mesmo painel depois da troca. (A fusão com o
     Lyro é na Etapa 6; a troca pode esperar até lá, salvo vazamento.)

## 8. Z-API — instance ID, token e client token (bot Flask)

- **O quê:** credenciais da instância Z-API do bot de WhatsApp.
- **Passo a passo:**
  1. Abra o painel da Z-API → sua instância → **Tokens** → gerar novos
     valores.
  2. Cole em `ZAPI_INSTANCE_ID`, `ZAPI_TOKEN` e `ZAPI_CLIENT_TOKEN`.
  3. **Atenção:** trocar o token derruba o bot antigo até o `.env` ser
     atualizado — faça junto com a fusão (Etapa 6) ou quando o bot for
     para produção.

## 9. Lovable API key (intelscandoc — gateway de IA)

- **O quê:** chave do Lovable AI Gateway (IDP, pré-parecer, PAVT,
  assistente, e-mail).
- **Passo a passo:**
  1. Abra o painel Lovable → projeto → **API key** → gerar uma nova.
  2. Cole em `LOVABLE_API_KEY` no servidor do intelscandoc.
  3. Só é urgente quando o módulo for para produção; até lá, considere
     a chave antiga comprometida (estava no `.env` que viajou no ZIP).

## 10. Lovable cron secrets (`LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS`)

- Gerar novos no painel Lovable quando os crons forem ativados. O
  `_PREVIOUS` serve para trocar sem derrubar crons em andamento: coloque
  o valor antigo em `_PREVIOUS` e o novo em `_SECRET`.

## 11. Resend API key (Lyro — e-mail do Administrador)

- **Fora do repositório Clyro Med**, mas o Lyro é o canal da plataforma.
- **Passo a passo:**
  1. Painel Resend → **API Keys** → criar uma nova.
  2. Atualizar no **Render** (serviço do Lyro, aba Environment).
  3. Apagar a antiga no painel Resend.
- **Atenção:** a chave antiga foi colada no campo de verify token da
  Meta (05/12/2026) — rotação pendente desde então.

## 12. Vercel (deploy)

- Não há segredo para rotacionar. O projeto `"clyromed"` existe, mas o
  deploy está **DESLIGADO** (confirmado em 10/12/2026). Quando o novo
  deploy for feito (Etapa 9): projeto no Vercel → **Settings →
  Environment Variables** → cadastre `NG_APP_SUPABASE_URL`,
  `NG_APP_SUPABASE_ANON_KEY` (Angular) e `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `GEMINI_API_KEY`, `NEXT_PUBLIC_API_URL` (frontend). Nunca commitar
  esses valores.

## 13. Render (hospedagem futura da API Python)

- Quando a API for hospedada: Dashboard → serviço → **Environment** →
  cadastre `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `JWT_SECRET_KEY`,
  `REDIS_URL`.

## 14. IBM Quantum token

- Só se o `quantum_service` for mantido (hoje é simulação; decisão
  pendente). Se for usar: painel IBM Quantum → API token → copiar →
  `IBM_QUANTUM_TOKEN`.

---

## Checklist de validação (depois de cada troca)

- [ ] Serviço afetado abre e faz login normalmente.
- [ ] Nenhum `.env` com valor antigo restante.
- [ ] Chave antiga apagada no painel de origem.
- [ ] Nenhum segredo commitado no git (a BlueSky valida com busca no
      histórico).
- [ ] BlueSky avisada da troca, para atualizar este arquivo se preciso.
