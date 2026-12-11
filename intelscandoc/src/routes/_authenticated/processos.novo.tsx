import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TYPE_LABEL, type ProcessType } from "@/lib/workflow";
import { DOC_LABEL, REQUIRED_DOCS } from "@/lib/compliance";
import { typesFor } from "@/lib/modules";
import { useSession } from "@/lib/session";
import { consultarReceita } from "@/lib/integrations-mock";

export const Route = createFileRoute("/_authenticated/processos/novo")({
  head: () => ({ meta: [{ title: "Novo processo — IntelScan Doc" }, { name: "description", content: "Abrir novo processo." }] }),
  component: Novo,
});

function Novo() {
  const navigate = useNavigate();
  const s = useSession();
  const types = typesFor(s.module);
  const isGov = s.module === "gov";
  const [type, setType] = useState<ProcessType>(types[0]!);
  const [form, setForm] = useState({ title: "", address: "", applicant_name: "", applicant_doc: "", use_type: "residencial" });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const receita = form.applicant_doc ? await consultarReceita(form.applicant_doc) : null;
    const { data, error } = await supabase.from("processes").insert({ ...form, type, extracted: receita ? { receita } : {} }).select("id").single();
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    if (receita && receita.situacao !== "REGULAR") toast.warning(`CPF/CNPJ: ${receita.situacao}`);
    toast.success("Processo aberto. Agora anexe os documentos.");
    navigate({ to: "/processos/$id", params: { id: data.id } });
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Novo processo</h1>
        <p className="text-sm text-muted-foreground">Depois de abrir, você anexa os documentos e a IA faz a triagem.</p>
      </div>
      <div className="space-y-5 rounded-lg border bg-card p-6">
        <div className="space-y-2">
          <Label>Tipo de processo</Label>
          <Select value={type} onValueChange={(v) => setType(v as ProcessType)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{types.map((k) => <SelectItem key={k} value={k}>{TYPE_LABEL[k]}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Documentos exigidos: {(REQUIRED_DOCS[type] ?? []).map((d) => DOC_LABEL[d]).join(", ")}</p>
        </div>
        <div className="space-y-2"><Label>Título / objeto</Label><Input required value={form.title} onChange={set("title")} placeholder={isGov ? "Residência unifamiliar — Lote 12, Quadra B" : "Ex.: Cadastro de cliente — Maria Souza"} /></div>
        <div className="space-y-2"><Label>{isGov ? "Endereço do imóvel" : "Endereço"}</Label><Input value={form.address} onChange={set("address")} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>{isGov ? "Proprietário / requerente" : "Cliente (pessoa física ou jurídica)"}</Label><Input value={form.applicant_name} onChange={set("applicant_name")} /></div>
          <div className="space-y-2"><Label>CPF / CNPJ</Label><Input value={form.applicant_doc} onChange={set("applicant_doc")} /></div>
        </div>
        {isGov && <div className="space-y-2">
          <Label>Uso pretendido</Label>
          <Select value={form.use_type} onValueChange={(v) => setForm({ ...form, use_type: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{["residencial", "comercial", "misto", "industrial"].map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
      </div>
      <Button type="submit" disabled={saving}>{saving ? "Abrindo…" : "Abrir processo"}</Button>
    </form>
  );
}
