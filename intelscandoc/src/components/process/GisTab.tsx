import { lazy, Suspense, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { generatePavt } from "@/lib/intel.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, MapPinned, Undo2 } from "lucide-react";

const LotMap = lazy(() => import("@/components/LotMap"));

const ENQ: Record<string, string> = { licenciamento_direto: "Licenciamento direto", notificacao_inconformidade: "Notificação de inconformidade", reurb_s: "REURB-S (interesse social)", reurb_e: "REURB-E (interesse específico)", inviavel: "Inviável" };

export function GisTab({ process, canEdit }: { process: any; canEdit: boolean }) {
  const qc = useQueryClient();
  const pavtFn = useServerFn(generatePavt);
  const [draft, setDraft] = useState<[number, number][]>([]);
  const [coords, setCoords] = useState({ lat: "", lng: "", w: "12", h: "30" });
  const [busy, setBusy] = useState(false);
  const { data: layers = [] } = useQuery({ queryKey: ["layers"], queryFn: async () => ((await supabase.rpc("layers_geojson")).data as any[]) ?? [] });
  const pavt = process.pavt as any;
  const lot = pavt?.gis?.lot ?? null;
  const { data: lotGeo } = useQuery({
    queryKey: ["lot", process.id, process.updated_at],
    queryFn: async () => {
      const { data } = await supabase.rpc("analyze_lot", { _process_id: process.id });
      return (data as any)?.lot ? (data as any) : null;
    },
  });

  async function saveLot(ring: [number, number][]) {
    const closed = [...ring, ring[0]!].map(([la, ln]) => [ln, la]);
    const { error } = await supabase.rpc("set_lot_geometry", { _process_id: process.id, _geojson: { type: "Polygon", coordinates: [closed] } as any });
    if (error) { toast.error(error.message); return; }
    await supabase.from("process_events").insert({ process_id: process.id, event_type: "lote_georreferenciado", payload: { vertices: ring.length } });
    setDraft([]);
    toast.success("Lote georreferenciado");
    ["lot", "process", "events"].forEach((k) => qc.invalidateQueries({ queryKey: [k, process.id] }));
  }

  function rectFromCoords() {
    const lat = parseFloat(coords.lat), lng = parseFloat(coords.lng), w = parseFloat(coords.w), h = parseFloat(coords.h);
    if ([lat, lng, w, h].some(Number.isNaN)) { toast.error("Preencha as coordenadas"); return; }
    const dLat = h / 111320, dLng = w / (111320 * Math.cos((lat * Math.PI) / 180));
    saveLot([[lat, lng], [lat, lng + dLng], [lat + dLat, lng + dLng], [lat + dLat, lng]]);
  }

  async function runPavt() {
    setBusy(true);
    const r = await pavtFn({ data: { processId: process.id } });
    setBusy(false);
    if (r.ok) toast.success("PAVT emitido"); else toast.error(r.error);
    ["process", "events", "lot"].forEach((k) => qc.invalidateQueries({ queryKey: [k, process.id] }));
  }

  const g = lotGeo ?? pavt?.gis;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        <ClientOnly fallback={<div className="h-[420px] rounded-md border bg-muted" />}>
          <Suspense fallback={<div className="h-[420px] rounded-md border bg-muted" />}>
            <LotMap layers={layers} lot={lotGeo?.lot ?? lot} draft={draft} onClick={canEdit ? (la, ln) => setDraft((d) => [...d, [la, ln]]) : undefined} />
          </Suspense>
        </ClientOnly>
        <div className="flex flex-wrap gap-3 text-xs">
          {layers.map((l: any) => <span key={l.id} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: l.color }} />{l.name}</span>)}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Clique no mapa para marcar os vértices do lote ({draft.length}).</span>
            <Button size="sm" variant="outline" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}><Undo2 className="h-3.5 w-3.5" /></Button>
            <Button size="sm" disabled={draft.length < 3} onClick={() => saveLot(draft)}>Salvar polígono</Button>
          </div>
        )}
      </div>
      <div className="space-y-4">
        {canEdit && (
          <div className="space-y-2 rounded-lg border bg-card p-4">
            <p className="text-sm font-medium">Ou informe coordenadas</p>
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Latitude" value={coords.lat} onChange={(e) => setCoords({ ...coords, lat: e.target.value })} />
              <Input placeholder="Longitude" value={coords.lng} onChange={(e) => setCoords({ ...coords, lng: e.target.value })} />
              <Input placeholder="Testada (m)" value={coords.w} onChange={(e) => setCoords({ ...coords, w: e.target.value })} />
              <Input placeholder="Profundidade (m)" value={coords.h} onChange={(e) => setCoords({ ...coords, h: e.target.value })} />
            </div>
            <Button size="sm" variant="outline" className="w-full" onClick={rectFromCoords}><MapPinned className="mr-2 h-4 w-4" />Criar lote</Button>
            <p className="text-xs text-muted-foreground">Área de demonstração: lat −27,60 · lng −48,54</p>
          </div>
        )}
        {g?.overlaps && (
          <div className="rounded-lg border bg-card p-4 text-sm">
            <p className="font-medium">Sobreposição espacial</p>
            <p className="mt-1 text-xs text-muted-foreground">Área do lote: {g.lot_area_m2} m² · Zona: {g.zone_code ?? "—"}</p>
            <ul className="mt-3 space-y-1.5">
              {g.overlaps.map((o: any, i: number) => (
                <li key={i} className="flex justify-between gap-2"><span className={o.kind === "app" || o.kind === "risco" ? "text-destructive" : ""}>{o.layer}{o.props?.name ? ` · ${o.props.name}` : ""}</span><span className="font-mono">{o.pct}%</span></li>
              ))}
              {g.overlaps.length === 0 && <li className="text-muted-foreground">Nenhuma camada intersecta o lote.</li>}
            </ul>
          </div>
        )}
        <Button className="w-full" onClick={runPavt} disabled={busy || !lotGeo}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Emitir PAVT</Button>
        {pavt?.enquadramento && (
          <div className="rounded-lg border-2 border-primary/30 bg-card p-4 text-sm">
            <p className="eyebrow text-primary">Parecer de viabilidade</p>
            <p className="mt-2 font-display text-lg font-semibold">{ENQ[pavt.enquadramento]}</p>
            <p className="mt-2 text-muted-foreground">{pavt.justificativa}</p>
            {pavt.restricoes?.length > 0 && <><p className="mt-3 font-medium">Restrições</p><ul className="list-disc pl-5">{pavt.restricoes.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul></>}
            {pavt.recomendacoes?.length > 0 && <><p className="mt-3 font-medium">Recomendações</p><ul className="list-disc pl-5">{pavt.recomendacoes.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul></>}
          </div>
        )}
      </div>
    </div>
  );
}
