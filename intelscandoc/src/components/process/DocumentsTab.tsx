import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { analyzeDocument } from "@/lib/intel.functions";
import { DOC_LABEL, missingDocs } from "@/lib/compliance";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckDot } from "@/components/StatusBadge";
import { Camera, FileSignature, FileText, Loader2, RotateCcw, Sparkles, Stamp, Upload } from "lucide-react";
import { enhanceForReading } from "@/lib/image-preprocess";

export function DocumentsTab({ process }: { process: any }) {
  const s = useSession();
  const qc = useQueryClient();
  const analyze = useServerFn(analyzeDocument);
  const [docTypeSel, setDocType] = useState("matricula");
  const [busy, setBusy] = useState<string | null>(null);
  const { data: docs = [] } = useQuery({
    queryKey: ["docs", process.id],
    queryFn: async () => (await supabase.from("documents").select("*").eq("process_id", process.id).order("created_at")).data ?? [],
  });
  const missing = missingDocs(process.type, docs.map((d) => d.doc_type));
  const canUpload = !["emitido", "indeferido"].includes(process.status);

  /** Blacks out personal data on-device and stores the redacted pages next to the original. */
  async function protect(doc: { id: string; storage_path: string; file_name: string; mime_type: string | null }, source?: File) {
    let file = source;
    if (!file) {
      const { data: blob } = await supabase.storage.from("documents").download(doc.storage_path);
      if (!blob) throw new Error("download");
      file = new File([blob], doc.file_name, { type: doc.mime_type ?? blob.type });
    }
    const { redactDocument } = await import("@/lib/redact-client");
    const red = await redactDocument(file, (m) => toast.loading(m, { id: "redact" }));
    const base = `${s.userId}/${process.id}/redacted/${doc.id}`;
    const paths: string[] = [];
    for (let i = 0; i < red.pages.length; i++) {
      const path = `${base}/p${i + 1}-${Date.now()}.png`;
      const { error } = await supabase.storage.from("documents").upload(path, red.pages[i]!, { contentType: "image/png" });
      if (error) throw error;
      paths.push(path);
    }
    await supabase.from("documents").update({ redacted_paths: paths, pii_found: red.pii as any, redaction: "aplicada" }).eq("id", doc.id);
    toast.success(`${red.pii.length} dado(s) pessoal(is) tarjado(s) antes da IA${red.truncated ? ` · ${red.pages.length} de ${red.totalPages} páginas` : ""}`, { id: "redact" });
  }

  async function runAnalysis(id: string, source?: File) {
    setBusy(id);
    const doc = docs.find((d) => d.id === id) ?? (await supabase.from("documents").select("*").eq("id", id).single()).data;
    if (doc && (doc.redaction !== "aplicada" || !(doc.redacted_paths ?? []).length)) {
      try { await protect(doc, source); }
      catch (err) {
        console.error("redaction failed", err);
        toast.error("Não foi possível tarjar os dados pessoais neste aparelho.", { id: "redact" });
        await supabase.from("documents").update({ redaction: "falhou" }).eq("id", id);
      }
    }
    const r = await analyze({ data: { documentId: id } });
    setBusy(null);
    if (r.ok) toast.success(r.status === "validado" ? "Documento validado pela IA" : `IA encontrou ${r.issues} pendência(s)`);
    else toast.error(r.error);
    qc.invalidateQueries({ queryKey: ["docs", process.id] });
    qc.invalidateQueries({ queryKey: ["process", process.id] });
    qc.invalidateQueries({ queryKey: ["events", process.id] });
  }

  async function logEvent(event_type: string, payload: Record<string, unknown>) {
    await supabase.from("process_events").insert({ process_id: process.id, event_type, payload: payload as any });
    qc.invalidateQueries({ queryKey: ["events", process.id] });
  }

  async function requestSignature(d: any, provider: "gov.br" | "DocuSign") {
    // Integração simulada no MVP: registra a solicitação de assinatura digital na trilha.
    await logEvent("assinatura_solicitada", { documento: d.file_name, provedor: provider });
    toast.success(`Solicitação de assinatura via ${provider} enviada (simulada).`);
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>, typeOverride?: string, label?: string) {
    const raw = e.target.files?.[0];
    e.target.value = "";
    if (!raw) return;
    const docType = typeOverride ?? docTypeSel;
    let file = raw;
    let originalPath: string | null = null;
    if (raw.type.startsWith("image/")) {
      originalPath = `${s.userId}/${process.id}/${Date.now()}-original-${raw.name.replace(/[^\w.-]/g, "_")}`;
      await supabase.storage.from("documents").upload(originalPath, raw, { contentType: raw.type });
      try { file = await enhanceForReading(raw); } catch { file = raw; }
    }
    if (file.size > 20 * 1024 * 1024) { toast.error("Arquivo acima de 20 MB"); return; }
    setBusy("upload");
    const path = `${s.userId}/${process.id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
    const { error: upErr } = await supabase.storage.from("documents").upload(path, file, { contentType: file.type });
    if (upErr) { setBusy(null); { toast.error(upErr.message); return; } }
    const { data, error } = await supabase.from("documents").insert({ process_id: process.id, doc_type: docType, file_name: file.name, storage_path: path, mime_type: file.type }).select("id").single();
    if (error) { setBusy(null); { toast.error(error.message); return; } }
    await supabase.from("process_events").insert({ process_id: process.id, event_type: "documento_enviado", payload: { documento: file.name, tipo: docType, original: originalPath, tratamento: originalPath ? "binarizacao_adaptativa" : null, rotulo: label ?? null } });
    qc.invalidateQueries({ queryKey: ["docs", process.id] });
    toast.info("Enviado. Analisando com IA…");
    await runAnalysis(data.id, file);
  }

  async function open(path: string) {
    const { data } = await supabase.storage.from("documents").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  }

  return (
    <div className="space-y-5">
      {missing.length > 0 && (
        <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
          Documentos obrigatórios pendentes: <strong>{missing.map((m) => DOC_LABEL[m]).join(", ")}</strong>
        </div>
      )}
      {canUpload && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed bg-card p-4">
          <Select value={docTypeSel} onValueChange={setDocType}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(DOC_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          <Button asChild disabled={busy !== null}>
            <label className="cursor-pointer">
              {busy === "upload" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Enviar PDF ou imagem
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e)} />
            </label>
          </Button>
          <Button asChild variant="outline" disabled={busy !== null}>
            <label className="cursor-pointer">
              <Camera className="h-4 w-4" /> Fotografar documento
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e)} />
            </label>
          </Button>
          <span className="text-xs text-muted-foreground">PDF, PNG, JPG · até 20 MB · fotos são tratadas (preto e branco, contraste) antes da leitura</span>
        </div>
      )}
      <div className="space-y-3">
        {docs.map((d) => {
          const ex = d.extraction as any;
          const issues = (d.issues as any[]) ?? [];
          return (
            <div key={d.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button onClick={() => open(d.storage_path)} className="flex items-center gap-2 text-left">
                  <FileText className="h-4 w-4 text-primary" />
                  <span><span className="text-sm font-medium">{d.file_name}</span><span className="ml-2 text-xs text-muted-foreground">{DOC_LABEL[d.doc_type]}</span></span>
                </button>
                <div className="flex items-center gap-3 text-xs">
                  {d.confidence != null && <span className="font-mono text-muted-foreground">confiança {(Number(d.confidence) * 100).toFixed(0)}%</span>}
                  <span className="flex items-center gap-1.5"><CheckDot status={d.status === "validado" ? "ok" : d.status === "pendente" ? "alerta" : "erro"} />{{ validado: "Validado", pendencia: "Com pendências", pendente: "Aguardando", erro_ia: "Falha na leitura", rejeitado_qualidade: "Rejeitado: qualidade insuficiente", revisao_humana: "Revisão humana obrigatória" }[d.status] ?? d.status}</span>
                  <Button size="sm" variant="ghost" onClick={() => runAnalysis(d.id)} disabled={busy !== null}>
                    {busy === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Reanalisar
                  </Button>
                </div>
              </div>
              {ex && (
                <div className="mt-3 grid gap-4 border-t pt-3 md:grid-cols-2">
                  <div>
                    {d.status === "rejeitado_qualidade" && (
                      <div className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                        <p className="font-medium text-destructive">{ex.motivo_rejeicao ?? "Imagem com qualidade insuficiente"}</p>
                        {ex.solucao_sugerida && <p className="mt-1 text-muted-foreground">{ex.solucao_sugerida}</p>}
                        {canUpload && (
                          <Button asChild size="sm" className="mt-2">
                            <label className="cursor-pointer"><RotateCcw className="h-3.5 w-3.5" /> Reenviar
                              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => upload(e, d.doc_type, "reenvio")} />
                            </label>
                          </Button>
                        )}
                      </div>
                    )}
                    {ex.analise_de_conformidade && (
                      <div className="mb-2 flex flex-wrap gap-2 text-xs">
                        <span className="flex items-center gap-1 rounded-full border px-2 py-0.5"><Stamp className="h-3 w-3" /> Carimbo: {ex.analise_de_conformidade.carimbos_detectados ? "detectado" : "não detectado"}</span>
                        <span className="flex items-center gap-1 rounded-full border px-2 py-0.5"><FileSignature className="h-3 w-3" /> Assinatura: {ex.analise_de_conformidade.assinatura_presente ? "presente" : "ausente"}</span>
                      </div>
                    )}
                    {ex.analise_de_conformidade && !ex.analise_de_conformidade.assinatura_presente && canUpload && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        <Button asChild size="sm" variant="outline"><label className="cursor-pointer"><Upload className="h-3.5 w-3.5" /> Anexar versão assinada
                          <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => upload(e, d.doc_type, "versao_assinada")} /></label></Button>
                        <Button size="sm" variant="ghost" onClick={() => requestSignature(d, "gov.br")}>Assinar via gov.br</Button>
                        <Button size="sm" variant="ghost" onClick={() => requestSignature(d, "DocuSign")}>Assinar via DocuSign</Button>
                      </div>
                    )}
                    <p className="text-sm text-muted-foreground">{ex.summary}</p>
                    {issues.length > 0 && (
                      <ul className="mt-2 space-y-1 text-sm">
                        {issues.map((i, k) => <li key={k} className="flex items-start gap-2"><span className="mt-1.5"><CheckDot status={i.severity} /></span>{i.message}</li>)}
                      </ul>
                    )}
                    {(ex.analise_de_conformidade?.divergencias_identificadas?.length ?? 0) > 0 && (
                      <div className="mt-3"><p className="eyebrow text-muted-foreground">Divergências</p>
                        <ul className="mt-1 list-disc pl-5 text-sm">{ex.analise_de_conformidade.divergencias_identificadas.map((x: string, k: number) => <li key={k}>{x}</li>)}</ul></div>
                    )}
                    {ex.analise_de_conformidade?.parecer_preliminar_automatico && (
                      <p className="mt-3 text-sm"><span className="font-medium">Parecer preliminar: </span>{ex.analise_de_conformidade.parecer_preliminar_automatico}</p>
                    )}
                    {(ex.acoes_recomendadas?.length ?? 0) > 0 && (
                      <div className="mt-3"><p className="eyebrow text-muted-foreground">Ações recomendadas</p>
                        <ul className="mt-1 list-disc pl-5 text-sm">{ex.acoes_recomendadas.map((x: string, k: number) => <li key={k}>{x}</li>)}</ul></div>
                    )}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {(ex.fields ?? []).slice(0, 12).map((f: any, k: number) => (
                      <div key={k} className="contents"><dt className="text-muted-foreground">{f.name}</dt><dd className={f.confidence < 0.6 ? "text-warning-foreground" : ""}>{f.value}</dd></div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          );
        })}
        {docs.length === 0 && <p className="text-sm text-muted-foreground">Nenhum documento enviado.</p>}
      </div>
    </div>
  );
}
