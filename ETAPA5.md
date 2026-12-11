# Etapa 5 — Plano do Arquiteto: API clínica (Clyro Med)

**Data:** 11/12/2026. **Base:** `ETAPA4.md` (resultado da Etapa 4),
`ETAPA3.md` §7 (pontos de integração da API clínica) e §8 (o que continua
scaffold/mock), `SEGREDOS.md`.
**Regras da etapa:** nunca ler `.env`/`.env.local` nem
`trivy_report*.txt`; nunca reproduzir valores de segredos; acesso ao
Supabase só por via provisionada (conector ou credencial no cofre
seguro); nada de dado sensível (documentos pessoais, senhas) sem
aprovação do Bruno antes; sem deploy (Vercel só na Etapa 9, depois de
revisão do Revisor/QA, teste e aprovação do Bruno por cartão); pushes
só como snapshot para a main, depois da aprovação do Revisor/QA e do
Bruno.

## Ponto de partida (o que a Etapa 4 deixou pronto)

- Migração `supabase/migrations/20261210_etapa4_governanca.sql` criada
  (14 tabelas, 39 políticas RLS, 13 funções, 11 triggers), **não
  aplicada** no Supabase live; `supabase/APLICAR.md` com ordem,
  verificação e reversão.
- Middleware de auditoria (`backend-v3/app/middleware/audit.py`) e
  guardrails portados (`backend-v3/app/services/guardrails.py`,
  `run_guarded_json`, `review_rules.py`, `human_review.py`) plugados
  antes de cada chamada ao `gemini_service`; FSM de `consultations`
  espelhada nos endpoints; revisão humana nos endpoints de
  `diagnostics`.
- Angular corrigido (`.from('users')`, snake_case, sem senha
  placeholder); foto base64 não persistida; upload de avatar pendente.
- `health.py` já lê/escreve no Supabase via
  `app.core.supabase_client` (503 sem Supabase, nunca mock de dados);
  `biometrics`, `compliance` e `data-portal` ainda são mock/simulados;
  `rag_service` tem FHIR mock de um paciente; `multimodal_node` usa
  `MockRPPGEngine`; `predictive_service` tem TODO de modelo XGBoost/
  SHAP; chave do Gemini ainda vai para o bundle
  (`angular/src/services/gemini.service.ts`).
- Pendências herdadas da Etapa 4: abstenção inativa (falta
  `confidence_of` no output do Gemini); scheduler do
  `escalate_overdue_auto` só manual (POST `/reviews/escalate`); teste
  de execução pendente (subir o backend, `audit_log`, injeção
  bloqueada).

## Trilha 1 — API clínica FastAPI

- **A1 — Aplicar e verificar a migração da Etapa 4 no Supabase.**
  Arquivos: `supabase/migrations/20261210_etapa4_governanca.sql`,
  `supabase/APLICAR.md`. Pronto quando: as queries de verificação do
  `APLICAR.md` passam (14 tabelas, 39 políticas, 13 funções, 11
  triggers); nenhuma tabela urbanística criada; nenhum dado sensível
  lido ou alterado na aplicação.
- **A2 — Biometria real.** Arquivos:
  `backend-v3/app/services/biometrics_service.py`,
  `backend-v3/app/api/v1/endpoints/biometrics.py`. Pronto quando:
  `enroll`/`verify`/`liveness` usam extração real de embedding e o
  RPC `match_face_embedding`, persistem em `face_embeddings` e
  `liveness_checks`, preenchem `users.face_embedding_id` e só marcam
  `biometric_verified = true` após liveness real; nenhuma resposta
  carrega `mock: true`.
- **A3 — Compliance real (LGPD).** Arquivos:
  `backend-v3/app/services/compliance_service.py`,
  `backend-v3/app/api/v1/endpoints/compliance.py`. Pronto quando:
  `POST /consents` grava de fato em `user_consents`,
  `GET /portability/{user_id}` devolve os dados reais do usuário e
  `POST /erasure/{user_id}` aplica `deleted_at` (sem DELETE direto,
  conforme decisão da Etapa 4); portabilidade/apagamento só do próprio
  usuário ou por ADMIN.
- **A4 — Data-portal real.** Arquivos:
  `backend-v3/app/services/data_portal_service.py`,
  `backend-v3/app/api/v1/endpoints/data_portal.py`. Pronto quando:
  `/stats` e `/trends` leem a view `anonymized_health_stats`
  (k-anonimato `>= 5` mantido) e `/export` despacha um job real;
  nenhuma resposta carrega `mock: true` nem "Exportação simulada".
