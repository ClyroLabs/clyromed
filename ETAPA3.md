
---

## 5. Plano de schema unificado (Etapa 4 — não implementado aqui)

Princípios: o núcleo clínico da Clyro Med manda; o intelscandoc entra como
**padrão de governança** (multi-tenant, papéis, auditoria imutável,
guardrails de IA, revisão humana, chat), nunca como domínio. Nada do
urbanismo/documentos é portado. O schema **não foi reescrito** nesta etapa.

### 5.1 O que fica (Clyro Med, sem mudança de estrutura)

`users`, `face_embeddings`, `health_records`, `consultations`,
`predictive_reports`, `audit_log`, `patients`, `vital_signs_derived`,
`check_in_sessions`, `clinical_alerts`, `model_predictions`, view
`anonymized_health_stats`, funções `match_face_embedding` e
`update_updated_at`.

### 5.2 Tabelas a criar na Etapa 4

| Tabela | Origem | Adaptação |
|---|---|---|
| `tenants` | intelscandoc 0000 | Clínica/organização; `module` com valores próprios (`clinica` default, `gov` para o uso B2G do TRE/SP). Sem o seed de demonstração |
| `user_roles` | intelscandoc 0000 | Papéis auxiliares (um usuário pode ter vários). Não substitui `users.role` (papel clínico principal) |
| `user_consents` | novo | Consentimento LGPD: `user_id`, `purpose`, `granted`, `granted_at`, `revoked_at`, `version`. Sem ela o `compliance_service` continua simulado |
| `identity_verifications` | intelscandoc 0001 | Verificação de identidade (govbr/ICP) para médicos/staff; CPF mascarado na leitura |
| `liveness_checks` | intelscandoc 0001 | Registro das provas de vida (liga com `face_embeddings.liveness_verified`) |
| `webauthn_credentials` + `webauthn_challenges` | intelscandoc 0001 | Passkeys (segundo fator) |
| `mfa_sessions` | intelscandoc 0001 | Sessões com MFA verificado |
| `security_events` | intelscandoc 0001 | Eventos de segurança, imutáveis (`block_mutation`) |
| `ai_runs` | intelscandoc 0005 | Telemetria de cada chamada de IA guardada (status, latência, guard_flags). Base do §7 |
| `human_reviews` | intelscandoc 0008 | Fila de revisão clínica (revisão de laudo/predição por humano, com área e prazo) |
| `clinical_documents` | intelscandoc 0000+0006 | Documentos clínicos com `redacted_paths`, `pii_found`, `redaction` (só páginas redigidas vão para a IA) |
| `chat_threads` + `chat_messages` | intelscandoc 0008+0009 | Canal de suporte/Lyro: paciente fala com o bot, equipe assume com área; fechamento com motivo (trigger `record_chat_closure` adaptado) |

**Não portar:** `processes`, `stage_slas`, `zoning_rules`, `gis_layers`,
`gis_features`, `permits`, `caixa_reviews`, `checklist_items`,
`requirements` (domínio urbanístico). `payments` fica para a Etapa 8.

### 5.3 Papéis e RLS (matriz-alvo da Etapa 4)

- **Enum `user_role`:** adicionar `CAREGIVER`
  (`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'CAREGIVER'` — operação
  segura, não quebra o que existe). Papel clínico principal continua em
  `users.role`.
- **Papéis auxiliares em `user_roles`:** `atendente`, `tecnico` (suporte
  clínico/técnico), `revisor` (revisão humana). O padrão de helpers é o do
  intelscandoc: `has_role(uid, papel)`, `is_staff(uid)`,
  `current_tenant()`, `can_serve_area(uid, area)`, mais um novo
  `can_access_patient(uid, patient_uuid)` (próprio paciente, médico com
  consulta, cuidador listado em `patients.caregiver_uuids`, admin).
- **Matriz RLS (resumo):**

| Recurso | Paciente | Cuidador | Médico | Admin |
|---|---|---|---|---|
| `users` (próprio perfil) | ler/atualizar o próprio | — | — | ler todos |
| `health_records` | ler os próprios | ler os do paciente que acompanha | ler os dos seus pacientes (consulta IN_PROGRESS/COMPLETED) | ler todos |
| `consultations` | ler as próprias | ler as do paciente que acompanha | ler as próprias | ler todas |
| `predictive_reports` | ler os próprios | ler os do paciente que acompanha | ler os dos seus pacientes | ler todos |
| `face_embeddings` | ler/gravar o próprio | — | — | — |
| `patients` / `vital_signs_derived` / `check_in_sessions` / `clinical_alerts` / `model_predictions` | ler os próprios | ler os do paciente que acompanha | ler os dos seus pacientes | ler todos |
| `audit_log` | — (só via próprio `user_id` em leitura futura, se decidido) | — | — | SELECT |
| `ai_runs` | ler os próprios | — | — | ler todos |
| `human_reviews` | ler as dos seus processos clínicos | — | resolver as da sua área | todas |
| `clinical_documents` | ler/enviar os próprios | ler os do paciente que acompanha | ler os dos seus pacientes | ler todos |
| `chat_threads` / `chat_messages` | ler/escrever as próprias | — | atender as da sua área | todas |
| `user_consents` | ler/gravar/revogar os próprios | — | — | ler todos |

