# Etapa 2 — Higiene / repositório limpo (10/12/2026)

**Autorização:** Bruno, 10/12/2026 01:17 — "Sim. Vamos" para a Etapa 2.
**Escopo:** somente higiene — nenhuma feature nova, nenhum deploy, nenhuma
instalação, nenhuma execução de código. O trabalho de código começa na
Etapa 3.

**Repositório limpo:** `~/workspace/clyro-med/clyro-med-unificada/` (git
local, sem remote, sem push). Os ZIPs originais e o `staging/` ficam
intactos como referência — nada foi apagado deles.

---

## Decisões do Bruno (10/12/2026, 01:22) — incorporadas

| # | Decisão | Efeito nesta Etapa 2 |
|---|---|---|
| 1 | **Esqueleto: Next.js confirmado** | `frontend/` é o esqueleto único. O Angular vira doador de componentes (Etapa 3 em diante). |
| 2 | **Supabase ativo confirmado** | O projeto ativo é o apontado no código antigo. Rotação das chaves segue em `SEGREDOS.md` (não agora). |
| 3 | **Vercel `"clyromed"` existe, mas o deploy está DESLIGADO** | Nada aqui assume deploy no ar. Novo deploy só na Etapa 9, com as variáveis de ambiente cadastradas no Vercel. |
| 4 | **`backend/` Flask: fundir com o Lyro** | `backend/` marcado como "fundir com o Lyro (Etapa 6)" — ver `backend/README.md`. NÃO apagado, NÃO fundido agora. |
| 5 | **Visual: manter o escuro** | O tema **"Cyber Neural"** do código é o design system a preservar. O "Clean Tech" claro do documento de análise não é mais a direção. |
| 6 | **Segredos: NÃO rotacionar agora** | Nada foi rotacionado. `SEGREDOS.md` traz a lista completa + o passo a passo exato para quando chegar a hora. |
| 7 | **Diretor Técnico/CRM e dados sintéticos: confirmados** | Duas pendências do §5.4 resolvidas. Testes só com dados sintéticos/anonimizados. O RAG estruturado sobre o tema fica para depois. |
| — | **NOVO REQUISITO: middleware e guardrails** | Nada implementado nesta etapa (higiene). Registrado na seção abaixo, com o mapa de onde cada peça vai morar. |

---

## O que entrou no repositório

316 arquivos, 9,5 MB (conferido após a montagem). Estrutura:

| Caminho | Origem | Conteúdo |
|---|---|---|
| `angular/` | Cópia **aninhada** do Angular (`clyro-med-beta/clyro-med-beta/`) — a atual | App Angular 21 completo (UI + serviços + `supabase/schema.sql` de 60 bytes, inválido — ver abaixo) |
| `frontend/` | `frontend/` (Next.js) | Scaffold Next.js 16.2.4 (16 rotas vazias, `globals.css` Cyber Neural, `auth-store`, `medical-store`) |
| `backend-v3/` | `backend-v3/` (FastAPI) | API clínica: `clinical_graph`, serviços, `vibeshield/`, `requirements.txt`, `Dockerfile` |
| `backend/` | `backend/` (Flask) | Bot WhatsApp Z-API + GPT-4o + `README.md` (status: fundir com o Lyro, Etapa 6) |
| `intelscandoc/` | `intelscandoc-main/` | Módulo de governança: guardrails, FSM, SLA, RLS, OCR/redação, migrations Drizzle 0000–0009 |
| `mobile-flutter/` | `mobile-flutter/` | Esboço Flutter — CONGELADO |
| `supabase/` | `supabase/` da raiz | `schema.sql` **real, 312 linhas** (ver correção à Etapa 1) |
| `CLAUDE.md`, `GUARDRAILS.md`, `SECURITY.md` | Raiz do projeto | Documentos de regras do repo |
| `docker-compose.yml` | Raiz | backend-v3 (8000) + frontend (3000) — referência local |
| `metadata.json`, `clyro-med-logo.png`, `clyro-labs-logo.png` | Raiz | Metadados AI Studio + logos |
| `.gitignore` | Novo (Etapa 2) | Unificado — ver abaixo |
| `angular/.env.example` | Novo (Etapa 2) | `NG_APP_SUPABASE_URL`, `NG_APP_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` |
| `intelscandoc/.env.example` | Novo (Etapa 2) | `VITE_SUPABASE_*`, `SUPABASE_*`, `LOVABLE_*` |
| `frontend/.env.example`, `backend-v3/.env.example`, `backend/.env.example` | Originais, mantidos | Já estavam completos e sem valores reais |
| `SEGREDOS.md`, `AGENT-CORE.md`, `ETAPA2.md`, `README.md` | Novos (Etapa 2) | Este relatório + manual de segredos + referência do Agent Core |