- **A5 — Preditivo real + confiança para abstenção.** Arquivos:
  `backend-v3/app/services/predictive_service.py`,
  `backend-v3/app/api/v1/endpoints/diagnostics.py`,
  `backend-v3/app/services/gemini_service.py`. Pronto quando: o
  relatório/predição persiste em `predictive_reports` e
  `model_predictions`; o modelo real (ou fallback determinístico
  documentado, sem fingir que é o modelo) está ligado; o output
  estruturado do Gemini fornece `confidence_of` ao
  `run_guarded_json`, ativando a abstenção (`ABSTAIN_BELOW = 0.6`)
  deixada inativa na Etapa 4.
- **A6 — RAG real.** Arquivos:
  `backend-v3/app/services/rag_service.py`,
  `backend-v3/app/agents/clinical_graph/multimodal_node.py`. Pronto
  quando: o FHIR mock de um paciente é trocado por `health_records`
  reais (só com consentimento registrado em `user_consents`); o
  `MockRPPGEngine` é ligado ao rPPG real ou fica documentado como
  simulação explícita, sem se passar por medição real.
- **A7 — Proxy do Gemini no backend (chave fora do bundle).**
  Arquivos: `backend-v3/app/api/v1/endpoints/diagnostics.py` (ou
  novo `ai.py`), `backend-v3/app/services/gemini_service.py`,
  `angular/src/services/gemini.service.ts`, `frontend/.env.example`.
  Pronto quando: existe endpoint autenticado no FastAPI que chama o
  Gemini via `run_guarded_json`; nenhuma chave do Gemini permanece no
  código do navegador (Angular ou frontend); a chave vive só no
  servidor, via variável provisionada.
- **A8 — Agendamento do `escalate_overdue_auto`.** Arquivos:
  `backend-v3/app/api/v1/endpoints/diagnostics.py` (POST
  `/reviews/escalate` já existe, manual). Pronto quando: o mecanismo
  de agendamento está decidido (cron do host/Render ou equivalente) e
  ativo, com registro em `audit_log` a cada disparo; sem scheduler
  improvisado dentro do processo da API.
- **A9 — Gate de execução do backend.** Arquivos:
  `backend-v3/app/main.py`, `backend-v3/app/middleware/audit.py`,
  `backend-v3/app/services/guardrails.py`. Pronto quando, com o
  backend subido (dependências instaladas e variáveis via cofre
  provisionado, nunca lendo `.env`): `create_app()` monta os
  middlewares; uma requisição grava linha no `audit_log`; um prompt
  com injeção é bloqueado antes do Gemini; JWT ausente responde 401
  e segredo JWT não configurado responde 503.

## Trilha 2 — Storage e biometria

- **B1 — Buckets do Storage e políticas.** Arquivos: nova
  `supabase/migrations/20261210_etapa5_storage.sql` (ou data da
  execução), `supabase/APLICAR.md`. Pronto quando: buckets `avatars`
  e `clinical-documents` criados (privados, acesso por URL assinada);
  políticas de Storage aplicadas — dono lê/escreve o próprio,
  médico lê os dos seus pacientes, ADMIN tudo; nenhum bucket público
  expõe dado sensível.
- **B2 — Upload de avatar.** Arquivos:
  `frontend/src/app/profile/page.tsx`,
  `angular/src/services/auth.service.ts`,
  `backend-v3/app/api/v1/endpoints/` (endpoint ou URL assinada).
  Pronto quando: o upload grava no bucket `avatars` e persiste a URL
  em `users.avatar_url`; o placeholder base64 some do fluxo de
  cadastro (pendência da Etapa 4, A1); avatar antigo é substituído,
  não duplicado.
- **B3 — Liveness real no cadastro.** Arquivos:
  `angular/src/.../register.component.ts` (verificação hoje mock),
  `backend-v3/app/api/v1/endpoints/biometrics.py`. Pronto quando: o
  cadastro chama `POST /biometrics/liveness`, grava em
  `liveness_checks` e só então marca `biometric_verified = true`;
  falha de liveness impede a marcação, sem fallback silencioso para
  mock.
- **B4 — Documentos clínicos com redação.** Arquivos:
  `backend-v3/app/services/` (serviço de documentos),
  `backend-v3/app/api/v1/endpoints/` (endpoint de upload),
  tabela `clinical_documents` (Etapa 4). Pronto quando: o upload
  preenche `pii_found`, `redaction` e `redacted_paths`; só as páginas
  redigidas vão para a IA; o original fica restrito ao dono, ao
  médico do paciente e ao ADMIN.
