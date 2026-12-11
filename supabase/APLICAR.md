# Aplicar o schema no Supabase ativo — passo a passo

**Etapa 3 — Clyro Med (10/12/2026). Nada aqui foi aplicado ainda.**
O script canônico é `supabase/schema.sql` (raiz do repositório limpo, 311 linhas).
**Aplicar SOMENTE esse arquivo agora.** As migrations do intelscandoc NÃO entram
nesta etapa: são o material da Etapa 4 (governança) e precisam de adaptação
de domínio (urbanismo/documentos → saúde) antes de qualquer aplicação.

---

# Etapa 5 — Storage (migração 20261210_etapa5_storage.sql)

**11/12/2026. Nada aqui foi aplicado no Supabase live — só o arquivo existe.**
Pré-requisito: schema da Etapa 3 + migração da Etapa 4 aplicadas
(as políticas usam `public.has_role` e `public.can_access_patient`,
criados na Etapa 4).

## O que a migração cria

- Buckets privados `avatars` (5 MB; JPEG/PNG/WebP) e
  `clinical-documents` (20 MB; PDF, imagens, texto) — `public = false`,
  acesso só por URL assinada (1 h, via API).
- 6 políticas em `storage.objects`: dono lê/escreve o próprio avatar
  (ADMIN tudo); dono/médico do paciente/cuidador/ADMIN leem e enviam
  documentos clínicos. Sem política UPDATE/DELETE em
  `clinical-documents` — o original é imutável no fluxo da API.

## Passo 1 — Rodar a migração

1. No painel: **SQL Editor → New query**.
2. Cole o conteúdo inteiro de
   `supabase/migrations/20261210_etapa5_storage.sql` e clique em **Run**.

## Passo 2 — Verificar

```sql
-- 1. Buckets privados
select id, public, file_size_limit from storage.buckets
  where id in ('avatars', 'clinical-documents');
-- esperado: 2 linhas, public = false em ambas

-- 2. Políticas de Storage
select policyname from pg_policies where schemaname = 'storage'
  and tablename = 'objects'
  and policyname in ('avatars_select_own','avatars_write_own',
    'avatars_update_own','avatars_delete_own',
    'clinical_docs_storage_read','clinical_docs_storage_write')
  order by 1;
-- esperado: 6 linhas
```

## Reverter — Etapa 5 (só o Storage; NÃO toca nas tabelas)

```sql
drop policy if exists avatars_select_own on storage.objects;
drop policy if exists avatars_write_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;
drop policy if exists clinical_docs_storage_read on storage.objects;
drop policy if exists clinical_docs_storage_write on storage.objects;
delete from storage.buckets where id in ('avatars', 'clinical-documents');
-- ATENÇÃO: apagar o bucket não apaga os objetos se houver arquivos;
-- esvazie os buckets no painel (Storage) antes, se for reverter.
```

---

# Etapa 4 — Governança (migração 20261210_etapa4_governanca.sql)

**10/12/2026. Nada aqui foi aplicado no Supabase live — só o arquivo existe.**
Pré-requisito: o `supabase/schema.sql` da Etapa 3 já aplicado no projeto.
A migração é `supabase/migrations/20261210_etapa4_governanca.sql` (não
reescreve o `schema.sql`, que continua canônico para projeto novo/vazio).

## O que a migração cria

- `tenants` (module `clinica` default, `gov` para o TRE/SP — sem seed de
  demonstração) + `user_roles` (papéis auxiliares: atendente, tecnico,
  revisor, admin) + helpers `has_role`, `is_staff`, `current_tenant`,
  `can_serve_area`, `can_access_patient`.
- 12 tabelas: `user_consents` (LGPD), `identity_verifications`,
  `liveness_checks`, `webauthn_credentials`, `webauthn_challenges`,
  `mfa_sessions`, `security_events` (imutável), `ai_runs` (telemetria de
  IA, imutável), `human_reviews`, `clinical_documents` (redação LGPD),
  `chat_threads` + `chat_messages`.
- Papel `CAREGIVER` no enum `user_role`; FKs `users.face_embedding_id →
  face_embeddings(id)` e `patients.tenant_id → tenants(id)`.
