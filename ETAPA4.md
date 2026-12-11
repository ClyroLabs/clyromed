# Etapa 4 — Plano do Arquiteto: schema unificado e middleware/guardrails

**Data:** 10/12/2026. **Base:** `ETAPA3.md` §5 (schema unificado) e §7
(middleware/guardrails), `SEGREDOS.md`, `supabase/APLICAR.md`.
**Regras da etapa:** só verificação estática; nada de `npm/pip install`,
build, servidor, deploy ou aplicação de SQL no Supabase live; nunca ler
`.env`/`.env.local` nem `trivy_report*.txt`; nunca reproduzir segredos.

## Decisões do Arquiteto

1. **Migração separada, não reescrita do `schema.sql`.** O `schema.sql`
   (311 linhas) continua canônico para projeto novo/vazio e não é
   reexecutável (ETAPA3 §4.1, gap nº 10). A Etapa 4 cria
   `supabase/migrations/20261210_etapa4_governanca.sql`, na ordem do
   §5.4: extensões → `tenants` + `user_roles` + helpers → novas tabelas →
   `ALTER TYPE user_role ADD VALUE 'CAREGIVER'` → FKs → RLS → funções e
   triggers → view corrigida → verificação.
2. **Nada do domínio urbanístico é portado.** Não entram `processes`,
   `stage_slas`, `zoning_rules`, `gis_layers`, `gis_features`, `permits`,
   `caixa_reviews`, `checklist_items`, `requirements`. `payments` fica
   para a Etapa 8.
3. **Núcleo clínico manda; intelscandoc entra só como padrão de
   governança** (multi-tenant, papéis, auditoria imutável, guardrails de
   IA, revisão humana, chat). Referências: `intelscandoc/drizzle/migrations/`
   `0000`, `0001`, `0002`, `0005`, `0006`, `0008`, `0009` e
   `intelscandoc/src/lib/guardrails.ts`.
4. **Criação de perfil:** portar o padrão `handle_new_user` (trigger em
   `auth.users`, migração 0000) em vez de depender só do
   `ensureUserProfile` do cliente (`frontend/src/lib/supabase/auth.ts`);
   o cliente continua como fallback. Sem o trigger, a política INSERT em
   `users` é obrigatória.
5. **DELETE direto:** provável decisão é não ter DELETE direto; exclusão
   via `deleted_at` + Etapa 8/LGPD (a decidir na execução, §5.3).
6. **Correção Angular é mais que o nome da tabela.** O `insert` atual
   usa campos camelCase (`firstName`, `photoUrl`) e um `password`
   placeholder, mas `users` usa snake_case (`first_name`, `avatar_url`)
   e não tem coluna de senha. Mapear todos os campos e alinhar os
   metadados do `signUp` com o padrão do frontend (`first_name` /
   `last_name`).
7. **Já resolvido — não é tarefa desta etapa:** `SEGREDOS.md` §5 já
   está corrigido (commit `d193a94`): `JWT_SECRET_KEY` é o JWT Secret do
   projeto Supabase, não um valor aleatório.
8. **Fora do escopo desta etapa:** o módulo cliente da API no frontend
   (anexar `Authorization: Bearer <jwt>`) é Etapa 5, conforme ETAPA3 §7;
   e nada é aplicado no Supabase live nesta etapa.

## Trilha 1 — Schema unificado

- S1 — Migração Etapa 4: `tenants` + `user_roles` + helpers.
- S2 — Tabelas de governança/identidade: `user_consents`,
  `identity_verifications`, `liveness_checks`, `webauthn_credentials` +
  `webauthn_challenges`, `mfa_sessions`, `security_events` (imutável).
- S3 — Tabelas de IA/revisão/documentos/chat: `ai_runs`,
  `human_reviews`, `clinical_documents`, `chat_threads` +
  `chat_messages` (+ trigger `record_chat_closure` adaptado).
- S4 — Papéis e FKs: `CAREGIVER` no enum; FK
  `users.face_embedding_id` e `patients.tenant_id → tenants(id)`;
  decisão sobre DELETE.