- **B5 — Passkeys e MFA.** Arquivos:
  `angular/src/services/verification.service.ts`,
  `backend-v3/app/api/v1/endpoints/auth.py` (ou novo `security.py`),
  tabelas `webauthn_credentials`, `webauthn_challenges`,
  `mfa_sessions` (Etapa 4). Pronto quando: registro e login com
  passkey funcionam fim a fim e a sessão com MFA verificado é
  registrada em `mfa_sessions`; desafio expirado ou reutilizado é
  rejeitado.

## Trilha 3 — Cliente API no frontend

- **C1 — Módulo cliente da API.** Arquivos:
  `frontend/src/lib/api/client.ts` (novo),
  `frontend/src/lib/supabase/client.ts`,
  `frontend/.env.example` (`NEXT_PUBLIC_API_URL` já existe).
  Pronto quando: cada chamada ao FastAPI anexa
  `Authorization: Bearer <jwt>` da sessão Supabase, com renovação de
  sessão e tratamento de 401; erros padronizados (rede, 401, 403,
  422, 5xx); nenhum segredo no bundle.
- **C2 — Ligar as 14 rotas SCAFFOLD ao cliente API.** Arquivos:
  `frontend/src/app/admin/page.tsx`,
  `appointments/page.tsx`, `biometrics/page.tsx`,
  `data-portal/page.tsx`, `exams/page.tsx`, `geriatrics/page.tsx`,
  `imc/page.tsx`, `predictive/page.tsx`, `profile/page.tsx`,
  `quantum/page.tsx`, `records/page.tsx`, `reports/page.tsx`,
  `telemedicine/page.tsx`, `vault/page.tsx`,
  `frontend/src/components/scaffold-placeholder.tsx`,
  `frontend/src/lib/medical-store.ts` (hoje lê `predictive_reports`
  direto do Supabase). Pronto quando: cada rota exibe dados reais
  vindos do FastAPI via C1 (ou documenta, rota a rota, por que
  continua placeholder); o `medical-store` passa pelo cliente API;
  nenhum placeholder finge ser dado real.
- **C3 — Páginas de biometria e perfil ligadas à API.** Arquivos:
  `frontend/src/app/biometrics/page.tsx`,
  `frontend/src/app/profile/page.tsx`. Pronto quando: enrol/verify/
  liveness chamam `/biometrics/*` via C1 e o avatar usa o upload de
  B2; estados de sucesso, falha e "não verificado" distintos na tela.
- **C4 — Frontend e Angular no proxy do Gemini.** Arquivos:
  `frontend/src/` (uso direto do Gemini),
  `angular/src/services/gemini.service.ts`. Pronto quando: nenhuma
  chamada direta ao Gemini parte do navegador; tudo passa pelo proxy
  de A7 via C1; a chave some do bundle (verificação por grep).
- **C5 — Estados de erro, loading e configuração ausente.**
  Arquivos: rotas da Trilha 3. Pronto quando: cada rota ligada mostra
  loading, erro legível e o aviso de configuração quando Supabase ou
  API não estão configurados; nenhuma tela em branco nem erro de
  importação.
- **C6 — Verificação final e entrega ao Revisor/QA.** Arquivos:
  `git status`/`git diff`, grep de regressão (mock restante,
  `GEMINI_API_KEY` no navegador, `.from('User')`). Pronto quando:
  verificação estática limpa; login/registro reais e uma chamada API
  com JWT válido confirmados no gate de execução; relatório da etapa
  escrito; sem deploy nesta etapa (Vercel só na Etapa 9).

## Fora do escopo desta etapa

- Rotação de segredos (só na Etapa 9, antes do primeiro deploy com
  dados reais — ver `SEGREDOS.md`; decisão do Bruno em 10/12/2026).
- Deploy na Vercel/Render; `payments` (Etapa 8); fusão com o Lyro
  (Etapa 6); verificação de identidade govbr/ICP
  (`identity_verifications`) — tabelas prontas, integração fica para
  etapa posterior; precificação (`PLANS_CONFIG`, `enterprise`).

## Trilha 2 — Execução (11/12/2026, Engenheiro de Dados)

