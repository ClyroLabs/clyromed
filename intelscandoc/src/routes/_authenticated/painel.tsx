import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABEL, useSession } from "@/lib/session";
import { MODULE_LABEL, typesFor } from "@/lib/modules";
import { TYPE_LABEL } from "@/lib/workflow";
import { Layers, ShieldCheck } from "lucide-react";
import { STATUS_LABEL, STATUS_ORDER, slaInfo, type ProcessStatus } from "@/lib/workflow";
import { StatusBadge, SlaBadge } from "@/components/StatusBadge";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({ meta: [{ title: "Painel — IntelScan Doc" }, { name: "description", content: "Seu espaço de gestão inteligente de processos, documentos e prazos." }, { property: "og:title", content: "Painel — IntelScan Doc" }, { property: "og:description", content: "Seu espaço de gestão inteligente de processos, documentos e prazos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Painel,
});

function Painel() {
  const s = useSession();
  const { data: procs = [] } = useQuery({
    queryKey: ["processes"],
    queryFn: async () => (await supabase.from("processes").select("id,code,title,status,type,stage_deadline,stage_started_at,sla_track,review_reason,created_at,updated_at,assigned_to").order("updated_at", { ascending: false })).data ?? [],
  });
  useEffect(() => { void supabase.rpc("escalate_overdue_auto"); }, []);
  const active = procs.filter((p) => !["emitido", "indeferido"].includes(p.status));
  const vencidos = active.filter((p) => slaInfo(p.stage_deadline, p.stage_started_at).state === "vencido").length;
  const slaOk = active.length ? Math.round(((active.length - vencidos) / active.length) * 100) : 100;

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow text-muted-foreground">{s.tenantName}</p>
        <h1 className="mt-1 break-words text-3xl font-semibold">{s.greetingName ? `Olá, ${s.greetingName}` : "Boas-vindas ao IntelScan Doc"}</h1>
        {s.roles.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{s.roles.map((r) => ROLE_LABEL[r]).join(" · ")}</p>}
      </div>
      <div className="rounded-lg border border-accent/40 bg-gradient-to-r from-primary to-primary/85 p-5 text-primary-foreground">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent"><Layers className="h-4 w-4" />Módulo ativo</p>
            <p className="mt-1 font-display text-2xl font-semibold">{MODULE_LABEL[s.module]}</p>
            <p className="mt-1 text-sm opacity-80">{s.module === "gov" ? "Prefeituras, cartórios e registro de imóveis." : "Empresas atendendo pessoas físicas e jurídicas."}</p>
          </div>
          {s.has("admin") && <Link to="/admin" className="rounded-full border border-accent/60 px-4 py-1.5 text-sm text-accent transition-shadow hover:shadow-[var(--glow-accent)]">Trocar módulo</Link>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {typesFor(s.module).map((t) => <span key={t} className="rounded-full bg-primary-foreground/10 px-3 py-1 text-xs">{TYPE_LABEL[t]}</span>)}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs opacity-75"><ShieldCheck className="h-3.5 w-3.5 text-accent" />Dados pessoais são tarjados no seu aparelho antes de qualquer leitura por IA.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Dentro de 30 min (IA)", active.filter((p) => p.sla_track === "auto" && slaInfo(p.stage_deadline, p.stage_started_at).state !== "vencido").length],
          ["Em revisão humana (até 3 dias)", active.filter((p) => p.sla_track === "humano").length],
          ["Prazos vencidos", vencidos],
          ["SLA cumprido", `${slaOk}%`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-card p-5">
            <p className="text-sm text-muted-foreground">{k}</p>
            <p className="mt-2 font-display text-3xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="rounded-lg border bg-card p-5">
        <h2 className="font-semibold">Processos por etapa</h2>
        <div className="mt-4 space-y-2">
          {STATUS_ORDER.map((st) => {
            const n = procs.filter((p) => p.status === st).length;
            const pct = procs.length ? (n / procs.length) * 100 : 0;
            return (
              <div key={st} className="flex items-center gap-3 text-sm">
                <span className="w-32 text-muted-foreground">{STATUS_LABEL[st as ProcessStatus]}</span>
                <div className="h-2 flex-1 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} /></div>
                <span className="w-8 text-right font-mono">{n}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b p-5">
          <h2 className="font-semibold">Movimentação recente</h2>
          <Link to="/processos" className="text-sm text-primary">Ver todos</Link>
        </div>
        {procs.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">Nenhum processo ainda. {s.has("requerente", "rt") && <Link to="/processos/novo" className="text-primary">Abrir o primeiro processo</Link>}</p>
        ) : (
          procs.slice(0, 6).map((p) => (
            <Link key={p.id} to="/processos/$id" params={{ id: p.id }} className="flex items-center justify-between gap-4 border-b px-5 py-3 last:border-0 hover:bg-muted/50">
              <div className="min-w-0"><p className="font-mono text-xs text-muted-foreground">{p.code}</p><p className="truncate text-sm font-medium">{p.title}</p></div>
              <div className="flex shrink-0 items-center gap-3"><SlaBadge deadline={p.stage_deadline} startedAt={p.stage_started_at} status={p.status} track={p.sla_track} /><StatusBadge status={p.status} /></div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
