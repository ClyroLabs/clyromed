
create table public.identity_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tenant_id uuid not null,
  method text not null check (method in ('govbr','icp_a1','icp_a3')),
  cpf text not null,
  full_name text not null,
  level text,
  cert_subject text, cert_issuer text, cert_serial text, cert_fingerprint text,
  cert_valid_from timestamptz, cert_valid_to timestamptz,
  status text not null default 'aprovado' check (status in ('aprovado','reprovado','revogado')),
  created_at timestamptz not null default now()
);
grant select on public.identity_verifications to authenticated;
grant all on public.identity_verifications to service_role;
alter table public.identity_verifications enable row level security;
create policy "read own or admin idv" on public.identity_verifications for select to authenticated
  using (user_id = auth.uid() or (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin')));

create table public.liveness_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tenant_id uuid not null,
  selfie_path text not null,
  document_path text not null,
  score numeric not null,
  status text not null default 'pendente' check (status in ('aprovado','pendente','reprovado')),
  reviewed_by uuid, reviewed_at timestamptz, review_note text,
  created_at timestamptz not null default now()
);
grant select on public.liveness_checks to authenticated;
grant all on public.liveness_checks to service_role;
alter table public.liveness_checks enable row level security;
create policy "read own or admin lv" on public.liveness_checks for select to authenticated
  using (user_id = auth.uid() or (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin')));

create table public.webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tenant_id uuid not null,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device_name text not null default 'Aparelho',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
grant select on public.webauthn_credentials to authenticated;
grant all on public.webauthn_credentials to service_role;
alter table public.webauthn_credentials enable row level security;
create policy "read own or admin cred" on public.webauthn_credentials for select to authenticated
  using (user_id = auth.uid() or (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin')));

create table public.webauthn_challenges (
  user_id uuid primary key,
  challenge text not null,
  kind text not null,
  created_at timestamptz not null default now()
);
grant all on public.webauthn_challenges to service_role;
alter table public.webauthn_challenges enable row level security;

create table public.mfa_sessions (
  session_id uuid primary key,
  user_id uuid not null,
  verified_until timestamptz not null,
  created_at timestamptz not null default now()
);
grant select on public.mfa_sessions to authenticated;
grant all on public.mfa_sessions to service_role;
alter table public.mfa_sessions enable row level security;
create policy "read own mfa" on public.mfa_sessions for select to authenticated using (user_id = auth.uid());

create table public.security_events (
  id bigint generated always as identity primary key,
  user_id uuid,
  tenant_id uuid,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  ip text, user_agent text,
  created_at timestamptz not null default now()
);
grant select on public.security_events to authenticated;
grant all on public.security_events to service_role;
alter table public.security_events enable row level security;
create policy "read own or admin sec" on public.security_events for select to authenticated
  using (user_id = auth.uid() or (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin')));
create trigger trg_sec_immutable_u before update on public.security_events for each row execute function public.block_mutation();
create trigger trg_sec_immutable_d before delete on public.security_events for each row execute function public.block_mutation();

create or replace function public.get_security_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'identity', (select jsonb_build_object('method', method, 'cpf', cpf, 'full_name', full_name, 'level', level, 'cert_valid_to', cert_valid_to)
                 from identity_verifications where user_id = auth.uid() and status = 'aprovado' order by created_at desc limit 1),
    'liveness', (select status from liveness_checks where user_id = auth.uid() order by created_at desc limit 1),
    'passkeys', (select count(*) from webauthn_credentials where user_id = auth.uid() and revoked_at is null),
    'session_ok', exists (select 1 from mfa_sessions where user_id = auth.uid()
                  and session_id = nullif(auth.jwt()->>'session_id','')::uuid and verified_until > now())
  )
$$;
grant execute on function public.get_security_status() to authenticated;

create policy "identity own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'identity' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "identity own or admin read" on storage.objects for select to authenticated
  using (bucket_id = 'identity' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role(auth.uid(),'admin')));
