import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, ScanSearch, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inspectDocument, type InspectResult } from "@/lib/inspect.functions";

export const Route = createFileRoute("/_authenticated/analisar")({
  head: () => ({ meta: [
    { title: "Analisar documento — IntelScan Doc" },
    { name: "description", content: "Envie um documento e a IA aponta inconsistências e itens que precisam de validação." },
    { property: "og:title", content: "Analisar documento — IntelScan Doc" },
    { property: "og:description", content: "Inconsistências e itens para validação apontados por IA." },
  ] }),
  component: Analisar,
});

const SEV: Record<string, string> = { alta: "border-destructive/50 bg-destructive/10 text-destructive", media: "border-warning/50 bg-warning/10", baixa: "border-border bg-muted" };

function Analisar() {
  const inspect = useServerFn(inspectDocument);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [res, setRes] = useState<InspectResult | null>(null);
  const [meta, setMeta] = useState<{ abstained: boolean; sourceHash: string; pii: number; truncated: boolean; total: number } | null>(null);
  const [step, setStep] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { toast.error("Arquivo acima de 20 MB"); return; }
    setFile(f.name); setRes(null); setBusy(true);
    try {
      const { redactDocument, blobToBase64 } = await import("@/lib/redact-client");
      const digest = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
      const sourceHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const red = await redactDocument(f, setStep);
      setStep("Analisando com IA…");
      const pages = await Promise.all(red.pages.map(blobToBase64));
      const r = await inspect({ data: { fileName: f.name, sourceHash, piiCount: red.pii.length, pages } });
      if (r.ok) { setRes(r.result); setMeta({ abstained: r.abstained, sourceHash: r.sourceHash, pii: red.pii.length, truncated: red.truncated, total: red.totalPages }); } else toast.error(r.error);
    } catch { toast.error("Não foi possível analisar o documento."); }
    finally { setBusy(false); setStep(null); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Analisar documento</h1>
        <p className="text-sm text-muted-foreground">Envie um PDF ou imagem. A IA lê o conteúdo e aponta inconsistências e o que precisa ser conferido.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-card p-5">
        <Button asChild disabled={busy}>
          <label className="cursor-pointer">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {busy ? "Analisando…" : "Enviar documento"}
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} disabled={busy} />
          </label>
        </Button>
        <span className="text-xs text-muted-foreground">{step ?? file ?? "PDF, PNG, JPG · até 20 MB"}</span>
      </div>

      {res && (
        <div className="space-y-5">
          <div className="rounded-lg border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-medium"><ScanSearch className="h-4 w-4 text-primary" />{res.tipo_documento}</p>
              <span className="font-mono text-xs text-muted-foreground">confiança {Math.round(res.confianca * 100)}%</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{res.resumo}</p>
            {meta?.abstained && <p className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">Confiança abaixo do limite: trate este resultado apenas como indicação e faça a conferência humana.</p>}
            {meta && <p className="mt-3 text-xs text-muted-foreground">Privacidade: {meta.pii} dado(s) pessoal(is) tarjado(s) no seu aparelho antes do envio. A IA não recebeu o arquivo original.{meta.truncated && ` Apenas as 6 primeiras de ${meta.total} páginas foram analisadas.`}</p>}
            {meta && <p className="mt-3 break-all font-mono text-[11px] text-muted-foreground">Fonte (SHA-256): {meta.sourceHash}</p>}
          </div>
          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="h-4 w-4" /> Inconsistências ({res.inconsistencias.length})</h2>
            {res.inconsistencias.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma inconsistência encontrada.</p>}
            {res.inconsistencias.map((i, k) => (
              <div key={k} className={`rounded-md border p-3 text-sm ${SEV[i.gravidade]}`}>
                <p className="font-medium">{i.descricao} <span className="ml-1 text-xs uppercase opacity-70">· {i.gravidade}</span></p>
                {i.trecho && <p className="mt-1 text-xs italic opacity-80">“{i.trecho}”</p>}
              </div>
            ))}
          </section>
          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><CheckCircle2 className="h-4 w-4" /> Itens para validação ({res.itens_para_validacao.length})</h2>
            {res.itens_para_validacao.map((v, k) => (
              <div key={k} className="rounded-md border bg-card p-3 text-sm">
                <p className="font-medium">{v.item}</p>
                <p className="mt-1 text-muted-foreground">{v.motivo}</p>
                <p className="mt-1"><span className="font-medium">Como validar: </span>{v.como_validar}</p>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
