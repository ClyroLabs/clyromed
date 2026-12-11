import { useState } from "react";
import { notifyStatusChange } from "@/lib/notify.functions";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { issuePermit } from "@/lib/intel.functions";
import { downloadPermitPdf } from "@/lib/permit-pdf";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Link2, ShieldCheck } from "lucide-react";

export function RequirementsTab({ process }: { process: any }) {
  const s = useSession();
  const qc = useQueryClient();
  const [desc, setDesc] = useState("");
  const [due, setDue] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { data: reqs = [] } = useQuery({
    queryKey: ["reqs", process.id],
    queryFn: async () => (await supabase.from("requirements").select("*").eq("process_id", process.id).order("created_at")).data ?? [],
  });
  const refresh = () => ["reqs", "events", "process"].forEach((k) => qc.invalidateQueries({ queryKey: [k, process.id] }));

  async function add() {
    if (!desc.trim()) return;
    const { error } = await supabase.from("requirements").insert({ process_id: process.id, description: desc, due_date: due || null });
    if (error) { toast.error(error.message); return; }
    await supabase.from("process_events").insert({ process_id: process.id, event_type: "exigencia_emitida", payload: { descricao: desc, prazo: due } });
    if (process.status !== "exigencias") await supabase.from("processes").update({ status: "exigencias" }).eq("id", process.id);
    notifyStatusChange({ data: { processId: process.id, origin: window.location.origin, note: `Nova exigência: ${desc}${due ? ` (prazo ${due})` : ""}` } }).catch(() => {});
    setDesc(""); setDue("");
    toast.success("Exigência emitida ao requerente");
    refresh();
  }
  async function resolve(id: string) {
    const { error } = await supabase.from("requirements").update({ resolved_at: new Date().toISOString(), response: answers[id] ?? "" }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    await supabase.from("process_events").insert({ process_id: process.id, event_type: "exigencia_respondida", payload: { resposta: answers[id] ?? "" } });
    toast.success("Resposta registrada");
    refresh();
  }

  return (
    <div className="space-y-4">
      {s.isStaff && !["emitido", "indeferido"].includes(process.status) && (
        <div className="space-y-2 rounded-lg border bg-card p-4">
          <Textarea placeholder="Descreva a exigência de forma clara…" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <div className="flex gap-2"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-48" /><Button onClick={add}>Emitir exigência</Button></div>
        </div>
      )}
      {reqs.map((r) => {
        const late = !r.resolved_at && r.due_date && new Date(r.due_date) < new Date();
        return (
          <div key={r.id} className="rounded-lg border bg-card p-4 text-sm">
            <div className="flex justify-between gap-3">
              <p>{r.description}</p>
              <span className={`shrink-0 font-mono text-xs ${late ? "text-destructive" : "text-muted-foreground"}`}>
                {r.resolved_at ? "Respondida" : r.due_date ? `Prazo ${new Date(r.due_date + "T12:00").toLocaleDateString("pt-BR")}` : "Sem prazo"}
              </span>
            </div>
            {r.response && <p className="mt-2 border-l-2 border-primary pl-3 text-muted-foreground">{r.response}</p>}
            {!r.resolved_at && (
              <div className="mt-3 flex gap-2">
                <Input placeholder="Resposta / correção realizada" value={answers[r.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [r.id]: e.target.value })} />
                <Button variant="outline" onClick={() => resolve(r.id)}>Responder</Button>
              </div>
            )}
          </div>
        );
      })}
      {reqs.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma exigência.</p>}
    </div>
  );
}

export function AuditTab({ processId }: { processId: string }) {
  const { data: ev = [] } = useQuery({
    queryKey: ["events", processId],
    queryFn: async () => (await supabase.from("process_events").select("*").eq("process_id", processId).order("id")).data ?? [],
  });
  const intact = ev.every((e, i) => (i === 0 ? e.prev_hash === "GENESIS" : e.prev_hash === ev[i - 1]?.hash));
  return (
    <div className="space-y-3">
      <p className={`flex items-center gap-2 text-sm ${intact ? "text-success" : "text-destructive"}`}>
        <ShieldCheck className="h-4 w-4" /> {intact ? `Cadeia íntegra · ${ev.length} eventos encadeados por SHA-256` : "Cadeia de hashes inconsistente"}
      </p>
      <ol className="relative space-y-4 border-l pl-6">
        {ev.map((e) => (
          <li key={e.id} className="text-sm">
            <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-background bg-primary" />
            <p className="font-medium">{e.event_type.replace(/_/g, " ")}</p>
            <p className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")} · {e.actor_name ?? "sistema"}</p>
            <p className="mt-1 font-mono text-[11px] text-muted-foreground">{JSON.stringify(e.payload)}</p>
            <p className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-muted-foreground/70"><Link2 className="h-3 w-3" />{e.hash?.slice(0, 24)}…</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function PermitTab({ process }: { process: any }) {
  const s = useSession();
  const qc = useQueryClient();
  const issue = useServerFn(issuePermit);
  const [busy, setBusy] = useState(false);
  const { data: permits = [] } = useQuery({
    queryKey: ["permits", process.id],
    queryFn: async () => (await supabase.from("permits").select("*").eq("process_id", process.id)).data ?? [],
  });
  async function go() {
    setBusy(true);
    try {
      const r = await issue({ data: { processId: process.id } });
      toast.success(`Emitido ${r.code}`);
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
    ["permits", "process", "events"].forEach((k) => qc.invalidateQueries({ queryKey: [k, process.id] }));
  }
  return (
    <div className="space-y-4">
      {process.status === "deferido" && s.has("analista", "admin") && permits.length === 0 && (
        <Button onClick={go} disabled={busy}>Emitir documento com QR Code</Button>
      )}
      {permits.map((p) => (
        <div key={p.id} className="rounded-lg border bg-card p-5">
          <p className="eyebrow text-primary">{p.kind}</p>
          <p className="mt-1 font-mono text-xl">{p.code}</p>
          <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">SHA-256 {p.hash}</p>
          <p className="mt-1 text-xs text-muted-foreground">Emitido em {new Date(p.issued_at).toLocaleString("pt-BR")} · {p.averbado_at ? `Averbado em ${new Date(p.averbado_at).toLocaleDateString("pt-BR")}` : "Aguardando averbação"}</p>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" onClick={() => downloadPermitPdf(p, s.tenantName)}><Download className="mr-2 h-4 w-4" />Baixar PDF</Button>
            <Button variant="ghost" asChild><Link to="/validar/$code" params={{ code: p.code }}>Página de validação</Link></Button>
          </div>
        </div>
      ))}
      {permits.length === 0 && process.status !== "deferido" && <p className="text-sm text-muted-foreground">O documento é emitido após o deferimento.</p>}
    </div>
  );
}