- S5 — RLS completo: INSERT em `users`, RLS nas 5 tabelas v3, matriz
  §5.3 por papel em todas as tabelas novas.
- S6 — Funções/triggers: `handle_new_user` adaptado, hash chain no
  `audit_log`, FSM `enforce_status_transition` em
  `consultations.status`, `escalate_overdue_auto` adaptado.
- S7 — View `anonymized_health_stats`: `birth_date`, faixa etária
  real, k-anonimato `>= 5`, decisão sobre `region`.
- S8 — Verificação estática + `APLICAR.md` Etapa 4: queries de
  verificação adaptadas, ordem de aplicação, bloco de reversão.

## Trilha 2 — Middleware/guardrails

- M1 — Middleware de auditoria no FastAPI (`backend-v3/app/main.py`):
  registrar cada requisição no `audit_log`, com IP fora da hash chain
  (padrão intelscandoc 0002). `sentinel.py` (WAF) já existe e não muda.
- M2 — Portar os guardrails `aiJson` do intelscandoc
  (`src/lib/guardrails.ts`) para Python:
  `backend-v3/app/services/guardrails.py` — detecção de injeção,
  mascaramento de PII, DLP de saída, abstenção (`ABSTAIN_BELOW = 0.6`),
  rate limit (`ai_calls_last_minute`, 20/min).
- M3 — Plugar os guardrails **antes** de cada chamada ao
  `gemini_service` (`reasoning_node.py`, `diagnostics.py`,
  `predictive_service.py` e demais chamadores), com telemetria em
  `ai_runs` (status, latência, `guard_flags`). O `critic_node.py`
  (determinístico) continua como camada de crítica do `clinical_graph`.
- M4 — FSM + revisão humana no backend: acionar
  `enforce_status_transition` e `human_reviews` /
  `escalate_overdue_auto` nos endpoints de `consultations` e
  `diagnostics`.
- M5 — Verificação estática final da Etapa 4 (todas as trilhas): `git
  diff`/`git status`, grep de regressão, confirmação de que nada foi
  aplicado no Supabase live.

## Trilha 3 — Correção Angular

- A1 — `angular/src/services/auth.service.ts`: trocar `.from('User')`
  por `.from('users')`; mapear o insert para as colunas reais de
  `users` (snake_case); remover o `password: 'HASHED_BY_SUPABASE'` e o
  placeholder de foto base64; alinhar metadados do `signUp`.
- A2 — Varredura estática no Angular: nenhum outro `.from('User')` ou
  referência a tabela/campo inexistente em `angular/src`; conferir
  `saas.types.ts` e demais serviços.

## Trilha 3 — Execução (A1/A2, 10/12/2026)

- **A1 concluída** em `angular/src/services/auth.service.ts`:
  `.from('User')` → `.from('users')`; insert mapeado para as colunas
  reais de `users` (`id`, `email`, `first_name`, `last_name`, `role`,
  `plan_id: 'free'`, `crm`, `specialty`, `avatar_url: null`,
  `biometric_verified: false`); removidos `password:
  'HASHED_BY_SUPABASE'` e o placeholder `photoUrl:
  'base64_photo_placeholder'`; metadados do `signUp` em snake_case
  (`first_name`, `last_name`, `role`, `crm`, `specialty`), no mesmo
  padrão de `frontend/src/lib/supabase/auth.ts`, para o trigger
  `handle_new_user` e o fallback `ensureUserProfile` lerem os mesmos
  campos. A foto capturada (data URL base64) não é persistida em
  `avatar_url` — não há upload para o Storage neste fluxo; o upload de
  avatar fica para a Etapa 5. `biometric_verified` começa `false`: a
  verificação no cadastro é mock (`register.component.ts`) e a
  verificação real (liveness) ainda não está integrada ao frontend.
  `mockUserLogin` passa a usar a foto do payload (`apiUser.photo`) como
  avatar da sessão local. Fluxos existentes preservados: `register`
  envia os mesmos campos (`role` em minúsculo, `specialty` com valores
  do enum `medical_specialty`); logins Google/Facebook/e-mail (mock) e
  `upgradePlan`/`logout` não foram tocados.