Status: implementado em código + migração escrita; **nada aplicado
no Supabase live** (migração Etapa 5 só em arquivo; aplicação pelo
painel, ver `supabase/APLICAR.md` § Etapa 5). Sem deploy nesta etapa.

- **B1 — Buckets e políticas.** Nova
  `supabase/migrations/20261210_etapa5_storage.sql`: buckets
  `avatars` e `clinical-documents`, privados, com 6 políticas em
  `storage.objects` (dono lê/escreve o próprio avatar; dono/médico
  do paciente/cuidador/ADMIN nos documentos; sem UPDATE/DELETE
  direto em documentos — original imutável). Verificação e
  reversão em `supabase/APLICAR.md` § Etapa 5.
- **B2 — Upload de avatar.** Novo `backend-v3/app/api/v1/endpoints/
  storage.py` (`POST /storage/avatar`, `GET /storage/avatar-url`)
  + `backend-v3/app/services/storage_service.py`: upsert em
  `avatars/<user_id>/avatar.<ext>`, caminho persistido em
  `users.avatar_url` (nunca URL assinada nem base64 — a URL
  assinada de 1 h é resolvida por endpoint). Avatar antigo é
  substituído, não duplicado. Angular:
  `auth.service.ts` ganhou `uploadAvatar()`/`getAvatarUrl()`/
  `getAccessToken()`/`getCurrentUserId()` e `environment.apiUrl`
  (`NG_APP_API_URL`, em `angular/.env.example`); frontend:
  `frontend/src/app/profile/page.tsx` deixou de ser scaffold e
  usa o cliente API (C1) para perfil, avatar e status biométrico,
  com loading/erro/"não configurado".
- **B3 — Liveness real no cadastro.** `biometrics_service.py`
  reescrito sem mock: embedding ArcFace real (InsightFace
  `buffalo_l`, lazy; sem o modelo no servidor, 503 honesto),
  match pelo RPC `match_face_embedding`, liveness determinística
  por presença/qualidade (rosto único, área, nitidez, brilho —
  score nunca aleatório) com persistência em `liveness_checks` e
  selfie no bucket `avatars/<user_id>/liveness/`. `enroll` só
  marca `biometric_verified = true` após liveness aprovada +
  embedding gravado (`face_embeddings` + `users.face_embedding_id`);
  liveness reprovada responde 422 e não marca nada. Angular:
  `register.component.ts` não tem mais o mock de 95% — captura a
  foto, cria a conta e chama `POST /biometrics/liveness` e depois
  `POST /biometrics/enroll` com o JWT; se a liveness falhar, a
  conta existe mas `biometric_verified` fica false e o usuário é
  avisado (sem fallback silencioso). **Limitação declarada:**
  com uma imagem estática, o liveness é presença/qualidade
  (`method: image_quality_presence`, `anti_spoof: limited`) — não
  é anti-spoofing certificado contra foto/vídeo replay; o desafio
  ativo (piscar/virar a cabeça, sequência de frames) fica para
  etapa posterior. `document_path` de `liveness_checks` recebe o
  caminho da selfie no fluxo sem documento (o campo é NOT NULL
  no schema da Etapa 4; verificação govbr/ICP fora de escopo).
- **B4 — Documentos com redação.** Novo
  `backend-v3/app/services/document_service.py` (redação por regex:
  CPF, CNPJ, e-mail, telefone, RG, CNS, CEP; `pii_found` traz só
  tipo + contagem, nunca os valores) + endpoints
  `POST/GET /storage/documents` e
  `GET /storage/documents/{id}/ai-safe` (409 quando a redação não
  foi aplicada — o original nunca vai para a IA). Só documentos
  de texto (.txt/.md/.csv) são redigidos automaticamente; PDF/
  imagem ficam com `redaction = 'nao_aplicada'` e não podem ir
  para a IA até redação manual/OCR. Teste local do redator:
  CPF/e-mail/telefone/CEP detectados e substituídos; `ai-safe`
  bloqueia documento sem redação.
- **B5 — Passkeys e MFA.** Novo
  `backend-v3/app/services/webauthn_service.py` (py_webauthn,
  adicionado ao `requirements.txt`) + endpoints
  `POST /auth/webauthn/register/begin|complete` e
  `POST /auth/webauthn/login/begin|complete` em `auth.py`:
  desafios de uso único (5 min, removidos ao consumir — expirado
  ou reutilizado é rejeitado), credencial em
  `webauthn_credentials`, sessão MFA em `mfa_sessions`
  (`verified_until` +8 h). Configuração via `WEBAUTHN_RP_ID`,
  `WEBAUTHN_RP_NAME`, `WEBAUTHN_ORIGIN` (novos em `config.py`);
  sem biblioteca ou sem configuração, 503 honesto. Angular:
  `verification.service.ts` ganhou `registerPasskey()` e
  `loginWithPasskey()` (WebAuthn real via `navigator.credentials`).

