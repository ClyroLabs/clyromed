import { cn } from "@/lib/utils";
import { STATUS_LABEL, slaInfo, type ProcessStatus } from "@/lib/workflow";

const STATUS_STYLE: Record<ProcessStatus, string> = {
  triagem: "bg-secondary text-secondary-foreground",
  analise: "bg-primary/10 text-primary",
  exigencias: "bg-warning/20 text-warning-foreground",
  deferido: "bg-success/15 text-success",
  indeferido: "bg-destructive/10 text-destructive",
  emitido: "bg-ink text-ink-foreground",
};

export function StatusBadge({ status }: { status: ProcessStatus }) {
  return <span className={cn("inline-flex rounded px-2 py-0.5 text-xs font-medium", STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>;
}

export function SlaBadge({ deadline, startedAt, status, track }: { deadline: string | null; startedAt: string; status: ProcessStatus; track?: string | null }) {
  if (status === "emitido" || status === "indeferido") return null;
  const s = slaInfo(deadline, startedAt);
  if (s.state === "sem_prazo") return <span className="text-xs text-muted-foreground">Há {s.elapsedDays} dia(s)</span>;
  const msLeft = new Date(deadline!).getTime() - Date.now();
  const short = new Date(deadline!).getTime() - new Date(startedAt).getTime() <= 86_400_000;
  const tag = track === "humano" ? "Revisão humana" : track === "auto" ? "IA" : null;
  const fmt = (ms: number) => {
    const m = Math.round(Math.abs(ms) / 60_000);
    if (short || m < 120) return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
    return `${Math.ceil(Math.abs(ms) / 86_400_000)}d`;
  };
  const cls = s.state === "vencido" ? "text-destructive" : s.state === "atencao" ? "text-warning-foreground bg-warning/20 rounded px-1" : "text-muted-foreground";
  return (
    <span className={cn("font-mono text-xs", cls)}>
      {tag && <span className={cn("mr-1 rounded px-1 font-sans", track === "humano" ? "bg-accent/30 text-foreground" : "bg-primary/10 text-primary")}>{tag}</span>}
      {msLeft < 0 ? `Prazo vencido há ${fmt(msLeft)}` : `${fmt(msLeft)} restantes`}
    </span>
  );
}

export function CheckDot({ status }: { status: "ok" | "alerta" | "erro" }) {
  return <span className={cn("inline-block h-2.5 w-2.5 rounded-full", status === "ok" ? "bg-success" : status === "alerta" ? "bg-warning" : "bg-destructive")} />;
}
