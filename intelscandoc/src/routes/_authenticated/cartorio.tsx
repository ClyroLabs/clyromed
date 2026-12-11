import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { downloadPermitPdf } from "@/lib/permit-pdf";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/cartorio")({
  head: () => ({ meta: [{ title: "Cartório — IntelScan Doc" }, { name: "description", content: "Documentos emitidos para averbação." }] }),
  component: Cartorio,
});

function Cartorio() {
  const s = useSession();
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["permits-all"],
    queryFn: async () => (await supabase.from("permits").select("*, processes(code,title,address,id)").order("issued_at", { ascending: false })).data ?? [],
  });
  async function averbar(p: any) {
    const { error } = await supabase.from("permits").update({ averbado_at: new Date().toISOString() }).eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    await supabase.from("process_events").insert({ process_id: p.process_id, event_type: "averbacao_registrada", payload: { codigo: p.code } });
    toast.success("Averbação registrada");
    qc.invalidateQueries({ queryKey: ["permits-all"] });
  }
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-semibold">Cartório de Registro de Imóveis</h1><p className="text-sm text-muted-foreground">Alvarás e certidões emitidos, prontos para averbação na matrícula.</p></div>
      <div className="space-y-3">
        {data.map((p: any) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4">
            <div>
              <p className="eyebrow text-primary">{p.kind}</p>
              <p className="font-mono">{p.code}</p>
              <p className="text-sm text-muted-foreground"><Link to="/processos/$id" params={{ id: p.processes?.id }} className="hover:underline">{p.processes?.code} · {p.processes?.title}</Link></p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => downloadPermitPdf(p, s.tenantName)}>PDF</Button>
              {p.averbado_at ? <span className="text-sm text-success">Averbado em {new Date(p.averbado_at).toLocaleDateString("pt-BR")}</span> : <Button size="sm" onClick={() => averbar(p)}>Registrar averbação</Button>}
            </div>
          </div>
        ))}
        {data.length === 0 && <p className="text-sm text-muted-foreground">Nenhum documento emitido ainda.</p>}
      </div>
    </div>
  );
}
