import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type Layer = { id: string; name: string; kind: string; color: string; geojson: any };

export default function LotMap({
  layers,
  lot,
  draft,
  onClick,
  height = 420,
}: {
  layers: Layer[];
  lot: any | null;
  draft: [number, number][];
  onClick?: ((lat: number, lng: number) => void) | undefined;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const group = useRef<L.LayerGroup | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current || map.current) return;
    const m = L.map(ref.current).setView([-27.6, -48.54], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(m);
    group.current = L.layerGroup().addTo(m);
    m.on("click", (e) => clickRef.current?.(e.latlng.lat, e.latlng.lng));
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const g = group.current;
    if (!g || !map.current) return;
    g.clearLayers();
    const overlays: Record<string, L.Layer> = {};
    for (const l of layers) {
      const gl = L.geoJSON(l.geojson, {
        style: { color: l.color, weight: 1.5, fillOpacity: 0.18 },
        onEachFeature: (f, layer) => layer.bindTooltip(`${l.name}${f.properties?.name ? ` — ${f.properties.name}` : ""}`),
      });
      gl.addTo(g);
      overlays[l.name] = gl;
    }
    if (lot) {
      const ll = L.geoJSON(lot, { style: { color: "#111827", weight: 3, fillOpacity: 0.35, fillColor: "#f59e0b" } }).addTo(g);
      map.current.fitBounds(ll.getBounds(), { maxZoom: 17, padding: [40, 40] });
    }
    if (draft.length) {
      L.polyline(draft, { color: "#f59e0b", dashArray: "4 4", weight: 2 }).addTo(g);
      draft.forEach((p) => L.circleMarker(p, { radius: 4, color: "#f59e0b" }).addTo(g));
    }
  }, [layers, lot, draft]);

  return <div ref={ref} style={{ height }} className="w-full rounded-md border" />;
}
