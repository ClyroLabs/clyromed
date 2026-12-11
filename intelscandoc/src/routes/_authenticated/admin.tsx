import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABEL, useSession, type AppRole } from "@/lib/session";
import { MODULE_LABEL, MODULE_ROLES, type AppModule } from "@/lib/modules";
import { STATUS_LABEL, type ProcessStatus } from "@/lib/workflow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Administração — IntelScan Doc" }, { name: "description", content: "Usuários, regras urbanísticas, prazos e camadas GIS." }] }),
  component: Admin,
});


function Admin() {
  const s = useSession();
  if (!s.has("admin")) return <p>Acesso restrito a administradores.</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Administração</h1>
      <ModulePicker />
      <Tabs defaultValue="users">
        <TabsList><TabsTrigger value="users">Usuários e perfis</TabsTrigger>{s.module === "gov" && <TabsTrigger value="zones">Regras urbanísticas</TabsTrigger>}<TabsTrigger value="sla">Prazos (SLA)</TabsTrigger>{s.module === "gov" && <TabsTrigger value="gis">Camadas GIS</TabsTrigger>}</TabsList>
        <TabsContent value="users" className="mt-5"><Users /></TabsContent>
        <TabsContent value="zones" className="mt-5"><Zones /></TabsContent>
        <TabsContent value="sla" className="mt-5"><Slas /></TabsContent>
        <TabsContent value="gis" className="mt-5"><Gis /></TabsContent>
      </Tabs>
    </div>
  );
}

function ModulePicker() {
  const s = useSession();
  const qc = useQueryClient();
  async function change(m: AppModule) {
    const { error } = await supabase.from("tenants").update({ module: m }).eq("id", s.tenantId);
    if (error) { toast.error(error.message); return; }
    toast.success(`Organização agora usa o módulo ${MODULE_LABEL[m]}`);
    qc.invalidateQueries({ queryKey: ["me"] });
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
      <div className="flex-1"><p className="font-medium">Tipo da organização</p><p className="text-xs text-muted-foreground">Governo usa o módulo GOV/B2G; Empresa usa o B2B2C. Processos já abertos continuam guardados.</p></div>
      <Select value={s.module} onValueChange={(v) => change(v as AppModule)}>
        <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="gov">Governo — {MODULE_LABEL.gov}</SelectItem><SelectItem value="b2b2c">Empresa — {MODULE_LABEL.b2b2c}</SelectItem></SelectContent>
      </Select>
    </div>
  );
}