---

## O que foi removido / alterado

| Item | Ação | Motivo |
|---|---|---|
| Cópia da raiz do Angular (`src/`, `package.json`, `index.html`, `index.tsx`, `angular.json`, `tsconfig.json`) | **Descartada** | Duplicata — a cópia aninhada é a atual (tem `verification.service.ts`). O `staging/` continua com as duas. |
| `vercel.json` e `package.json` da raiz | Descartados | Idênticos aos da cópia aninhada (conferido por `diff`) — a versão em `angular/` prevalece. |
| 7 arquivos `.env` / `.env.local` | **Excluídos** (não copiados) | Conteúdo nunca lido; considerados comprometidos (viajaram em ZIPs). |
| `trivy_report.txt`, `trivy_report_utf8.txt` | **Excluídos** | O relatório de varredura capturou trechos de segredos do `.env` antigo (string de conexão do banco). Ficam só no `staging/` como referência — nunca copiar para repositório. |
| `.angular/`, `.vercel/`, `.vscode/`, `.lovable/`, `.next/`, `__pycache__/`, `node_modules/`, `.venv/`, `dist/`, `.git/` | **Excluídos** | Cache de build, vínculo local com plataformas e dependências. Cobertos pelo `.gitignore`. |
| `angular/src/environments/environment.ts`, `environment.prod.ts`, `environment.development.ts` | **Sanitizados** | URL + anon key do Supabase hardcoded → leitura de variável de ambiente (`NG_APP_SUPABASE_URL`, `NG_APP_SUPABASE_ANON_KEY`, via `import.meta.env`). Valores substituídos — nenhum segredo resta nesses arquivos (conferido por busca). |
| `angular/.gitignore` | Ajustado | A linha `/src/generated/prisma` foi removida do ignore: o cliente Prisma gerado é órfão (não há `schema.prisma`) e é a única cópia existente — a Etapa 3 decide regenerar ou remover. |
| README da raiz | Substituído | O original era idêntico ao da cópia aninhada (README do app AI Studio). A raiz agora tem um `README.md` novo, do repositório unificado; o original continua em `angular/README.md`. |

## Correção à Etapa 1 — o `schema.sql` existe

A Etapa 1 afirmou que `supabase/schema.sql` estava vazio (0 linhas). **Está
corrigido:** o `schema.sql` **da raiz** tem **312 linhas e é real** — tabelas
`users`, `face_embeddings` (pgvector), `health_records`, `consultations`,
`predictive_reports`, `audit_log`, view `anonymized_health_stats`
(k-anonymity k=5), função `match_face_embedding`, RLS por papel, mais as
extensões v3 (`patients`, `vital_signs_derived` particionada por tempo,
`check_in_sessions`, `clinical_alerts`, `model_predictions`). Sem segredos
nele (conferido).

O arquivo vazio/inválido é o `schema.sql` **da cópia aninhada**
(`angular/supabase/schema.sql`, 60 bytes de conteúdo binário, inválido) —
mantido como está dentro de `angular/` e registrado aqui. Consequência para
a Etapa 3: **não é preciso criar o schema do zero** — é validar e aplicar
o `supabase/schema.sql` da raiz (e decidir o destino do arquivo inválido
dentro de `angular/`).

## Segredos — resumo (sem valores)

- **Nada foi rotacionado** (decisão do Bruno). Nenhum valor de segredo está
  neste repositório.
- **Removido do código:** URL + anon key do Supabase em
  `angular/src/environments/` (3 arquivos). O código agora lê variáveis de
  ambiente de build (`NG_APP_*`). **Pendente (Etapa 3): validar o build
  com as variáveis definidas.**
- **A rotacionar/criar quando chegar a hora (ver `SEGREDOS.md`):** anon key
  e service role key do Supabase, senha do Postgres (vazou no relatório de
  varredura), JWT secret, Gemini, OpenAI, Z-API (3 credenciais), Lovable
  API key e cron secrets, Resend (Lyro), IBM Quantum token (só se o
  quantum for mantido).
- **Prioridade 1:** senha do Postgres + anon key do Supabase.
- **Atenção:** o `guardrails.test.ts` do intelscandoc contém um token JWT
  **fictício** de teste (fixture para testar a redação de segredos) — não é
  segredo real e foi mantido.
- **Atenção:** o `.env` do intelscandoc e os 6 `.env` do clyro-med-beta
  ficaram no `staging/` (nunca lidos, nunca copiados).