- **Correções de RLS junto:** política INSERT em `users` (gap nº 1);
  RLS nas 5 tabelas v3 (gap nº 2); FK de `users.face_embedding_id` e de
  `patients.tenant_id → tenants(id)`; decisão sobre políticas DELETE
  (provável: sem DELETE direto; exclusão via `deleted_at` + Etapa 8/LGPD).
- **Criação do perfil — decisão recomendada:** portar o padrão
  `handle_new_user` (trigger em `auth.users` cria a linha em `users` e
  atribui o papel) em vez de depender só do `ensureUserProfile` do
  cliente. O caminho do cliente continua como fallback. Sem o trigger,
  a política INSERT em `users` é obrigatória.
- **View `anonymized_health_stats`:** corrigir a faixa etária — adicionar
  `birth_date` em `users` (ou `patients`) e calcular a faixa a partir
  dela; manter o k-anonimato `>= 5`; decidir `region` (adicionar campo de
  origem ou remover a expectativa do frontend/service — ver §2.2).

### 5.4 Ordem de aplicação na Etapa 4 (quando o schema for reescrito)

1. Extensões → 2. `tenants` + `user_roles` + helpers → 3. novas tabelas →
   4. `ALTER TYPE user_role ADD VALUE 'CAREGIVER'` → 5. FKs →
   6. RLS + políticas (incl. INSERT em `users` e RLS das tabelas v3) →
   7. funções/triggers (`handle_new_user` adaptado, hash chain no
   `audit_log`, FSM de `consultations.status`) → 8. view corrigida →
   9. verificação com as queries de `supabase/APLICAR.md` (adaptadas).

---

## 6. Aplicação no Supabase ativo

- **Não aplicado nesta etapa** (sem credenciais; os `.env` nunca foram
  lidos — por decisão do Bruno e por restrição da etapa).
- Instruções exatas, passo a passo: **`supabase/APLICAR.md`** — inclui
  pré-requisitos, ordem (extensões → tabelas → RLS → funções, que é a
  ordem do próprio arquivo), queries de verificação, tabela de erros
  ("se falhar") e bloco de reversão.
- Resumo: colar `supabase/schema.sql` inteiro no SQL Editor do painel e
  rodar **uma vez, num projeto novo/vazio**; o script não é reexecutável
  (ver §4.1 gap nº 10). As migrations do intelscandoc **não** entram agora.
- Depois de aplicar: promover a primeira conta a ADMIN com o `UPDATE` do
  `APLICAR.md` § "Passo 4".

---

## 7. Middleware / guardrails — pontos de integração (não implementados agora)

Nada aqui foi implementado (Etapas 4–5). O que a Etapa 3 fez foi **não
criar nada que impeça** e deixar os pontos marcados:

| Camada | Já existe (Etapa 3 ou anterior) | Onde entra o que falta (Etapas 4–5) |
|---|---|---|
| HTTP / WAF | `sentinel.py` (WAF real) montado no `main.py` | — |
| Auth | `deps.get_current_user` (JWT Supabase) + `require_role` | Middleware de auditoria em `backend-v3/app/api/v1/` (ou `app/middleware/`): registrar cada requisição no `audit_log` (com IP fora da hash chain, padrão intelscandoc 0002) |
| Frontend → API | `lib/supabase/client` (sessão + JWT) | Módulo cliente da API (Etapa 5) que anexa `Authorization: Bearer <jwt>` em cada chamada ao FastAPI |
| Guardrails de IA | `critic_node.py` (determinístico, real) no `clinical_graph` | Padrão `aiJson` do intelscandoc (rate limit via `ai_calls_last_minute`, bloqueio de injeção, mascaramento de PII, DLP de saída, abstenção, telemetria em `ai_runs`): plugar **antes** de cada chamada ao `gemini_service` no FastAPI (Etapa 5). A tabela `ai_runs` é criada na Etapa 4 (§5.2) |
| FSM de status | — | Trigger `enforce_status_transition` (padrão intelscandoc 0005) espelhando as transições de `consultations.status` (Etapa 4) |
| Revisão humana | — | `human_reviews` + `escalate_overdue_auto` adaptados (Etapa 4, §5.2) |
| RLS | 6 tabelas com 8 políticas | Completar na Etapa 4 (§5.3): RLS das tabelas v3, INSERT em `users`, matriz por papel |
| Dados sensíveis | `deleted_at` nas tabelas v3 (soft-delete) | `user_consents` (LGPD) + redação de documentos (Etapa 4, §5.2) |

