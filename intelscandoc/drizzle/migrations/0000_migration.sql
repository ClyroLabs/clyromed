create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum ('requerente','rt','analista','cartorio','admin','caixa');
create type public.process_status as enum ('triagem','analise','exigencias','deferido','indeferido','emitido');
create type public.process_type as enum ('alvara_construcao','habite_se','reurb','habitacional_caixa');

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  uf text not null default 'SC',
  created_at timestamptz not null default now()
);
grant select on public.tenants to authenticated;
grant all on public.tenants to service_role;
alter table public.tenants enable row level security;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  tenant_id uuid references public.tenants(id),
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select, insert, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_staff(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('analista','admin','cartorio','caixa'))
$$;
create or replace function public.current_tenant()
returns uuid language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid()
$$;

create policy "tenant members read tenant" on public.tenants for select to authenticated using (id = public.current_tenant());
create policy "read profiles same tenant" on public.profiles for select to authenticated using (id = auth.uid() or (tenant_id = public.current_tenant() and public.is_staff(auth.uid())));
create policy "update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and tenant_id = public.current_tenant());
create policy "read own roles or admin" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "admin manage roles" on public.user_roles for insert to authenticated with check (public.has_role(auth.uid(),'admin'));
create policy "admin delete roles" on public.user_roles for delete to authenticated using (public.has_role(auth.uid(),'admin'));