## `.env.example` unificados (um por serviço)

| Serviço | Arquivo | Variáveis |
|---|---|---|
| Angular | `angular/.env.example` (novo) | `NG_APP_SUPABASE_URL`, `NG_APP_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` |
| Next.js | `frontend/.env.example` (original) | `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `NEXT_PUBLIC_API_URL`, `GOOGLE_CLIENT_*`, `QUANTUM_SERVICE_URL`, `IBM_QUANTUM_TOKEN`, flags `NEXT_PUBLIC_ENABLE_*` |
| FastAPI | `backend-v3/.env.example` (original) | `SUPABASE_*`, `GEMINI_API_KEY`, `IBM_QUANTUM_TOKEN`, `QUANTUM_BACKEND`, `JWT_SECRET_KEY`, `REDIS_URL`, `DEBUG` |
| Flask | `backend/.env.example` (original) | `OPENAI_API_KEY`, `ZAPI_INSTANCE_ID`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN`, `PORT` |
| Intelscan | `intelscandoc/.env.example` (novo) | `VITE_SUPABASE_*`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `LOVABLE_API_KEY`, `LOVABLE_SEND_URL`, `LOVABLE_CRON_SECRET*` |

**Inconsistências conhecidas (Etapa 3):** o `gemini.service.ts` do Angular lê
`process.env.API_KEY` (não existe no browser); o `frontend/src` não lê
nenhuma variável de ambiente hoje (o `.env.example` dele é aspiracional —
o `medical-store.ts` importa `@/lib/supabase/client`, que não existe).

---

## Novo requisito do Bruno — middleware e guardrails (registrado, NÃO implementado)

**Requisito (10/12/2026):** implantar técnicas de middleware e guardrails,
por se tratar de dados sensíveis dos usuários. **Nesta Etapa 2 nada disso
foi implementado** — a etapa é só higiene. O mapa abaixo diz onde cada peça
vai morar e em qual etapa ela é implementada.

| Peça | Onde vai morar | Ativo de partida | Etapa |
|---|---|---|---|
| Middleware de **autenticação** (quem é você) | `frontend/` (Next.js middleware + `auth-store`) e `backend-v3` (dependências FastAPI) | `auth.service.ts` (Angular, Supabase Auth), `session.tsx` (intelscandoc, 13 papéis) | 3 |
| Middleware de **autorização/RBAC** (o que você pode ver) | `backend-v3` (enforcement no servidor) + RLS no Supabase | `permission.service.ts` (Angular — hoje só client-side, **não** é enforcement), `security-rules.ts` + `auth-middleware.ts` (intelscandoc), `supabase/schema.sql` (políticas RLS já escritas) | 3 |
| Middleware de **auditoria** (quem acessou o quê, quando) | `backend-v3` + tabela `audit_log` | `audit_log` (schema), `process_events` com hash chain (intelscandoc), `log_audit_trail` (hoje só `logger.info` — precisa escrever no banco) | 4–5 |
| Middleware de **segurança de borda / WAF** | `backend-v3/app/security/vibeshield/` | `sentinel.py` (REAL — regex SQLi/XSS, bloqueio de user-agent) | 5 |
| **Guardrails de entrada da IA** (injeção, PII, DLP, rate limit) | `backend-v3` (antes do `clinical_graph`) | `intelscandoc/src/lib/guardrails.ts` (REAL — injeção PT/EN/ES, `maskPII`, DLP, `ABSTAIN_BELOW = 0.6`, rate limit 20/min) | 4–5 |
| **Guardrails de saída da IA** (abstenção, revisão humana, DLP) | `backend-v3` (depois do `clinical_graph`, antes de responder) | `critic_node.py` (REAL — regex de CPF + keywords proibidas), `review-rules.ts` + `workflow.ts` (SLA auto 30 min / humano 3 dias) | 4–5 |
| **Redação de documentos** (antes de qualquer dado ir para a IA) | Pipeline de ingestão de laudos | `redact-client.ts` (REAL — pdfjs + tesseract OCR, tarja em CPF/CNPJ/RG/e-mail/telefone/cartão; só páginas tarjadas vão para a IA) | 4–5 |
| **RLS / isolamento por tenant** | Supabase (único) | `supabase/schema.sql` (políticas por papel) + migrations 0001/0004/0007 do intelscandoc (tenant, papéis) | 3–4 |
| **Consentimento LGPD** | `backend-v3` + fluxos de cadastro | Consentimento do bot Flask (`backend/app.py`) e `compliance_service.py` (hoje scaffold) | 8 |