- RLS completo: política INSERT em `users`, RLS nas 5 tabelas v3
  (`patients`, `vital_signs_derived`, `check_in_sessions`,
  `clinical_alerts`, `model_predictions`) e matriz por papel (§5.3) em
  todas as tabelas novas. **Sem política DELETE em dados clínicos** —
  exclusão via `deleted_at` + Etapa 8/LGPD (única exceção: o admin pode
  remover linhas de `user_roles`, gestão de papéis herdada do intelscandoc).
- Funções/triggers: `handle_new_user` (trigger em `auth.users`; a primeira
  conta do projeto nasce `ADMIN`), hash chain no `audit_log` (colunas
  `prev_hash`/`hash`; `ip_address` fica fora da hash), FSM
  `enforce_status_transition` em `consultations.status`,
  `escalate_overdue_auto` (conta e registra em `audit_log` as revisões
  vencidas; não muda status), `record_chat_closure` (fechamento com motivo).
- View `anonymized_health_stats` corrigida: faixa etária a partir de
  `users.birth_date` (novo campo; sem data, o grupo é `nao_informado`),
  agrupamento por `users.region` (novo campo, texto livre), k-anonimato
  `>= 5` mantido. CPF mascarado na leitura via view
  `identity_verifications_masked`.

## Passo 1 — Rodar a migração

1. No painel: **SQL Editor → New query**.
2. Cole o conteúdo inteiro de
   `supabase/migrations/20261210_etapa4_governanca.sql` e clique em **Run**.
3. **Se falhar com `cannot run inside a transaction block`:** é o
   `ALTER TYPE user_role ADD VALUE 'CAREGIVER'` (o Postgres não permite
   essa operação dentro de transação). Rode **só essa linha** numa query
   isolada, depois rode o restante do arquivo sem ela.

## Passo 2 — Verificar (rodar estas queries no mesmo SQL Editor)

```sql
-- 1. Tabelas novas (14: tenants + user_roles + 12)
select table_name from information_schema.tables where table_schema = 'public'
  and table_name in ('tenants','user_roles','user_consents','identity_verifications',
  'liveness_checks','webauthn_credentials','webauthn_challenges','mfa_sessions',
  'security_events','ai_runs','human_reviews','clinical_documents',
  'chat_threads','chat_messages') order by 1;
-- esperado: 14 linhas

-- 2. Enum CAREGIVER
select enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
  where t.typname = 'user_role' order by 1;
-- esperado: ADMIN, CAREGIVER, DOCTOR, PATIENT

-- 3. RLS ligado nas 5 tabelas v3
select tablename from pg_tables where schemaname = 'public' and rowsecurity
  and tablename in ('patients','vital_signs_derived','check_in_sessions',
  'clinical_alerts','model_predictions') order by 1;
-- esperado: 5 linhas

-- 4. Políticas novas por tabela (39 políticas criadas na migração)
select tablename, count(*) from pg_policies where schemaname = 'public'
  group by 1 order by 1;

-- 5. Funções (13)
select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and proname in ('handle_new_user','chain_audit_hash',
  'block_mutation','enforce_status_transition','escalate_overdue_auto',
  'has_role','is_staff','current_tenant','can_serve_area','can_access_patient',
  'ai_calls_last_minute','record_chat_closure','set_consent_timestamps');
-- esperado: 13 linhas

-- 6. Nenhuma tabela urbanística
select table_name from information_schema.tables where table_schema = 'public'
  and table_name in ('processes','stage_slas','zoning_rules','gis_layers',
  'gis_features','permits','caixa_reviews','checklist_items','requirements');
-- esperado: 0 linhas

-- 7. View corrigida (0 linhas em banco vazio — esperado)
select * from anonymized_health_stats limit 5;
```

## Passo 3 — Primeiro admin

Com o trigger `handle_new_user`, a **primeira conta criada no projeto já
nasce `ADMIN`** (e, se for `PATIENT`, ganha também a linha em `patients`).
Se a primeira conta já existir como `PATIENT` (criada antes da migração),
promova manualmente como na Etapa 3 (Passo 4):

```sql
update public.users set role = 'ADMIN'
where email = 'SEU-EMAIL-AQUI';
```

## Se falhar