Pendências para o gate de execução (A9): dependências do backend
não estão instaladas nesta VM — subir o backend, instalar
`insightface`/`webauthn` e testar os endpoints com JWT real ainda
precisa acontecer no ambiente de execução; verificação estática
(`py_compile` dos 9 arquivos Python alterados/criados) limpa e o
redator de PII testado. Nenhum segredo lido ou reproduzido; nenhum
`.env` tocado.

## Execução — Trilha 3, C1/C4 (Frontend: cliente API) — 11/12/2026

**Agente:** Frontend (cliente API). **Escopo executado:** C1 (módulo
cliente da API no Next.js) e C4 (Angular no proxy do Gemini). C2
(ligar as 14 rotas), C3 (biometria/perfil) e C5 (estados por rota) são
de outros agentes desta etapa — este trabalho entrega a base que eles
usam (`@/lib/api`, `useApiQuery`, `ApiClientService`).

### C1 — Módulo cliente da API (Next.js)

Arquivos novos em `frontend/src/lib/api/`:

| Arquivo | Papel |
|---|---|
| `client.ts` | `apiFetch`/`apiGet`/`apiPost`/`apiPatch`/`apiDelete`/`apiPostForm`; base `NEXT_PUBLIC_API_URL` (já inclui `/api/v1`); `isApiConfigured()` |
| `errors.ts` | `ApiError` com códigos estáveis: `not_configured`, `unauthenticated`, `forbidden`, `validation`, `not_found`, `server`, `network` |
| `biometrics.ts` | `enrollBiometrics` / `verifyBiometrics` / `checkLiveness` (multipart; `BiometricResult` espelha o modelo do backend) |
| `diagnostics.ts` | `predictRisk`, `generateReport`, `runClinicalWorkflow`, `escalateReviews`, `resolveReview` + proxy de IA (`aiAnalyzeDocument`, `aiTriage`) |
| `compliance.ts` | `updateConsents`, `getPortability`, `executeErasure` |
| `data-portal.ts` | `getDataPortalStats`, `getDataPortalTrends`, `exportDataset` |
| `appointments.ts` | `getAvailability`, `list/create/get/updateConsultation` |
| `health.ts` | `getHealth`/`getReadiness` (públicas, `auth: false`), registros, vitais e pacientes |
| `auth.ts` | `getMe()` (`GET /auth/me` — teste direto de que o Bearer é aceito) |
| `index.ts` | Barril: `import { apiGet, predictRisk, ... } from "@/lib/api"` |
| `use-api.ts` | Hook `useApiQuery(fetcher, deps)` → `{data, error, isLoading, isNotConfigured, refetch}` (apoio a C5) |

Regras do cliente (iguais nos dois frontends):

- **JWT em cada chamada:** `Authorization: Bearer <jwt>` lido da
  sessão do Supabase (`supabase.auth.getSession()`); sem sessão, a
  chamada nem sai da rede e lança `unauthenticated` (401). O único
  token no navegador é o JWT da própria sessão do usuário — nenhum
  segredo (service role, segredo JWT, chave de API) vai para o bundle.
- **Renovação:** em 401 da API, uma renovação de sessão
  (`refreshSession()`) e uma única repetição da chamada; se continuar
  401, lança `unauthenticated`.
- **Erros padronizados:** o `{detail}` do FastAPI vira `ApiError`
  com `status` e mensagem legível; 422 preserva a lista de erros de
  validação; falha de rede (backend fora do ar, CORS) vira `network`.
- **Config ausente:** sem `NEXT_PUBLIC_API_URL`, lança
  `not_configured` NO MOMENTO DA CHAMADA, nunca na importação (não
  quebra build nem renderização estática).
- **Sem `.env` lido:** a base vem de `process.env.NEXT_PUBLIC_API_URL`
  (build-time, como o `supabase/client.ts` já fazia).

### C4 — Angular no proxy do Gemini (fim da chave no bundle)