**Princípios que a implementação deve respeitar (vindos dos `AGENTS.md` e
`GUARDRAILS.md` lidos):** IA é consultiva, nunca autoritativa; nenhuma saída
de IA clínica sem revisão humana e trilha de auditoria; originais de laudos
nunca vão para o modelo (só páginas redigidas); dados sensíveis (art. 11 da
LGPD) exigem consentimento explícito registrado; WhatsApp só carrega
agendamento/lembretes/status — nunca laudo, vital ou diagnóstico.

## Visual — decisão registrada

**Manter o tema escuro "Cyber Neural"** (fundo `#0A192F`, ciano neon) — é o
design system a preservar (decisão do Bruno, 10/12/2026). O "Clean Tech"
claro do documento de análise **não** é mais a direção. Impacto: o
`frontend/src/app/globals.css` já é Cyber Neural; o Angular usa o mesmo
tema; a unificação visual da Etapa 3 parte daí (e não do Clean Tech).

## Pendências para a Etapa 3 (esqueleto + dados)

A Etapa 3 usa `frontend/` como esqueleto único, o projeto Supabase ativo e
o `supabase/schema.sql` da raiz. O que ela precisa resolver (levantado nas
Etapas 1 e 2):

1. **Fazer o que existe voltar a subir** (primeira semana): criar o pacote
   `backend-v3/app/api/v1/endpoints/` (6 routers referenciados, 0
   implementados); criar `frontend/src/components/ui/` e
   `frontend/src/lib/supabase/` (ou remover os imports); validar o
   `schema.sql` da raiz e aplicá-lo no Supabase ativo.
2. **Validar o build do Angular** com `NG_APP_SUPABASE_URL` /
   `NG_APP_SUPABASE_ANON_KEY` definidas (a sanitização da Etapa 2 não foi
   testada com build — build não faz parte da Etapa 2).
3. **Unificar os schemas:** `supabase/schema.sql` (Clyro Med) +
   migrations Drizzle do intelscandoc (identidade, tenants, auditoria) em
   um só projeto Supabase, com RLS por papel (paciente/cuidador/médico/admin).
4. **Login/registro funcionando** com a identidade do Intelscan (WebAuthn/
   passkey real; comparação facial e gov.br são simulados — não prometer
   como reais).
5. **Corrigir o bug `gemini` indefinido** em `reasoning_node.py` e o
   `HEALTHCHECK` sem `curl` no Dockerfile do `backend-v3`.
6. **Decidir o destino do `angular/supabase/schema.sql`** (arquivo binário
   inválido de 60 bytes) — remover ou substituir pelo schema da raiz.
7. **Alinhar `GEMINI_API_KEY` no Angular** (`gemini.service.ts` lê
   `process.env.API_KEY`, que não existe no browser).
8. **Novo deploy Vercel** (o projeto `"clyromed"` está desligado) — Etapa 9,
   com as variáveis de ambiente do item 12 de `SEGREDOS.md`.
9. **Fusão Lyro + `backend/` Flask** — Etapa 6 (não Etapa 3).
10. **Middleware e guardrails** — Etapas 4–5 (ver tabela acima).

## Verificações feitas nesta etapa

- Estrutura: 316 arquivos, 9,5 MB; `staging/` e ZIPs intactos (nada apagado).
- `.env` / `.env.local`: **zero** no repositório limpo (só 5 `.env.example`).
- Diretórios proibidos (`node_modules`, `.venv`, `.git`, `dist`, `.next`,
  `__pycache__`, `.angular`, `.vercel`, `.lovable`): **zero** no repositório.
- Segredos: busca por padrões de URL do Supabase e de token JWT no
  repositório limpo — nenhum valor real encontrado (só placeholders
  `SEU-PROJETO` / `SUA-CHAVE` nos `.env.example` e o token fictício de
  teste em `intelscandoc/src/lib/guardrails.test.ts`).
- `angular/src/environments/` (3 arquivos): reescritos e conferidos — sem
  URL e sem chave; com leitura de `NG_APP_*`.
- `vercel.json` e `package.json` (raiz vs. aninhado): idênticos (`diff`) —
  a versão em `angular/` prevalece.
- Nada instalado, executado, buildado ou publicado. Git local, sem remote.

## Referências

- Análise e plano: documento de análise da meta Clyro Med (seções Etapa 1 e §5).
- Código de origem (intacto): `~/workspace/clyro-med/staging/` e os ZIPs
  em `~/workspace/clyro-med/`.
- Agent Core (VibeShield): `AGENT-CORE.md` (arquivos em
  `~/workspace/user/files/`, não copiados).
- Segredos: `SEGREDOS.md` (manual de rotação, sem valores).