| Erro | Causa provável | O que fazer |
|---|---|---|
| `cannot run inside a transaction block` | O `ALTER TYPE ... ADD VALUE` não roda em transação | Rode só essa linha numa query isolada e depois o restante do arquivo |
| `relation "tenants" already exists` (ou outra tabela da migração) | A migração já foi rodada antes, total ou parcialmente | Pare. As tabelas usam `IF NOT EXISTS`, mas os `CREATE POLICY` não: reverta com o bloco "Reverter — Etapa 4" abaixo e rode de novo |
| `constraint "users_face_embedding_fk" already exists` (ou outra FK) | A FK já foi criada numa tentativa anterior | Reverta com o bloco abaixo e rode de novo |
| `trigger "on_auth_user_created" already exists` | O trigger já existe em `auth.users` | O arquivo usa `DROP TRIGGER IF EXISTS` antes de criar; se o erro persistir, reverta e rode de novo |
| `function "digest" does not exist` | Extensão `pgcrypto` não instalada | Rode `create extension if not exists "pgcrypto";` e rode a migração de novo |
| `permission denied` | A query não está rodando como `postgres` | Use o SQL Editor do painel (ele roda como `postgres`) |

### Reverter — Etapa 4 (só a migração; NÃO toca no schema da Etapa 3)

```sql
drop trigger if exists trg_record_chat_closure on chat_threads;
drop trigger if exists trigger_chat_threads_updated_at on chat_threads;
drop trigger if exists trg_audit_hash on audit_log;
drop trigger if exists trg_audit_immutable_u on audit_log;
drop trigger if exists trg_audit_immutable_d on audit_log;
drop trigger if exists trg_enforce_consultation_status on consultations;
drop trigger if exists trg_consent_timestamps on user_consents;
drop trigger if exists trg_sec_immutable_u on security_events;
drop trigger if exists trg_sec_immutable_d on security_events;
drop trigger if exists trg_ai_runs_immutable on ai_runs;
drop trigger if exists on_auth_user_created on auth.users;
drop view if exists identity_verifications_masked;
drop view if exists anonymized_health_stats;
drop table if exists chat_messages cascade;
drop table if exists chat_threads cascade;
drop table if exists clinical_documents cascade;
drop table if exists human_reviews cascade;
drop table if exists ai_runs cascade;
drop table if exists security_events cascade;
drop table if exists mfa_sessions cascade;
drop table if exists webauthn_challenges cascade;
drop table if exists webauthn_credentials cascade;
drop table if exists liveness_checks cascade;
drop table if exists identity_verifications cascade;
drop table if exists user_consents cascade;
drop table if exists user_roles cascade;
drop table if exists tenants cascade;
alter table users drop column if exists tenant_id;
alter table users drop column if exists birth_date;
alter table users drop column if exists region;
alter table audit_log drop column if exists prev_hash;
alter table audit_log drop column if exists hash;
alter table users drop constraint if exists users_face_embedding_fk;
alter table patients drop constraint if exists patients_tenant_fk;
drop function if exists escalate_overdue_auto();
drop function if exists enforce_status_transition();
drop function if exists chain_audit_hash();
drop function if exists handle_new_user();
drop function if exists record_chat_closure();
drop function if exists ai_calls_last_minute();
drop function if exists block_mutation();
drop function if exists set_consent_timestamps();
drop function if exists can_access_patient(uuid, uuid);
drop function if exists can_serve_area(uuid, text);
drop function if exists current_tenant();
drop function if exists is_staff(uuid);
drop function if exists has_role(uuid, text);
-- O valor 'CAREGIVER' do enum user_role NÃO pode ser removido (limitação
-- do Postgres: ALTER TYPE ... DROP VALUE só existe a partir do PG 14 e
-- exige que nenhum dado o use; na prática, deixe o valor no enum).
-- Para restaurar a view da Etapa 3 após reverter, rode o bloco da view
-- de supabase/schema.sql (CREATE OR REPLACE VIEW anonymized_health_stats).
```

Depois de reverter, rode a migração inteira de novo (Passo 1).

---

# Etapa 3 — Schema base (conteúdo original abaixo)
O script canônico é `supabase/schema.sql` (raiz do repositório limpo, 311 linhas).
**Aplicar SOMENTE esse arquivo agora.** As migrations do intelscandoc NÃO entram
nesta etapa: são o material da Etapa 4 (governança) e precisam de adaptação
de domínio (urbanismo/documentos → saúde) antes de qualquer aplicação.

## Pré-requisitos

- Acesso ao painel do Supabase do projeto ativo (confirmado pelo Bruno em
  10/12/2026).
- O script foi escrito para um projeto **novo/vazio**. Se o projeto já tiver
  tabelas `public.users`, `public.health_records` etc., **não rode o script**
  sem antes conferir o que existe (ver "Se falhar" abaixo).