---

## 8. O que continua scaffold / mock (resumo)

- **Frontend:** 14 rotas clínicas são placeholders (`SCAFFOLD`); seletor de
  idioma é visual; `medical-store.ts` continua lendo/escrevendo
  `predictive_reports` (sem mock de dados — depende do Supabase aplicado).
- **Backend:** biometria, preditivo, quantum, compliance e data-portal são
  mock/simulados (§1.4); `rag_service` tem FHIR mock de um paciente;
  `multimodal_node` usa `MockRPPGEngine`.
- **Angular:** doador de UI; `auth.service.ts` insere em `'User'` (ver §3);
  a chave do Gemini vai para o bundle (proxy no backend na Etapa 5).
- **Dados:** nenhum dado sintético foi criado; o schema não foi aplicado no
  Supabase ativo; as migrations do intelscandoc não foram portadas
  (plano no §5).
- **Verificação:** nada foi executado — sem `npm install`, `pip install`,
  build, servidor ou deploy (restrição da etapa).

---

## 9. Portas (gates) — só podem ser verificadas com execução

Para decisão do Bruno. Nada abaixo foi feito nesta etapa.

1. **Aplicar o schema no Supabase ativo** — seguir `supabase/APLICAR.md`
   (o Bruno roda no painel, ou autoriza quem rode). Pré-requisito das
   Etapas 4–5.
2. **Rodar o backend** — precisa de `pip install -r requirements.txt` +
   variáveis (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `JWT_SECRET_KEY` =
   JWT Secret do projeto — ver §1.3) e confirmação de que o FastAPI sobe
   com os endpoints novos (`/api/v1/...`) e o `clinical_graph`.
3. **Rodar o frontend** — precisa de `npm install` + `NEXT_PUBLIC_SUPABASE_URL`
   / `NEXT_PUBLIC_SUPABASE_ANON_KEY` e confirmação de login/registro
   reais contra o Supabase aplicado.
4. **Build do frontend** — `next build` nunca rodou (sem `node_modules`);
   o `frontend/AGENTS.md` pede a leitura do guia do Next antes de
   escrever código (guia indisponível offline).
5. **Corrigir o `SEGREDOS.md` §5** — trocar "gerar valor aleatório" por
   "usar o JWT Secret do projeto Supabase" (ver §1.3). Fazer **antes** de
   qualquer deploy com autenticação real.
6. **Rotação de segredos antes do primeiro deploy com dados reais** —
   prioridade: senha do Postgres e anon key do Supabase (ver `SEGREDOS.md`;
   nada rotacionado até aqui, por decisão do Bruno em 10/12/2026).
7. **Vercel** — só na Etapa 9. O projeto `clyromed` existe mas o deploy
   está desligado (decisão do Bruno em 10/12/2026).

---

## 10. Correções registradas nesta etapa (para não se perderem)

1. **`JWT_SECRET_KEY` (SEGREDOS.md §5):** o valor tem de ser o JWT Secret
   do projeto Supabase, não um valor aleatório (ver §1.3). Corrigir o
   `SEGREDOS.md` na Etapa 4.
2. **View `anonymized_health_stats`:** a "faixa etária" mede a idade da
   conta, não do paciente; falta `birth_date`; falta `region` que o
   frontend espera (ver §4.1 gaps 9 e §2.2).
3. **Angular `auth.service.ts`:** insere na tabela `'User'`; o schema usa
   `users` (ver §3).
4. **Valores do frontend sem confirmação do Bruno:** `PLANS_CONFIG`
   (basic R$ 49, premium R$ 99, enterprise R$ 299) e
   `PLATFORM_FEE_PERCENTAGE = 0.15` são valores do código (ver §2.2).
5. **Etapa 2 — correção mantida:** o `supabase/schema.sql` da raiz tem
   311 linhas e é real; só a cópia aninhada (`angular/supabase/schema.sql`)
   era inválida — e foi removida nesta etapa (ver §3).