- **Novo `angular/src/services/api-client.service.ts`** (espelho do
  `client.ts`, com `HttpClient` + `firstValueFrom`): `get/post/patch/
  delete/postForm`, JWT da sessão do Supabase, mesma renovação em
  401 e os mesmos códigos de erro (`api-error.ts`, espelho de
  `errors.ts`). O `HttpClient` já estava provido em
  `angular/index.tsx` (`provideHttpClient()`); nenhum bootstrap foi
  alterado. O serviço cria o próprio cliente Supabase a partir de
  `environment` e lê a sessão do mesmo armazenamento do
  `AuthService` (só leitura do token, sem segundo login).
- **Reescrito `angular/src/services/gemini.service.ts`:** sem
  `@google/genai`, sem chave. `analyzeMedicalDocument(file)` chama
  `POST /ai/analyze-document` (multipart) e `triageSymptoms(symptoms)`
  chama `POST /ai/triage`, via `ApiClientService`. Assinaturas públicas
  preservadas — `neural-calibration.component.ts` e
  `telemedicine.component.ts` não foram alterados e o fallback de
  retorno (`[]` / `'specGeneral'`) em falha foi mantido, com o erro
  registrado com o status; não há mais fallback silencioso para
  chamada direta ao Gemini.
- **Chave removida do bundle:** `geminiApiKey` apagada dos três
  `environment*.ts`; bloco `NG_APP_GEMINI_API_KEY` apagado de
  `angular/.env.example`; `GEMINI_API_KEY` apagada de
  `frontend/.env.example` (a chave vive só no servidor); dependência
  `@google/genai` removida de `angular/package.json` e de
  `frontend/package.json` (nenhum `import` dela restava no código).
  Verificação por grep: nenhum `GoogleGenAI`, `@google/genai`,
  `geminiApiKey` ou `NG_APP_GEMINI_API_KEY` em código; as únicas
  ocorrências restantes da palavra "Gemini" são comentários que
  documentam a remoção e o nome do serviço.
- **`apiUrl` no Angular** (`NG_APP_API_URL`, padrão
  `http://localhost:8000/api/v1`) já havia sido adicionado pelo
  agente B2/B3 durante esta mesma etapa nos três `environment*.ts` e
  em `angular/.env.example`; este trabalho só reutilizou a variável e
  removeu a chave do Gemini.

### Contrato do proxy de IA (dependência de A7)

As rotas ainda **não existem** no backend — o serviço
(`backend-v3/app/services/gemini_service.py`, já com
`analyze_document` e `triage_symptoms` implementados pelo agente da
Trilha 1) precisa ser exposto. Os clientes já chamam este contrato;
enquanto A7 não pousar, o servidor responde 404 e os métodos lançam
`ApiError` `not_found` (sem fallback para chamada direta):

- `POST /api/v1/ai/analyze-document` — multipart, campo `file`
  (imagem do exame); autenticação obrigatória; resposta
  `{markers: string[], confidence, abstained, guard_flags}`.
- `POST /api/v1/ai/triage` — JSON `{symptoms: string}`;
  autenticação obrigatória; resposta `{specialty_key: string}`
  (snake_case, como o serviço devolve — os clientes aceitam também
  `specialtyKey`); valores: `specCardio`, `specNeuro`, `specDerma`,
  `specOrtho`, `specPsych`, `specNutri`, `specGeneral`, `specPediat`.
  Com abstenção (confiança < 0,6) o backend devolve `specGeneral`
  com `abstained: true`.

### Verificação feita

- Grep de regressão: sem `@google/genai` / `GoogleGenAI` /
  `geminiApiKey` / `NG_APP_GEMINI_API_KEY` / `GEMINI_API_KEY` em
  código-fonte; `package.json` dos dois frontends válidos (JSON).
- Conferidos os contratos contra os endpoints reais do backend
  (`biometrics.py`, `diagnostics.py`, `compliance.py`,
  `data_portal.py`, `appointments.py`, `health.py`, `auth.py`,
  `deps.py`): caminhos, métodos, multipart vs JSON e formatos de
  resposta batem com o que os módulos tipam. As respostas de
  biometria/diagnóstico ainda carregam `mock: true` até A2/A5 — os
  módulos repassam o campo e documentam que ele não é prova de
  identidade.
- **Não foi possível rodar `tsc`/`ng build`:** não há
  `node_modules` nos dois frontends e a regra do time proíbe
  instalar/buildar nesta fase. Verificação foi estática (leitura
  dos contratos + grep). O `package-lock.json` não foi regenerado
  após a remoção do `@google/genai` — será atualizado no próximo
  `npm install` (fora desta etapa).