- Não é preciso nenhuma credencial local nem ler nenhum `.env`: tudo acontece
  no editor SQL do painel, que roda com o papel `postgres`.

## Passo 1 — Habilitar a extensão pgvector (vector)

1. No painel: **Database → Extensions**.
2. Procure `vector` (pgvector) e habilite, se ainda não estiver.
3. Se preferir, o próprio script tenta `CREATE EXTENSION IF NOT EXISTS "vector"`.
   Se essa linha falhar com "extension is not available", habilite no painel
   (passo acima) e rode o script de novo.

## Passo 2 — Rodar o script

1. No painel: **SQL Editor → New query**.
2. Abra o arquivo `supabase/schema.sql` do repositório limpo e **cole o conteúdo
   inteiro** na query (não edite nada).
3. Clique em **Run**. A ordem dentro do arquivo já está correta:
   extensões → enums → tabelas → view → funções → RLS.
4. O retorno esperado é "Success. No rows returned" (o script não devolve
   linhas; os `CREATE`/`ALTER` não retornam dados).

## Passo 3 — Verificar (rodar estas queries no mesmo SQL Editor)

```sql
-- 1. Extensões
select extname from pg_extension where extname in ('uuid-ossp', 'vector');
-- esperado: 2 linhas (uuid-ossp, vector)

-- 2. Tabelas criadas (11 + 1 partição default)
select table_name from information_schema.tables
where table_schema = 'public' order by 1;
-- esperado: audit_log, check_in_sessions, clinical_alerts, consultations,
-- face_embeddings, health_records, model_predictions, patients,
-- predictive_reports, users, vital_signs_derived,
-- vital_signs_derived_default

-- 3. RLS ligado (6 tabelas; as 5 tabelas v3 ainda NÃO têm RLS — Etapa 4)
select tablename, rowsecurity from pg_tables
where schemaname = 'public' order by 1;
-- esperado: rowsecurity = true em users, health_records, consultations,
-- predictive_reports, face_embeddings, audit_log

-- 4. Políticas (8)
select tablename, policyname, cmd from pg_policies
where schemaname = 'public' order by tablename, policyname;
-- esperado: users_self_read, users_self_update, health_records_self,
-- health_records_doctor, predictive_self, consultations_participant,
-- face_self, audit_admin

-- 5. Funções
select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in ('match_face_embedding', 'update_updated_at');
-- esperado: 2 linhas

-- 6. View anonimizada (0 linhas em banco vazio — esperado)
select * from anonymized_health_stats limit 5;
```

Se todas as verificações baterem, o schema está aplicado. O próximo passo é a
Etapa 4 (governança: RLS das tabelas v3, política INSERT de `users`, papéis).

## Passo 4 — Primeiro admin (depois de aplicar e de criar a conta)

O app cria o perfil via signUp + `ensureUserProfile` com papel `PATIENT`.
Para promover a primeira conta a `ADMIN`, rode no SQL Editor (troque o e-mail):

```sql
update public.users set role = 'ADMIN'
where email = 'SEU-EMAIL-AQUI';
```

## Se falhar

| Erro | Causa provável | O que fazer |
|---|---|---|
| `type "user_role" already exists` (ou outro `type ... already exists`) | O script já foi rodado antes, total ou parcialmente | Não rode de novo por cima. Ou use um projeto novo, ou reverta com o bloco "Reverter" abaixo e rode de novo do zero |
| `relation "users" already exists` | Alguma tabela já existia no projeto | Pare. Liste as tabelas existentes (`select table_name ...` acima) e decida com o Bruno: projeto novo ou migração manual |
| `relation "vital_signs_derived_default" already exists` | A partição já foi criada numa tentativa anterior | Reverta com o bloco abaixo e rode de novo |
| `trigger "trigger_users_updated_at" already exists` | Trigger já criado numa tentativa anterior | Reverta com o bloco abaixo e rode de novo |
| `extension "vector" is not available` | pgvector não habilitado no projeto | Passo 1: habilite em Database → Extensions e rode de novo |
| `permission denied` | A query não está rodando como `postgres` | Use o SQL Editor do painel (ele roda como `postgres`). Não rode por cliente externo com papel restrito |

### Reverter (só se a aplicação falhar no meio e for preciso recomeçar)