- **A2 concluída**: varredura estática em `angular/src` — único
  `.from(` restante é `.from('users')`; nenhum `HASHED_BY_SUPABASE`
  nem placeholder base64; nenhum outro serviço Angular usa o cliente
  Supabase (só `auth.service.ts`); as ocorrências restantes de
  `'User'`/`'Consultations'` são rótulos i18n (`language.service.ts`,
  `adminColName: 'User'`) e dados mock do painel admin, não referências
  a tabelas. `saas.types.ts`: `PlanType` alinhado ao enum `plan_type`
  do schema (`'free' | 'basic' | 'premium' | 'enterprise'`);
  `PLANS_CONFIG`/`FEATURE_ACCESS` ainda não definem entradas para
  `'enterprise'` — decisão de precificação, fora desta etapa.
- **Achado fora do escopo (não alterado):** o cliente Prisma gerado em
  `angular/src/generated/prisma/` é código morto — nada em
  `angular/src` o importa; `models/` está vazio e `models.ts` exporta
  `./models/User`, que não existe. Arquivo gerado ("Do not edit
  directly"): remoção/limpeza fica para decisão posterior; não é
  referência a tabela do Supabase e não afeta o `auth.service.ts`.
- **Pendente (não desta etapa):** política INSERT em `users` (S5) e
  trigger `handle_new_user` (S6) — sem eles, o insert do `signUp` pode
  falhar com erro de RLS até a migração da Etapa 4 ser aplicada;
  upload de avatar para o Storage (Etapa 5).

## Verificação (só estática)

`git status`, `git diff`, `grep` por `'User'`, `password`,
`HASHED_BY_SUPABASE`, tabelas urbanísticas na migração e políticas RLS
ausentes. Nada de execução, build, servidor, deploy ou SQL live.

## Execução — Trilha 1 (Schema unificado) — 10/12/2026

Entregue pelo Engenheiro de Dados; nada aplicado no Supabase live.

- **S1–S7:** `supabase/migrations/20261210_etapa4_governanca.sql` criado
  (14 tabelas: `tenants` + `user_roles` + 12 novas; 39 políticas RLS;
  13 funções; 11 triggers). Segue a ordem do §5.4. `tenants.module`:
  `clinica` (default) e `gov`; sem seed de demonstração.
- **S2:** `user_consents` (LGPD, com trigger de carimbo
  `granted_at`/`revoked_at`), `identity_verifications`,
  `liveness_checks`, `webauthn_credentials` + `webauthn_challenges`,
  `mfa_sessions`, `security_events` (imutável via `block_mutation`).
  CPF mascarado na leitura pela view `identity_verifications_masked`
  (`security_invoker = true`, para o RLS da tabela base valer na view).
- **S3:** `ai_runs` (imutável, com `ai_calls_last_minute`),
  `human_reviews` (área `tecnico`/`clinico`/`atendimento`/`juridico`, prazo
  `due_at`), `clinical_documents` (`redacted_paths`, `pii_found`,
  `redaction`), `chat_threads` + `chat_messages` com
  `record_chat_closure` adaptado (nome do ator lido de `users`;
  staff pode encerrar thread sem área).
- **S4:** `ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'CAREGIVER'`
  (com aviso no arquivo: não roda dentro de bloco de transação — rodar
  a linha isolada se o SQL Editor reclamar); FKs
  `users.face_embedding_id → face_embeddings(id)` e
  `patients.tenant_id → tenants(id)`.
- **S5:** política INSERT em `users` (próprio `id`), RLS nas 5 tabelas
  v3, matriz §5.3 implementada (paciente/cuidador/médico/admin) via
  `can_access_patient` em todas as tabelas novas. **DELETE direto:**
  nenhuma política DELETE em dados clínicos; única exceção é a gestão de
  papéis (`user_roles`, só admin — padrão herdado do intelscandoc 0000).
  Exclusão de dados via `deleted_at` + Etapa 8/LGPD.
- **S6:** `handle_new_user` adaptado (metadados do `signUp`:
  `first_name`/`last_name`/`role`/`crm`/`specialty`; primeira conta do
  projeto nasce `ADMIN`; paciente ganha linha em `patients`;
  `ON CONFLICT DO NOTHING` para conviver com o `ensureUserProfile`);
  hash chain no `audit_log` (`prev_hash`/`hash`, SHA-256 via `digest()`,
  `ip_address` fora da hash; `audit_log` também imutável);
  `enforce_status_transition` (SCHEDULED → IN_PROGRESS/CANCELLED;
  IN_PROGRESS → COMPLETED/CANCELLED; terminais); `escalate_overdue_auto`
  adaptado (conta e registra em `audit_log` as revisões vencidas; não
  muda status nem prazo — a decisão de escalar fica com o backend, M4).
- **S7:** `birth_date` e `region` adicionados em `users`; view
  `anonymized_health_stats` reescrita com faixa etária real a partir de
  `birth_date` (sem data → grupo `nao_informado`), agrupamento por
  `region` (NULL → `nao_informado`), k-anonimato `>= 5` mantido.
  **Decisão sobre `region`:** adicionar o campo de origem em `users`
  (texto livre, ex. UF) em vez de remover a expectativa do frontend.
- **S8:** `supabase/APLICAR.md` atualizado com a seção Etapa 4 (ordem de
  aplicação, queries de verificação, tabela de erros e bloco de reversão
  só da migração; o valor `CAREGIVER` não pode ser removido do enum —
  limitação do Postgres — e a reversão instrui restaurar a view da
  Etapa 3).
- **Detalhe de implementação:** comparações de tenant nas políticas usam
  `IS NOT DISTINCT FROM public.current_tenant()` para não bloquear
  usuários ainda sem tenant vinculado (ambos NULL = mesmo tenant).
- **Verificação estática da trilha:** grep sem tabelas urbanísticas na
  migração (só menções em comentários), 14 tabelas / 39 políticas /
  13 funções / 11 triggers, parênteses balanceados, `git status` limpo
  após o commit. Nada executado, nada aplicado no Supabase live.

## Execução — Trilha 2 (Middleware/guardrails) — 10/12/2026

Implementado conforme ETAPA3.md §7 e o plano desta etapa (M1–M5).
Só código, só verificação estática: nada instalado, executado,
buildado ou aplicado no Supabase live. `sentinel.py` (WAF) e os
headers de segurança do `main.py` não foram alterados.

### M1 — Middleware de auditoria

- Novo `backend-v3/app/middleware/audit.py` (+ `__init__.py`):
  `AuditMiddleware` (BaseHTTPMiddleware) grava uma linha em
  `audit_log` por requisição — método, caminho (sem query string,
  para não registrar PII), status, duração, IP (`ip_address`),
  user-agent e `user_id` do JWT quando presente. O `user_id` é lido
  de claims **não verificados**, só para auditoria; a autenticação
  continua sendo do `deps.get_current_user`. `/docs`, `/redoc`,
  `/openapi.json` e o liveness/readiness não são auditados. Cada
  resposta carrega `X-Request-Id`, também gravado no `metadata`.
- `backend-v3/app/main.py`: montado em `create_app()`, por último
  (roda por fora do Sentinel e audita também os bloqueios do WAF).
- Padrão intelscandoc 0002: o IP fica na coluna `ip_address` da
  própria linha, fora de qualquer hash chain — quando a trilha
  schema (S6) adicionar a hash chain ao `audit_log`, o trigger
  precisa excluir `ip_address` do cálculo do hash.
- Best-effort: sem Supabase configurado ou com falha de insert, só
  loga o aviso — a auditoria nunca derruba a resposta.

### M2 — Guardrails portados para Python

- Novo `backend-v3/app/services/guardrails.py`: porte fiel de
  `intelscandoc/src/lib/guardrails.ts` — `ABSTAIN_BELOW = 0.6`,
  `AI_CALLS_PER_MINUTE = 20`, `MAX_AI_ATTEMPTS = 3`, detecção de
  injeção (mesmos padrões pt/en/es + caracteres invisíveis),
  `mask_pii`/`unmask_deep` (tokens `UUID_TOKEN_<TIPO>_<n>`),
  `redact_secrets_deep` (DLP de saída), `should_abstain`,
  `DATA_BOUNDARY`, `find_pii_spans`.
- Novo `run_guarded_json()` (equivalente ao `aiJson` do
  `ai.server.ts`): rate limit → injeção → PII → modelo com
  auto-correção de esquema (até 3 tentativas) → desmascaramento →
  DLP → abstenção → telemetria em `ai_runs` (status, latência,
  `guard_flags`, `correlation_id`). Levanta `AiGuardError` (429
  rate limit, 422 injeção/esquema, 502 falha do provedor).
- Desvio documentado no código: o RPC `ai_calls_last_minute` do
  intelscandoc usa `auth.uid()` (client RLS); o backend usa service
  role, onde `auth.uid()` é nulo — a contagem é direta na tabela
  `ai_runs` por `user_id` e janela de 1 minuto.
- Telemetria e rate limit são best-effort: sem client, sem
  `user_id` UUID válido ou sem a tabela `ai_runs` (ainda não
  aplicada), liberam a chamada e só logam. A falha de telemetria
  nunca bloqueia a resposta de IA.
- Novo `backend-v3/app/services/review_rules.py`: porte de
  `review-rules.ts` adaptado ao domínio clínico — áreas `clinico` /
  `atendimento` / `juridico` (sem `tecnico`/`fiscal`), SLA `auto`
  30 min / `humano` 3 dias, `should_send_to_human`,
  `detect_chat_escalation`, `should_handoff_after_reply`,
  `pick_area`, `sla_for` e `can_serve_area` (espelho da matriz
  RLS: ADMIN serve tudo, DOCTOR só `clinico`).

### M3 — Guardrails plugados antes de cada chamada ao Gemini

- `backend-v3/app/services/gemini_service.py`: `analyze_symptoms`
  e `interpret_risk` passam por `run_guarded_json` (operações
  `reasoning.analyze_symptoms` e `predictive.interpret_risk`).
  A injeção continua bloqueada mesmo no caminho mock (sem
  `GEMINI_API_KEY`). `analyze_symptoms` devolve `guard_flags` e
  `abstained` junto com `rationale`/`interventions`;
  `interpret_risk` passou a devolver `(summary, recommendations,
  guard_info)` — o terceiro elemento é novo.
- `backend-v3/app/services/predictive_service.py`:
  `generate_clinical_report` repassa o `user_id` ao Gemini e
  inclui no relatório `guard_flags`, `abstained` e
  `guard_correlation_id`. Único chamador de `interpret_risk`
  atualizado; nenhum outro chamador do `gemini_service` existe
  (verificado por grep: só `reasoning_node.py` e
  `predictive_service.py`).
- `backend-v3/app/agents/clinical_graph/reasoning_node.py`:
  repassa `patient_id` como sujeito da telemetria/rate limit e
  grava `guard_flags`/`abstained` no estado.
- `backend-v3/app/agents/clinical_graph/state.py`:
  `ClinicalState` ganhou as chaves opcionais `guard_flags` e
  `abstained` (`NotRequired`, com fallback para
  `typing_extensions`).
- `backend-v3/app/agents/clinical_graph/critic_node.py`:
  determinístico e mantido como camada de crítica; ganhou o
  passo 3 (DLP de saída via `redact_secrets_deep`): segredo
  vazado é redigido, a saída é rejeitada e as flags `dlp:*`
  entram no estado.
- `backend-v3/app/api/v1/endpoints/diagnostics.py` (`/workflow/run`):
  a resposta agora expõe `guard_flags` e `abstained` do estado final.
- Abstenção: o Gemini livre não devolve confiança, então
  `run_guarded_json` só abstém quando o chamador fornece
  `confidence_of` — a regra está ligada, mas inativa até a
  Etapa 5 (confiança no output estruturado do modelo).

### M4 — FSM de status e revisão humana nos endpoints

- Novo `backend-v3/app/services/human_review.py`: `open_review`,
  `resolve_reviews_for_consultation` e `escalate_overdue` (RPC
  `escalate_overdue_auto`), todos best-effort sobre a tabela
  `human_reviews` da migração da Etapa 4 (trilha schema, S3/S6).
- `backend-v3/app/api/v1/endpoints/appointments.py` (PATCH
  `/{consultation_id}`): espelho em Python da FSM
  (`CONSULTATION_TRANSITIONS` + `validate_consultation_transition`):
  `SCHEDULED → IN_PROGRESS | CANCELLED`,
  `IN_PROGRESS → COMPLETED | CANCELLED`, terminais sem saída.
  Transição proibida responde 409 antes do banco; o trigger
  `enforce_status_transition` (S6) continua sendo a autoridade.
  Status terminal resolve as revisões abertas da consulta, como
  no trigger intelscandoc 0008.
- `backend-v3/app/api/v1/endpoints/diagnostics.py` (POST `/report`):
  abstenção ou DLP abre revisão humana (`baixa_confianca` ou
  `tarja_falhou`, área por `pick_area`), com o `correlation_id`
  do `ai_runs` no detalhe; a resposta traz `human_review_id`.
- Novos endpoints em `diagnostics.py`: PATCH
  `/reviews/{review_id}/resolve` (DOCTOR/ADMIN; só quem serve a
  área da revisão, via `can_serve_area`, conforme a matriz RLS
  §5.3 — a política no banco continua sendo a autoridade final)
  e POST `/reviews/escalate` (ADMIN; dispara o RPC manualmente —
  sem scheduler nesta etapa).
- Correção lateral encontrada no trabalho: `gemini_service.py`
  usava `dict[str, Any]` sem importar `Any` — import adicionado.

### M5 — Verificação estática final (Trilha 2)

- `git status`/`git diff`: 8 arquivos alterados + 4 novos, só na
  Trilha 2 (nenhum arquivo de schema, Angular ou intelscandoc
  tocado).
- Grep: as 2 únicas chamadas a `generate_content` estão dentro
  do `gemini_service.py`, ambas via `run_guarded_json`; nenhum
  desempacotamento antigo de `interpret_risk` em 2 valores
  restante; nenhum `.from('User')` ou `HASHED_BY_SUPABASE` nos
  arquivos da trilha.
- Nada executado, nada aplicado no Supabase live.

### O que falta (para as próximas etapas / revisão)

- **Alinhamento de colunas de `human_reviews` (M5, resolvido no
  reparo da revisão):** o insert de `open_review` usa
  `consultation_id` (adaptação clínica de `process_id` do
  intelscandoc) e `patient_uuid` (FK para `patients.patient_uuid`),
  confirmados contra a migração `20261210_etapa4_governanca.sql`
  (trilha schema, S3). O valor é o `users.id` do paciente:
  `handle_new_user()` cria a linha em `patients` com
  `patient_uuid = NEW.id`. A divergência anterior (`patient_id`,
  coluna inexistente) fazia o insert falhar e a revisão nunca ser
  persistida; agora o caminho M4 persiste. O CHECK de `area` em
  `human_reviews` e `chat_threads` também foi alinhado para aceitar
  `juridico`, como já produzia `review_rules.py`.
- **Dependência da trilha schema:** a migração
  `20261210_etapa4_governanca.sql` já existe no repositório
  (`supabase/migrations/`) e cria `ai_runs`, `human_reviews` e o RPC
  `escalate_overdue_auto`; falta apenas aplicá-la no Supabase (fora
  do escopo estático desta etapa). Até a aplicação, telemetria, rate
  limit por banco e fila de revisão operam em modo degradado (log +
  liberação), por desenho.
- **Abstenção inativa** (ver M3): sem fonte de confiança no output
  do Gemini, `abstained` só será verdadeiro quando a Etapa 5
  fornecer `confidence_of`.
- **Scheduler do `escalate_overdue_auto`:** hoje só manual
  (POST `/reviews/escalate`); decidir o agendamento na Etapa 5.
- **Teste de execução pendente (gate):** subir o backend e
  confirmar que `create_app()` monta os middlewares, que uma
  requisição gera linha no `audit_log` e que um prompt com
  injeção é bloqueado antes do Gemini — precisa de `pip install`
  + Supabase aplicado, fora do escopo estático desta etapa.
