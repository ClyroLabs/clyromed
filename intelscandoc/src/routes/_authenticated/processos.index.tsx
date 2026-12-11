import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { STATUS_LABEL, TYPE_LABEL, slaInfo, type ProcessStatus } from "@/lib/workflow";
import { StatusBadge, SlaBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { LayoutGrid, List } from "lucide-react";

export const Route = createFileRoute("/_authenticated/processos/")({
  head: () => ({ meta: [{ title: "Processos — IntelScan Doc" }, { name: "description", content: "Kanban e lista de processos." }] }),
  component: Processos,
});

const COLS: ProcessStatus[] = ["triagem", "analise", "exigencias", "deferido", "emitido"];

function Processos() {
  const s = useSession();
  const [view, setView] = useState<"kanban" | "lista">("kanban");
  const [q, setQ] = useState("");
  const { data: procs = [], isLoading } = useQuery({
    queryKey: ["processes"],
    queryFn: async () => (await supabase.from("processes").select("id,code,title,status,type,address,applicant_name,stage_deadline,stage_started_at,sla_track,review_reason,created_at,updated_at,assigned_to").order("stage_deadline", { ascending: true, nullsFirst: false })).data ?? [],
  });
  const filtered = procs.filter((p) => !q || `${p.code} ${p.title} ${p.address ?? ""} ${p.applicant_name ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Processos</h1>
          <p className="text-sm text-muted-foreground">{s.isStaff ? "Fila priorizada por prazo" : "Acompanhe seus processos e prazos"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Button variant={view === "kanban" ? "default" : "outline"} size="icon" onClick={() => setView("kanban")} aria-label="Kanban"><LayoutGrid className="h-4 w-4" /></Button>
          <Button variant={view === "lista" ? "default" : "outline"} size="icon" onClick={() => setView("lista")} aria-label="Lista"><List className="h-4 w-4" /></Button>
          {s.has("requerente", "rt", "admin") && <Button asChild><Link to="/processos/novo">Novo</Link></Button>}
        </div>
      </div>
      {isLoading ? <p className="text-muted-foreground">Carregando…</p> : view === "kanban" ? (
        <div className="grid gap-4 overflow-x-auto lg:grid-cols-5">
          {COLS.map((c) => {
            const items = filtered.filter((p) => p.status === c || (c === "emitido" && p.status === "indeferido"));
            return (
              <div key={c} className="min-w-56 rounded-lg bg-muted/60 p-3">
                <p className="mb-3 flex justify-between text-sm font-medium"><span>{STATUS_LABEL[c]}</span><span className="font-mono text-muted-foreground">{items.length}</span></p>
                <div className="space-y-2">
                  {items.map((p) => {
                    const sla = slaInfo(p.stage_deadline, p.stage_started_at);
                    return (
                      <Link key={p.id} to="/processos/$id" params={{ id: p.id }} className={`block rounded-md border bg-card p-3 text-sm shadow-sm hover:border-primary ${sla.state === "vencido" && !["emitido", "indeferido"].includes(p.status) ? "border-l-4 border-l-destructive" : ""}`}>
                        <p className="font-mono text-[11px] text-muted-foreground">{p.code}</p>
                        <p className="mt-1 line-clamp-2 font-medium">{p.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{TYPE_LABEL[p.type]}</p>
                        <div className="mt-2 flex items-center justify-between"><SlaBadge deadline={p.stage_deadline} startedAt={p.stage_started_at} status={p.status} track={p.sla_track} />{p.status === "indeferido" && <StatusBadge status={p.status} />}</div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-3">Código</th><th className="p-3">Título</th><th className="p-3">Tipo</th><th className="p-3">Etapa</th><th className="p-3">Prazo</th></tr></thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-t hover:bg-muted/40">
                  <td className="p-3 font-mono text-xs"><Link to="/processos/$id" params={{ id: p.id }} className="text-primary">{p.code}</Link></td>
                  <td className="p-3">{p.title}</td>
                  <td className="p-3 text-muted-foreground">{TYPE_LABEL[p.type]}</td>
                  <td className="p-3"><StatusBadge status={p.status} /></td>
                  <td className="p-3"><SlaBadge deadline={p.stage_deadline} startedAt={p.stage_started_at} status={p.status} track={p.sla_track} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