function Users() {
  const ROLES = MODULE_ROLES[useSession().module];
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([supabase.from("profiles").select("id,full_name,email").order("created_at"), supabase.from("user_roles").select("user_id,role")]);
      return (profiles ?? []).map((p) => ({ ...p, roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role as AppRole) }));
    },
  });
  async function toggle(userId: string, role: AppRole, has: boolean) {
    const { error } = has ? await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", role) : await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  }
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-3">Usuário</th>{ROLES.map((r) => <th key={r} className="p-3 text-center">{ROLE_LABEL[r]}</th>)}</tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id} className="border-t">
              <td className="p-3"><p className="font-medium">{u.full_name}</p><p className="text-xs text-muted-foreground">{u.email}</p></td>
              {ROLES.map((r) => { const has = u.roles.includes(r); return <td key={r} className="p-3 text-center"><input type="checkbox" className="accent-primary" checked={has} onChange={() => toggle(u.id, r, has)} /></td>; })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Zones() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["zones"], queryFn: async () => (await supabase.from("zoning_rules").select("*").order("zone_code")).data ?? [] });
  const empty = { zone_code: "", name: "", to_max: "", ca_max: "", recuo_frontal: "", recuo_lateral: "", recuo_fundo: "", gabarito_max: "", usos: "residencial" };
  const [f, setF] = useState(empty);
  const n = (v: string) => (v === "" ? null : Number(v));
  async function add() {
    const { data: t } = await supabase.from("profiles").select("tenant_id").single();
    const { error } = await supabase.from("zoning_rules").insert({ tenant_id: t!.tenant_id!, zone_code: f.zone_code, name: f.name, to_max: n(f.to_max), ca_max: n(f.ca_max), recuo_frontal: n(f.recuo_frontal), recuo_lateral: n(f.recuo_lateral), recuo_fundo: n(f.recuo_fundo), gabarito_max: n(f.gabarito_max), usos: f.usos.split(",").map((x) => x.trim()).filter(Boolean) });
    if (error) { toast.error(error.message); return; }
    setF(empty); qc.invalidateQueries({ queryKey: ["zones"] });
  }
  async function del(id: string) { await supabase.from("zoning_rules").delete().eq("id", id); qc.invalidateQueries({ queryKey: ["zones"] }); }
  const cols: [keyof typeof empty, string][] = [["zone_code", "Código"], ["name", "Nome"], ["to_max", "TO máx"], ["ca_max", "CA máx"], ["recuo_frontal", "Recuo fr."], ["recuo_lateral", "Recuo lat."], ["recuo_fundo", "Recuo fundo"], ["gabarito_max", "Gabarito"], ["usos", "Usos"]];
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr>{cols.map(([, l]) => <th key={l} className="p-3">{l}</th>)}<th /></tr></thead>
          <tbody>
            {data.map((z) => (
              <tr key={z.id} className="border-t font-mono text-xs">
                <td className="p-3">{z.zone_code}</td><td className="p-3 font-sans">{z.name}</td><td className="p-3">{z.to_max}</td><td className="p-3">{z.ca_max}</td><td className="p-3">{z.recuo_frontal}</td><td className="p-3">{z.recuo_lateral}</td><td className="p-3">{z.recuo_fundo}</td><td className="p-3">{z.gabarito_max}</td><td className="p-3">{z.usos.join(", ")}</td>
                <td className="p-3"><Button size="sm" variant="ghost" onClick={() => del(z.id)}>Remover</Button></td>
              </tr>
            ))}
            <tr className="border-t">{cols.map(([k, l]) => <td key={k} className="p-2"><Input placeholder={l} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></td>)}<td className="p-2"><Button size="sm" onClick={add} disabled={!f.zone_code || !f.name}>Adicionar</Button></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Slas() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["slas"], queryFn: async () => (await supabase.from("stage_slas").select("*")).data ?? [] });
  async function save(status: ProcessStatus, days: number, tenant_id: string) {
    const { error } = await supabase.from("stage_slas").update({ days }).eq("tenant_id", tenant_id).eq("status", status);
    if (error) { toast.error(error.message); return; }
    toast.success("Prazo atualizado"); qc.invalidateQueries({ queryKey: ["slas"] });
  }
  return (
    <div className="max-w-md space-y-3 rounded-lg border bg-card p-5">
      {data.map((s) => (
        <div key={s.status} className="flex items-center justify-between gap-3">
          <span className="text-sm">{STATUS_LABEL[s.status]}</span>
          <div className="flex items-center gap-2"><Input type="number" min={1} defaultValue={s.days} className="w-20" onBlur={(e) => Number(e.target.value) !== s.days && save(s.status, Number(e.target.value), s.tenant_id)} /><span className="text-xs text-muted-foreground">dias</span></div>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Novos prazos valem para as próximas mudanças de etapa.</p>
    </div>
  );
}

function Gis() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["layers"], queryFn: async () => ((await supabase.rpc("layers_geojson")).data as any[]) ?? [] });
  const [name, setName] = useState("");
  const [kind, setKind] = useState("zoneamento");
  const [color, setColor] = useState("#7c3aed");
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const gj = JSON.parse(await file.text());
      if (gj.type !== "FeatureCollection") throw new Error("O arquivo precisa ser um GeoJSON FeatureCollection (EPSG:4326)");
      const { error } = await supabase.rpc("import_geojson_layer", { _name: name || file.name, _kind: kind, _color: color, _geojson: gj });
      if (error) throw error;
      toast.success(`Camada importada (${gj.features.length} feições)`);
      qc.invalidateQueries({ queryKey: ["layers"] });
    } catch (err: any) { toast.error(err.message); }
  }
  async function del(id: string) { await supabase.from("gis_layers").delete().eq("id", id); qc.invalidateQueries({ queryKey: ["layers"] }); }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-4">
        <Input placeholder="Nome da camada" value={name} onChange={(e) => setName(e.target.value)} className="w-56" />
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>{[["zoneamento", "Zoneamento (props.zone_code)"], ["app", "APP"], ["risco", "Área de risco"], ["marinha", "Terreno de marinha"], ["faixa_dominio", "Faixa de domínio"], ["outro", "Outro"]].map(([k, v]) => <SelectItem key={k} value={k!}>{v}</SelectItem>)}</SelectContent>
        </Select>
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-12 rounded border" />
        <Button asChild><label className="cursor-pointer">Importar GeoJSON<input type="file" accept=".geojson,.json" className="hidden" onChange={upload} /></label></Button>
      </div>
      <ul className="space-y-2">
        {data.map((l: any) => (
          <li key={l.id} className="flex items-center justify-between rounded-md border bg-card px-4 py-2 text-sm">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: l.color }} />{l.name} <span className="text-xs text-muted-foreground">· {l.kind} · {l.geojson.features.length} feições</span></span>
            <Button size="sm" variant="ghost" onClick={() => del(l.id)}>Remover</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
