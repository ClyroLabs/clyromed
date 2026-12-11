import { createFileRoute, Link } from "@tanstack/react-router";
import { notifyStatusChange } from "@/lib/notify.functions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { STATUS_LABEL, STATUS_LABEL_B2B2C, TYPE_LABEL, nextStatuses, type ProcessStatus } from "@/lib/workflow";
import { consultarTributos } from "@/lib/integrations-mock";
import { StatusBadge, SlaBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DocumentsTab } from "@/components/process/DocumentsTab";
import { ChecklistTab } from "@/components/process/ChecklistTab";
import { GisTab } from "@/components/process/GisTab";
import { AuditTab, PermitTab, RequirementsTab } from "@/components/process/SideTabs";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/processos/$id")({
  head: () => ({ meta: [{ title: "Processo — IntelScan Doc" }, { name: "description", content: "Detalhes do processo." }] }),
  component: Detalhe,
});

const STEPS: ProcessStatus[] = ["triagem", "analise", "exigencias", "deferido", "emitido"];

function Detalhe() {
  const { id } = Route.useParams();
  const s = useSession();
  const qc = useQueryClient();
  const { data: p, isLoading } = useQuery({
    queryKey: ["process", id],
    queryFn: async () => (await supabase.from("processes").select("*").eq("id", id).maybeSingle()).data,
  });
  const { data: tributos } = useQuery({ queryKey: ["tributos", id], queryFn: () => consultarTributos(id.slice(0, 8)), enabled: s.isStaff });

  if (isLoading) return <p className="text-muted-foreground">Carregando…</p>;
  if (!p) return <p>Processo não encontrado. <Link to="/processos" className="text-primary">Voltar</Link></p>;

  async function move(to: ProcessStatus) {
    const { error } = await supabase.from("processes").update({ status: to }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Processo movido para ${STATUS_LABEL[to]}`);
    notifyStatusChange({ data: { processId: id, origin: window.location.origin } }).catch(() => {});
    ["process", "events"].forEach((k) => qc.invalidateQueries({ queryKey: [k, id] }));
    qc.invalidateQueries({ queryKey: ["processes"] });
  }

  const canEditLot = p.created_by === s.userId || s.isStaff;
  const isOwner = p.created_by === s.userId;
  const transitions = nextStatuses(p.status).filter((t) => t !== "emitido");
  const isGov = s.module === "gov";
  const LBL = isGov ? STATUS_LABEL : STATUS_LABEL_B2B2C;
  const canMove = s.has("analista", "admin", "gestor_empresa", "operador_empresa");

  return (
    <div className="space-y-6">
      <Link to="/processos" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Processos</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-muted-foreground">{p.code} · {TYPE_LABEL[p.type]}</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">{p.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{p.address} {p.applicant_name && `· ${p.applicant_name}`}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2"><StatusBadge status={p.status} /><SlaBadge deadline={p.stage_deadline} startedAt={p.stage_started_at} status={p.status} track={p.sla_track} /></div>
          {canMove && transitions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {transitions.map((t) => (
                <Button key={t} size="sm" variant={t === "indeferido" ? "outline" : t === "deferido" ? "default" : "secondary"} onClick={() => move(t)}>
                  {t === "analise" ? "Enviar para análise" : t === "deferido" ? (isGov ? "Deferir" : "Aprovar") : t === "indeferido" ? (isGov ? "Indeferir" : "Reprovar") : LBL[t]}
                </Button>
              ))}
            </div>
          )}
          {isOwner && p.status === "exigencias" && <Button size="sm" onClick={() => move("analise")}>Reenviar para análise</Button>}
        </div>
      </div>

      <ol className="grid grid-cols-5 gap-1">
        {STEPS.map((st) => {
          const idx = STEPS.indexOf(p.status as ProcessStatus);
          const i = STEPS.indexOf(st);
          const reached = p.status === "indeferido" ? false : i <= idx;
          return (
            <li key={st} className="text-xs">
              <div className={`h-1.5 rounded ${reached ? "bg-primary" : "bg-muted"}`} />
              <p className={`mt-1.5 ${st === p.status ? "font-semibold" : "text-muted-foreground"}`}>{LBL[st]}</p>
            </li>
          );
        })}
      </ol>

      {s.isStaff && tributos && (
        <div className="flex flex-wrap gap-4 rounded-md border bg-card px-4 py-2 text-xs text-muted-foreground">
          <span>{tributos.fonte}</span><span>IPTU: <b className={tributos.iptu === "EM DIA" ? "text-success" : "text-destructive"}>{tributos.iptu}</b></span>
          <span>ITBI: <b>{tributos.itbi}</b></span>
          {(p.extracted as any)?.receita && <span>Receita: <b>{(p.extracted as any).receita.situacao}</b></span>}
        </div>
      )}

      <Tabs defaultValue="docs">
        <TabsList className="flex-wrap">
          <TabsTrigger value="docs">Documentos</TabsTrigger>
          <TabsTrigger value="check">Conformidade</TabsTrigger>
          {isGov && <TabsTrigger value="gis">GIS / PAVT</TabsTrigger>}
          <TabsTrigger value="req">Exigências</TabsTrigger>
          <TabsTrigger value="permit">{isGov ? "Alvará" : "Certificado"}</TabsTrigger>
          <TabsTrigger value="audit">Auditoria</TabsTrigger>
        </TabsList>
        <TabsContent value="docs" className="mt-5"><DocumentsTab process={p} /></TabsContent>
        <TabsContent value="check" className="mt-5"><ChecklistTab process={p} /></TabsContent>
        {isGov && <TabsContent value="gis" className="mt-5"><GisTab process={p} canEdit={canEditLot} /></TabsContent>}
        <TabsContent value="req" className="mt-5"><RequirementsTab process={p} /></TabsContent>
        <TabsContent value="permit" className="mt-5"><PermitTab process={p} /></TabsContent>
        <TabsContent value="audit" className="mt-5"><AuditTab processId={p.id} /></TabsContent>
      </Tabs>
    </div>
  );
}
