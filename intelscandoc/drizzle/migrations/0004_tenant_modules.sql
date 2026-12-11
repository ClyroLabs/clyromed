ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS module text NOT NULL DEFAULT 'gov';
ALTER TABLE public.tenants ADD CONSTRAINT tenants_module_chk CHECK (module IN ('gov','b2b2c'));
GRANT UPDATE ON public.tenants TO authenticated;
CREATE POLICY "admins update own tenant" ON public.tenants FOR UPDATE TO authenticated
  USING (id = public.current_tenant() AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (id = public.current_tenant() AND public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select exists (select 1 from public.user_roles where user_id = _user_id and role in ('analista','admin','cartorio','caixa','gestor_empresa','operador_empresa')) $$;

CREATE OR REPLACE FUNCTION public.current_module()
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select t.module from public.tenants t where t.id = public.current_tenant() $$;
GRANT EXECUTE ON FUNCTION public.current_module() TO authenticated;

CREATE OR REPLACE FUNCTION public.process_type_module(_t public.process_type)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ select case when _t::text in ('kyc_cadastro','credito_imobiliario','contrato_aditivo','admissao','cadastro_restaurante') then 'b2b2c'
  when _t::text = 'habitacional_caixa' then 'deprecated' else 'gov' end $$;

CREATE OR REPLACE FUNCTION public.validate_process_module()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
declare m text;
begin
  select module into m from public.tenants where id = new.tenant_id;
  if public.process_type_module(new.type) <> coalesce(m,'gov') then
    raise exception 'Tipo de processo não disponível no módulo desta organização';
  end if;
  return new;
end $$;
CREATE TRIGGER trg_validate_process_module BEFORE INSERT ON public.processes
  FOR EACH ROW EXECUTE FUNCTION public.validate_process_module();

COMMENT ON TABLE public.caixa_reviews IS 'DEPRECATED: módulo Caixa retirado das telas; dados mantidos';