- Observação: o `AGENTS.md` do `frontend/` alerta que este Next.js
  (16.2.4) tem breaking changes e pede leitura de
  `node_modules/next/dist/docs/` antes de escrever código — sem
  `node_modules`, não foi possível ler. O módulo novo não usa
  nenhuma API do Next.js (só `fetch`, `supabase-js` e hooks React),
  então a advertência não afeta este código.

### Pendências para os próximos passos

- **A7 (Trilha 1):** criar as rotas `POST /ai/analyze-document` e
  `POST /ai/triage` no FastAPI conforme o contrato acima, com
  `get_current_user` e `run_guarded_json`.
- **C2/C3/C5:** ligar as 14 rotas e as páginas de biometria/perfil
  ao `@/lib/api` e aplicar `useApiQuery`/estados por rota.
- **Gate de execução (A9):** confirmar com o backend subido que
  `GET /auth/me` via `getMe()` aceita o JWT da sessão e que 401/503
  se comportam como documentado.
- **Commit local:** não feito neste trabalho — o commit com as
  mudanças acima fica para o Revisor/QA (ou para o agente principal
  autorizar), junto da revisão.

## Trilha 1 — Execução (11/12/2026, Engenheiro de Plataforma)

Status: implementado em código + gate de execução passado (11/11);
**nada aplicado no Supabase live** — A1 continua pendente (nesta
sessão não havia acesso provisionado ao Supabase; nenhum dado foi
lido ou alterado no banco). Sem deploy nesta etapa.

- **A1 — Migração da Etapa 4.** NÃO aplicada no live (sem acesso
  provisionado). O procedimento e as queries de verificação já
  estavam em `supabase/APLICAR.md`; a § Etapa 5 nova documenta a
  ordem completa (schema Etapa 3 → migração Etapa 4 → storage →
  `data_export_jobs`).
- **A2 — Biometria real.** Implementada pela Trilha 2 (B3) e
  aproveitada aqui: `biometrics_service.py` (InsightFace ArcFace,
  RPC `match_face_embedding`, `face_embeddings` + `liveness_checks`
  + `users.face_embedding_id`, `biometric_verified` só após liveness
  aprovada). O endpoint `biometrics.py` é o da Trilha 2 (com upload
  da selfie ao Storage); esta trilha não o reescreveu.
- **A3 — Compliance real.** `compliance_service.py` reescrito:
  upsert real em `user_consents` (finalidades validadas),
  `GET /portability/{user_id}` com os dados reais (o vetor de
  embedding nunca é exportado), `POST /erasure/{user_id}` com
  destruição do template biométrico + anonimização do perfil +
  `deleted_at` nas tabelas que têm a coluna; tudo em `audit_log`.
  Endpoints em `compliance.py` com `require_self_or_admin`
  (novo helper em `deps.py`: próprio usuário ou ADMIN, com
  conferência do papel na tabela `users` quando o token não traz).
- **A4 — Data-portal real.** `data_portal_service.py` reescrito:
  `/stats` e `/trends` leem a view `anonymized_health_stats`
  (k >= 5 da view, sem números fixos nem ruído inventado);
  `/export` cria um job REAL em `data_export_jobs` (nova migração
  `supabase/migrations/20261210_etapa5_data_export_jobs.sql`,
  status `queued`) e `GET /export/{job_id}` devolve o status real.
  O worker que gera o arquivo fica para etapa posterior — o job
  `queued` não finge que o arquivo existe.
- **A5 — Preditivo real + confiança.** `predictive_service.py`
  reescrito com modelo DETERMINÍSTICO por regras (`rules-v1.0.0`,
  documentado como tal — não é XGBoost; o TODO de XGBoost/SHAP
  continua pendente, sem dataset de treino no repositório):
  features determinísticas, scores por especialidade como soma
  transparente de contribuições, persistência em
  `predictive_reports` + `model_predictions`. `gemini_service.py`:
  `interpret_risk`/`analyze_symptoms` exigem `confidence` no JSON
  e passam `confidence_of` ao `run_guarded_json` — a abstenção
  (ABSTAIN_BELOW = 0,6) agora funciona; sem Gemini, a interpretação
  é determinística por regras marcada `gemini_configured: false`,
  nunca fingindo ser saída do modelo.