```sql
drop trigger if exists trigger_users_updated_at on users;
drop view if exists anonymized_health_stats;
drop function if exists match_face_embedding(vector, float, int);
drop function if exists update_updated_at();
drop table if exists model_predictions cascade;
drop table if exists clinical_alerts cascade;
drop table if exists check_in_sessions cascade;
drop table if exists vital_signs_derived cascade; -- leva a partição default junto
drop table if exists patients cascade;
drop table if exists audit_log cascade;
drop table if exists predictive_reports cascade;
drop table if exists consultations cascade;
drop table if exists health_records cascade;
drop table if exists face_embeddings cascade;
drop table if exists users cascade;
drop type if exists user_role;
drop type if exists plan_type;
drop type if exists record_type;
drop type if exists consultation_status;
drop type if exists medical_specialty;
```

Depois de reverter, rode o script inteiro de novo (Passo 2).

## Notas

- **JWT do backend (correção registrada na Etapa 3):** o `deps.py` do backend-v3
  valida os JWTs do Supabase com `settings.jwt_secret_key`. Esse valor tem de
  ser o **JWT Secret do projeto Supabase** (painel → Settings → API → JWT
  Secret), **não** um valor aleatório. O `SEGREDOS.md` §5 diz para gerar um
  valor aleatório com `openssl rand -hex 32` — isso está errado para este uso
  e precisa ser corrigido na Etapa 4 (ver `ETAPA3.md` §10).
- **Não há dados de teste neste script.** O banco nasce vazio. Dados sintéticos
  de teste (confirmados pelo Bruno em 10/12/2026) entram numa etapa posterior,
  depois do RLS completo.
- **Backup:** antes de aplicar num projeto que já tenha dados, faça um backup
  (Database → Backups) ou use um projeto novo.

---

# Etapa 5 — API clínica + Storage (11/12/2026)

**Nada aqui foi aplicado no Supabase live nesta etapa — só os arquivos
existem.** A migração da Etapa 4 (A1) continua pendente de aplicação:
nesta sessão não havia acesso provisionado ao Supabase (sem conector
nem credencial no cofre), então nenhum dado foi lido ou alterado no
banco live. Aplicar pelo painel (SQL Editor), na ordem:

1. `supabase/schema.sql` (Etapa 3, se ainda não aplicado);
2. `supabase/migrations/20261210_etapa4_governanca.sql` (Etapa 4) —
   depois rodar as queries de verificação do § Etapa 4 acima
   (14 tabelas, 39 políticas, 13 funções, 11 triggers; 0 tabelas
   urbanísticas);
3. `supabase/migrations/20261210_etapa5_storage.sql` (Trilha 2, B1 —
   buckets `avatars` e `clinical-documents`, privados, + políticas
   de Storage);
4. `supabase/migrations/20261210_etapa5_data_export_jobs.sql`
   (Trilha 1, A4 — tabela `data_export_jobs` do portal de dados).

## Verificar (Etapa 5, SQL Editor, só leitura)

```sql
-- Buckets privados (B1)
select id, public from storage.buckets
  where id in ('avatars', 'clinical-documents');
-- esperado: 2 linhas, public = false nas duas

-- Políticas de Storage (B1)
select policyname from pg_policies where schemaname = 'storage'
  and tablename = 'objects'
  and policyname in ('avatars_select_own', 'avatars_write_own',
    'avatars_update_own', 'avatars_delete_own',
    'clinical_docs_storage_read', 'clinical_docs_storage_write');
-- esperado: 6 linhas

-- Jobs de exportação (A4)
select table_name from information_schema.tables
  where table_schema = 'public' and table_name = 'data_export_jobs';
-- esperado: 1 linha
select * from data_export_jobs limit 5; -- esperado: 0 linhas
```

## Agendamento do escalonamento (A8)

O `escalate_overdue_auto()` é disparado pelo Cron Job do host
(Render — `render.yaml`, serviço `clyromed-escalate-overdue`,
diário 08:00 UTC), que roda
`backend-v3/scripts/escalate_overdue.py` com `SUPABASE_URL` e
`SUPABASE_SERVICE_ROLE_KEY` provisionadas no host. O script registra
cada disparo em `audit_log` (action `escalate_overdue_auto`,
trigger `cron`). Até o deploy (Etapa 9), o disparo é manual:
POST `/api/v1/diagnostics/reviews/escalate` (ADMIN).