insert into public.tenants (id, name, uf) values ('00000000-0000-0000-0000-000000000001','Prefeitura Municipal de Demonstração','SC');

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, tenant_id, full_name, email)
  values (new.id, '00000000-0000-0000-0000-000000000001', coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  insert into public.user_roles (user_id, role) values (new.id, 'requerente');
  if first_user then
    insert into public.user_roles (user_id, role) values (new.id,'admin'),(new.id,'analista');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.stage_slas (
  tenant_id uuid not null references public.tenants(id),
  status public.process_status not null,
  days int not null default 10,
  primary key (tenant_id, status)
);
grant select, insert, update on public.stage_slas to authenticated;
grant all on public.stage_slas to service_role;
alter table public.stage_slas enable row level security;
create policy "read slas" on public.stage_slas for select to authenticated using (tenant_id = public.current_tenant());
create policy "admin write slas" on public.stage_slas for insert to authenticated with check (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
create policy "admin update slas" on public.stage_slas for update to authenticated using (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
insert into public.stage_slas values
 ('00000000-0000-0000-0000-000000000001','triagem',2),
 ('00000000-0000-0000-0000-000000000001','analise',10),
 ('00000000-0000-0000-0000-000000000001','exigencias',15),
 ('00000000-0000-0000-0000-000000000001','deferido',3);

create table public.zoning_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  zone_code text not null,
  name text not null,
  to_max numeric, ca_max numeric,
  recuo_frontal numeric, recuo_lateral numeric, recuo_fundo numeric,
  gabarito_max numeric,
  usos text[] not null default '{}',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.zoning_rules to authenticated;
grant all on public.zoning_rules to service_role;
alter table public.zoning_rules enable row level security;
create policy "read zoning" on public.zoning_rules for select to authenticated using (tenant_id = public.current_tenant());
create policy "admin ins zoning" on public.zoning_rules for insert to authenticated with check (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
create policy "admin upd zoning" on public.zoning_rules for update to authenticated using (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
create policy "admin del zoning" on public.zoning_rules for delete to authenticated using (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
insert into public.zoning_rules (tenant_id, zone_code, name, to_max, ca_max, recuo_frontal, recuo_lateral, recuo_fundo, gabarito_max, usos) values
 ('00000000-0000-0000-0000-000000000001','ZR-1','Zona Residencial 1',0.5,1.0,4,1.5,3,9,'{residencial}'),
 ('00000000-0000-0000-0000-000000000001','ZM-2','Zona Mista 2',0.6,2.5,5,2,3,24,'{residencial,comercial}'),
 ('00000000-0000-0000-0000-000000000001','ZEIS','Zona Especial de Interesse Social',0.7,1.5,3,1,2,12,'{residencial}');

create sequence public.process_seq start 1001;
grant usage on sequence public.process_seq to authenticated;
create table public.processes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.current_tenant() references public.tenants(id),
  code text not null unique default ('IS-' || to_char(now(),'YYYY') || '-' || nextval('public.process_seq')),
  type public.process_type not null,
  title text not null,
  address text,
  applicant_name text,
  applicant_doc text,
  use_type text default 'residencial',
  status public.process_status not null default 'triagem',
  stage_started_at timestamptz not null default now(),
  stage_deadline timestamptz,
  lot_geom extensions.geometry(Polygon,4326),
  zone_code text,
  extracted jsonb not null default '{}',
  pre_parecer text,
  pavt jsonb,
  created_by uuid not null default auth.uid(),
  assigned_to uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.processes to authenticated;
grant all on public.processes to service_role;
alter table public.processes enable row level security;
create policy "read processes" on public.processes for select to authenticated using (tenant_id = public.current_tenant() and (created_by = auth.uid() or public.is_staff(auth.uid())));
create policy "create processes" on public.processes for insert to authenticated with check (tenant_id = public.current_tenant() and created_by = auth.uid());
create policy "update processes" on public.processes for update to authenticated using (tenant_id = public.current_tenant() and (created_by = auth.uid() or public.is_staff(auth.uid())));

create or replace function public.set_stage_deadline()
returns trigger language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.stage_started_at := now();
    select days into d from public.stage_slas where tenant_id = new.tenant_id and status = new.status;
    new.stage_deadline := case when d is null then null else now() + make_interval(days => d) end;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_stage_deadline before insert or update on public.processes for each row execute function public.set_stage_deadline();

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes(id) on delete cascade,
  tenant_id uuid not null default public.current_tenant(),
  doc_type text not null,
  file_name text not null,
  storage_path text not null,
  mime_type text,
  status text not null default 'pendente',
  extraction jsonb,
  issues jsonb not null default '[]',
  confidence numeric,
  uploaded_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.documents to authenticated;
grant all on public.documents to service_role;
alter table public.documents enable row level security;
create policy "read docs" on public.documents for select to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "insert docs" on public.documents for insert to authenticated with check (uploaded_by = auth.uid() and exists (select 1 from public.processes p where p.id = process_id));
create policy "update docs" on public.documents for update to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "delete own docs" on public.documents for delete to authenticated using (uploaded_by = auth.uid());

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes(id) on delete cascade,
  item text not null,
  expected text,
  found text,
  status text not null check (status in ('ok','alerta','erro')),
  source text,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.checklist_items to authenticated;
grant all on public.checklist_items to service_role;
alter table public.checklist_items enable row level security;
create policy "read checklist" on public.checklist_items for select to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "write checklist" on public.checklist_items for insert to authenticated with check (exists (select 1 from public.processes p where p.id = process_id));
create policy "del checklist" on public.checklist_items for delete to authenticated using (exists (select 1 from public.processes p where p.id = process_id));

create table public.requirements (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes(id) on delete cascade,
  description text not null,
  due_date date,
  created_by uuid not null default auth.uid(),
  resolved_at timestamptz,
  response text,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.requirements to authenticated;
grant all on public.requirements to service_role;
alter table public.requirements enable row level security;
create policy "read req" on public.requirements for select to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "staff create req" on public.requirements for insert to authenticated with check (public.is_staff(auth.uid()) and exists (select 1 from public.processes p where p.id = process_id));
create policy "update req" on public.requirements for update to authenticated using (exists (select 1 from public.processes p where p.id = process_id));

create table public.process_events (
  id bigserial primary key,
  process_id uuid not null references public.processes(id) on delete cascade,
  actor uuid default auth.uid(),
  actor_name text,
  event_type text not null,
  payload jsonb not null default '{}',
  prev_hash text,
  hash text,
  created_at timestamptz not null default now()
);
grant select, insert on public.process_events to authenticated;
grant usage on sequence public.process_events_id_seq to authenticated;
grant all on public.process_events to service_role;
alter table public.process_events enable row level security;
create policy "read events" on public.process_events for select to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "insert events" on public.process_events for insert to authenticated with check (exists (select 1 from public.processes p where p.id = process_id));

create or replace function public.chain_event_hash()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare last text;
begin
  select hash into last from public.process_events where process_id = new.process_id order by id desc limit 1;
  new.prev_hash := coalesce(last, 'GENESIS');
  new.created_at := now();
  new.actor := auth.uid();
  select coalesce(full_name,email) into new.actor_name from public.profiles where id = auth.uid();
  new.hash := encode(extensions.digest(new.prev_hash || '|' || new.process_id::text || '|' || new.event_type || '|' || new.payload::text || '|' || new.created_at::text, 'sha256'),'hex');
  return new;
end $$;
create trigger trg_chain before insert on public.process_events for each row execute function public.chain_event_hash();
create or replace function public.block_mutation() returns trigger language plpgsql set search_path = public as $$ begin raise exception 'Trilha de auditoria é imutável'; end $$;
create trigger trg_immutable before update or delete on public.process_events for each row execute function public.block_mutation();

create or replace function public.log_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.process_events (process_id, event_type, payload) values (new.id, 'processo_criado', jsonb_build_object('status', new.status, 'tipo', new.type));
  elsif new.status is distinct from old.status then
    insert into public.process_events (process_id, event_type, payload) values (new.id, 'status_alterado', jsonb_build_object('de', old.status, 'para', new.status));
  end if;
  return new;
end $$;
create trigger trg_log_status after insert or update on public.processes for each row execute function public.log_status_change();

create table public.permits (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes(id) on delete cascade,
  tenant_id uuid not null,
  code text not null unique,
  kind text not null,
  hash text not null,
  data jsonb not null default '{}',
  issued_by uuid not null default auth.uid(),
  issued_at timestamptz not null default now(),
  averbado_at timestamptz
);
grant select, insert, update on public.permits to authenticated;
grant all on public.permits to service_role;
alter table public.permits enable row level security;
create policy "read permits" on public.permits for select to authenticated using (tenant_id = public.current_tenant() and (public.is_staff(auth.uid()) or exists (select 1 from public.processes p where p.id = process_id)));
create policy "staff issue permits" on public.permits for insert to authenticated with check (tenant_id = public.current_tenant() and (public.has_role(auth.uid(),'analista') or public.has_role(auth.uid(),'admin')));
create policy "cartorio averba" on public.permits for update to authenticated using (tenant_id = public.current_tenant() and (public.has_role(auth.uid(),'cartorio') or public.has_role(auth.uid(),'admin')));

create or replace function public.validate_permit(_code text)
returns table(code text, kind text, hash text, issued_at timestamptz, process_code text, title text, address text, tenant_name text, averbado_at timestamptz)
language sql stable security definer set search_path = public as $$
  select pm.code, pm.kind, pm.hash, pm.issued_at, p.code, p.title, p.address, t.name, pm.averbado_at
  from public.permits pm join public.processes p on p.id = pm.process_id join public.tenants t on t.id = pm.tenant_id
  where pm.code = _code
$$;
grant execute on function public.validate_permit(text) to anon, authenticated;

create table public.caixa_reviews (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references public.processes(id) on delete cascade,
  program text not null default 'Minha Casa Minha Vida',
  faixa text,
  valor_financiamento numeric,
  status text not null default 'em_analise' check (status in ('em_analise','pendente','aprovado','reprovado')),
  checklist jsonb not null default '{}',
  notes text,
  reviewer uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.caixa_reviews to authenticated;
grant all on public.caixa_reviews to service_role;
alter table public.caixa_reviews enable row level security;
create policy "read caixa" on public.caixa_reviews for select to authenticated using (exists (select 1 from public.processes p where p.id = process_id));
create policy "caixa ins" on public.caixa_reviews for insert to authenticated with check (public.has_role(auth.uid(),'caixa') or public.has_role(auth.uid(),'admin'));
create policy "caixa upd" on public.caixa_reviews for update to authenticated using (public.has_role(auth.uid(),'caixa') or public.has_role(auth.uid(),'admin'));

create table public.gis_layers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.current_tenant(),
  name text not null,
  kind text not null check (kind in ('zoneamento','app','risco','marinha','faixa_dominio','outro')),
  color text not null default '#2563eb',
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.gis_layers to authenticated;
grant all on public.gis_layers to service_role;
alter table public.gis_layers enable row level security;
create policy "read layers" on public.gis_layers for select to authenticated using (tenant_id = public.current_tenant());
create policy "admin ins layers" on public.gis_layers for insert to authenticated with check (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));
create policy "admin del layers" on public.gis_layers for delete to authenticated using (tenant_id = public.current_tenant() and public.has_role(auth.uid(),'admin'));

create table public.gis_features (
  id uuid primary key default gen_random_uuid(),
  layer_id uuid not null references public.gis_layers(id) on delete cascade,
  tenant_id uuid not null,
  props jsonb not null default '{}',
  geom extensions.geometry(Geometry,4326) not null
);
create index gis_features_geom_idx on public.gis_features using gist (geom);
grant select on public.gis_features to authenticated;
grant all on public.gis_features to service_role;
alter table public.gis_features enable row level security;
create policy "read features" on public.gis_features for select to authenticated using (tenant_id = public.current_tenant());

create or replace function public.import_geojson_layer(_name text, _kind text, _color text, _geojson jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare lid uuid; f jsonb; t uuid := public.current_tenant();
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Apenas administradores'; end if;
  insert into public.gis_layers (tenant_id, name, kind, color) values (t, _name, _kind, _color) returning id into lid;
  for f in select * from jsonb_array_elements(_geojson->'features') loop
    insert into public.gis_features (layer_id, tenant_id, props, geom)
    values (lid, t, coalesce(f->'properties','{}'::jsonb), ST_SetSRID(ST_GeomFromGeoJSON((f->'geometry')::text),4326));
  end loop;
  return lid;
end $$;
grant execute on function public.import_geojson_layer(text,text,text,jsonb) to authenticated;

create or replace function public.layers_geojson()
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'color', l.color,
    'geojson', jsonb_build_object('type','FeatureCollection','features', coalesce((select jsonb_agg(jsonb_build_object('type','Feature','properties', f.props, 'geometry', ST_AsGeoJSON(f.geom)::jsonb)) from public.gis_features f where f.layer_id = l.id),'[]'::jsonb)))), '[]'::jsonb)
  from public.gis_layers l where l.tenant_id = public.current_tenant()
$$;
grant execute on function public.layers_geojson() to authenticated;

create or replace function public.set_lot_geometry(_process_id uuid, _geojson jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from public.processes p where p.id = _process_id and p.tenant_id = public.current_tenant() and (p.created_by = auth.uid() or public.is_staff(auth.uid()))) then
    raise exception 'Sem permissão';
  end if;
  update public.processes set lot_geom = ST_SetSRID(ST_GeomFromGeoJSON(_geojson::text),4326) where id = _process_id;
end $$;
grant execute on function public.set_lot_geometry(uuid,jsonb) to authenticated;

create or replace function public.analyze_lot(_process_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare g geometry; lot_area numeric; res jsonb; zone text;
begin
  select lot_geom into g from public.processes p where p.id = _process_id and p.tenant_id = public.current_tenant() and (p.created_by = auth.uid() or public.is_staff(auth.uid()));
  if g is null then return jsonb_build_object('error','Lote sem geometria'); end if;
  lot_area := ST_Area(g::geography);
  select coalesce(jsonb_agg(x), '[]'::jsonb) into res from (
    select l.name as layer, l.kind, f.props,
      round((ST_Area(ST_Intersection(f.geom, g)::geography) / nullif(lot_area,0) * 100)::numeric, 2) as pct
    from public.gis_features f join public.gis_layers l on l.id = f.layer_id
    where f.tenant_id = public.current_tenant() and ST_Intersects(f.geom, g)
  ) x;
  select x->'props'->>'zone_code' into zone from jsonb_array_elements(res) x where x->>'kind' = 'zoneamento' order by (x->>'pct')::numeric desc limit 1;
  if zone is not null then update public.processes set zone_code = zone where id = _process_id; end if;
  return jsonb_build_object('lot_area_m2', round(lot_area,2), 'centroid', ST_AsGeoJSON(ST_Centroid(g))::jsonb, 'overlaps', res, 'zone_code', zone, 'lot', ST_AsGeoJSON(g)::jsonb);
end $$;
grant execute on function public.analyze_lot(uuid) to authenticated;

do $$
declare t uuid := '00000000-0000-0000-0000-000000000001'; lz uuid; la uuid; lr uuid;
begin
  insert into public.gis_layers (tenant_id,name,kind,color) values (t,'Zoneamento Urbano','zoneamento','#2563eb') returning id into lz;
  insert into public.gis_layers (tenant_id,name,kind,color) values (t,'Áreas de Preservação Permanente','app','#16a34a') returning id into la;
  insert into public.gis_layers (tenant_id,name,kind,color) values (t,'Áreas de Risco Geológico','risco','#dc2626') returning id into lr;
  insert into public.gis_features (layer_id,tenant_id,props,geom) values
   (lz,t,'{"zone_code":"ZR-1","name":"Zona Residencial 1"}', extensions.ST_GeomFromText('POLYGON((-48.560 -27.600,-48.540 -27.600,-48.540 -27.585,-48.560 -27.585,-48.560 -27.600))',4326)),
   (lz,t,'{"zone_code":"ZM-2","name":"Zona Mista 2"}', extensions.ST_GeomFromText('POLYGON((-48.540 -27.600,-48.520 -27.600,-48.520 -27.585,-48.540 -27.585,-48.540 -27.600))',4326)),
   (lz,t,'{"zone_code":"ZEIS","name":"ZEIS"}', extensions.ST_GeomFromText('POLYGON((-48.560 -27.615,-48.520 -27.615,-48.520 -27.600,-48.560 -27.600,-48.560 -27.615))',4326)),
   (la,t,'{"name":"APP Córrego Itacorubi","faixa":"30m"}', extensions.ST_GeomFromText('POLYGON((-48.545 -27.605,-48.538 -27.605,-48.538 -27.590,-48.545 -27.590,-48.545 -27.605))',4326)),
   (lr,t,'{"name":"Encosta Morro da Cruz","grau":"alto"}', extensions.ST_GeomFromText('POLYGON((-48.530 -27.612,-48.522 -27.612,-48.522 -27.604,-48.530 -27.604,-48.530 -27.612))',4326));
end $$;

create policy "auth upload docs" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "auth read docs" on storage.objects for select to authenticated using (bucket_id = 'documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff(auth.uid())));
