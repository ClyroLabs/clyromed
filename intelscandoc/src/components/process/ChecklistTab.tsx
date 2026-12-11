import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { runCompliance } from "@/lib/intel.functions";
import { computeIndices } from "@/lib/compliance";
import { Button } from "@/components/ui/button";
import { CheckDot } from "@/components/StatusBadge";
import { Loader2, ShieldCheck } from "lucide-react";

export function ChecklistTab({ process }: { process: any }) {
  const qc = useQueryClient();
  const run = useServerFn(runCompliance);
  const [busy, setBusy] = useState(false);
  const { data: items = [] } = useQuery({
    queryKey: ["checklist", process.id],
    queryFn: async () => (await supabase.from("checklist_items").select("*").eq("process_id", process.id).order("status")).data ?? [],
  });
  const ex = (process.extracted ?? {}) as any;
  const { to, ca } = computeIndices(ex);

  async function go() {
    setBusy(true);
    try {
      const r = await run({ data: { processId: process.id } });
      toast.success(`Checklist gerado com ${r.items} itens`);
      if (r.aiError) toast.warning(`Pré-parecer: ${r.aiError}`);
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
    ["checklist", "process", "events"].forEach((k) => qc.invalidateQueries({ queryKey: [k, process.id] }));
  }

  const counts = { ok: 0, alerta: 0, erro: 0 } as Record<string, number>;
  items.forEach((i) => { counts[i.status] = (counts[i.status] ?? 0) + 1; });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-sm">
          <span className="flex items-center gap-1.5"><CheckDot status="ok" />{counts["ok"]} conformes</span>
          <span className="flex items-center gap-1.5"><CheckDot status="alerta" />{counts["alerta"]} alertas</span>
          <span className="flex items-center gap-1.5"><CheckDot status="erro" />{counts["erro"]} inconsistências</span>
        </div>
        <Button onClick={go} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}Gerar checklist e pré-parecer</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {[["Zona", process.zone_code ?? "—"], ["Área do terreno", ex.area_terreno ? `${ex.area_terreno} m²` : "—"], ["TO calculada", to != null ? to.toFixed(2) : "—"], ["CA calculado", ca != null ? ca.toFixed(2) : "—"]].map(([k, v]) => (
          <div key={k} className="rounded-md border bg-card p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="font-mono text-lg">{v}</p></div>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-3"></th><th className="p-3">Item</th><th className="p-3">Exigido</th><th className="p-3">Encontrado</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className={`border-t ${i.status === "erro" ? "bg-destructive/5" : ""}`}>
                <td className="p-3"><CheckDot status={i.status as any} /></td>
                <td className="p-3">{i.item}</td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{i.expected}</td>
                <td className={`p-3 font-mono text-xs ${i.status === "erro" ? "font-semibold text-destructive" : ""}`}>{i.found}</td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={4} className="p-4 text-muted-foreground">Gere o checklist após enviar os documentos e definir o lote no mapa.</td></tr>}
          </tbody>
        </table>
      </div>
      {process.pre_parecer && (
        <div className="rounded-lg border bg-card p-5">
          <p className="eyebrow text-primary">Pré-parecer técnico (IA)</p>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{process.pre_parecer}</p>
        </div>
      )}
    </div>
  );
}