- **A6 — RAG real.** `rag_service.py`: o FHIR mock (`patient-123`)
  foi removido; o contexto vem de `health_records` reais e SÓ com
  consentimento (`user_consents`, purpose
  `tratamento_dados_saude`). `multimodal_node.py`: `MockRPPGEngine`
  renomeado para `SimulatedRPPGEngine` (`source: "rPPG_SIMULADO"`,
  explícito); o workflow aceita `vital_signs` medidos
  (wearable/manual) e os usa em vez da simulação.
  `reasoning_node.py` marca no prompt quando não há consentimento.
- **A7 — Proxy do Gemini.** Novo `backend-v3/app/api/v1/endpoints/
  ai.py`, montado em `/api/v1/ai` (`router.py`): `POST /ai/triage`
  (`{specialty_key, specialtyKey, confidence, abstained}`),
  `POST /ai/analyze-document` (multipart, `{markers, ...}`) e
  `POST /ai/analyze` — todos com `get_current_user` e
  `run_guarded_json`; sem Gemini, 503. Atende o contrato que o
  Angular (`gemini.service.ts`, Trilha 3/C4) e o frontend
  (`lib/api/diagnostics.ts`) já esperavam — a pendência de A7
  registrada pela Trilha 3 está resolvida no backend. A chave
  sumiu do bundle: `NG_APP_GEMINI_API_KEY` removida dos
  `environment*.ts` e do `angular/.env.example` (Trilha 3) e
  `GEMINI_API_KEY` removida do `frontend/.env.example` (a chave
  vive só no servidor, via variável provisionada).
- **A8 — Agendamento.** Decidido: Cron Job do host (Render —
  `render.yaml`, `clyromed-escalate-overdue`, diário 08:00 UTC)
  rodando `backend-v3/scripts/escalate_overdue.py` (RPC
  `escalate_overdue_auto` + registro em `audit_log` a cada
  disparo). Sem scheduler dentro do processo da API. Até o deploy
  (Etapa 9), o disparo continua manual (`POST
  /diagnostics/reviews/escalate`, ADMIN).
- **A9 — Gate de execução.** Backend subido em venv isolado
  (dependências mínimas instaladas só para o teste; sem
  InsightFace/OpenCV/Qiskit — o app sobe sem eles e só os
  serviços que precisam deles respondem 503). Script do gate em
  `workspace/.jarvis/workflow-runs/workflow-run-0c14e97251114c8d813ac1ea852d232f/work/gate_etapa5.py`:
  **11/11 checks passaram** — `create_app()` monta middlewares,
  `/health` 200, `/health/ready` degraded sem Supabase, rota
  protegida sem JWT → 401, JWT secret no placeholder → 503,
  `/ai/triage` sem Gemini → 503, injeção bloqueada antes do
  modelo (`run_guarded_json` 422, `call_model` nunca chamado),
  abstenção ativa (confidence 0,4 → `abstained: true`), `/predict`
  determinístico (duas chamadas idênticas, sem `mock`), workflow
  com vitais medidos usa `wearable` e sem eles marca
  `rPPG_SIMULADO`. **Parcial:** a escrita em `audit_log` por
  requisição não pôde ser verificada sem Supabase (o middleware
  existe desde a Etapa 4 e é no-op sem client); a confirmação
  real depende de A1 (aplicar a migração) e de um login/registro
  com JWT válido contra o banco live.
- **Regressão:** `test_langgraph.py` roda até o fim (workflow
  completo, source `rPPG_SIMULADO`, fallback por regras sem
  Gemini). Grep: nenhuma chave Gemini no navegador, nenhum
  `mock: true` nas respostas de A3/A4/A5, nenhum `.from('User')`.
  Aviso: `google-generativeai` está descontinuado (FutureWarning
  no gate) — migrar para `google-genai` numa etapa posterior.

### Pendências da Trilha 1

- **A1:** aplicar as migrações no Supabase live (painel, SQL
  Editor) e rodar as verificações — precisa de acesso provisionado
  ou do Bruno.
- **A9 (resto):** com o banco aplicado, confirmar a linha em
  `audit_log` por requisição, login/registro reais e uma chamada
  API com JWT válido; confirmar o worker de exportação (job
  `queued` → `done`) e o anti-spoofing dedicado de liveness.
- **XGBoost/SHAP:** sem modelo treinado nem dataset — decidir com
  o Bruno se o modelo por regras (A5) basta para o MVP ou se há
  treino a fazer.
- **Commit local:** não feito — fica para o Revisor/QA junto da
  revisão (regras do time: commit após revisão).
