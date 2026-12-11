import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Headset, Send, History } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChatMessages, THREAD_STATUS_LABEL, type ChatMsg } from "@/components/chat/ChatMessages";
import { AREA_LABEL, REVIEW_REASON_LABEL, type ServiceArea } from "@/lib/review-rules";
import { cn } from "@/lib/utils";
import { closureReasonSchema } from "@/lib/chat-closure";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

const META = "Central da equipe técnica, jurídica, fiscal e de atendimento para assumir conversas e revisões humanas.";
export const Route = createFileRoute("/_authenticated/atendimento")({
  head: () => ({ meta: [{ title: "Central de atendimento — IntelScan Doc" }, { name: "description", content: META }, { property: "og:title", content: "Central de atendimento — IntelScan Doc" }, { property: "og:description", content: META }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Central,
});

const AREAS = Object.keys(AREA_LABEL) as ServiceArea[];

function dueLabel(due: string | null) {
  if (!due) return "—";
  const ms = new Date(due).getTime() - Date.now();
  const h = Math.round(Math.abs(ms) / 3_600_000);
  const txt = h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
  return ms < 0 ? `vencido há ${txt}` : `${txt} restantes`;
}

function Central() {
  const s = useSession();
  const qc = useQueryClient();
  const myAreas = s.has("admin", "analista", "gestor_empresa") ? AREAS : AREAS.filter((a) => s.roles.includes(a));
  const [area, setArea] = useState<ServiceArea | "todas">("todas");
  const [view, setView] = useState<"conversas" | "revisoes" | "historico">("conversas");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => { void supabase.rpc("escalate_overdue_auto"); }, []);

  const { data: threads = [] } = useQuery({
    queryKey: ["team-threads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("chat_threads").select("id,title,status,area,handoff_reason,due_at,assigned_to,updated_at,close_reason,closed_at,closed_by_name").neq("status", "bot").order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 5000,
  });
  const { data: reviews = [] } = useQuery({
    queryKey: ["team-reviews"],
    queryFn: async () => (await supabase.from("human_reviews").select("id,reason,detail,area,status,due_at,assigned_to,process_id,processes(code,title)").neq("status", "resolvida").order("due_at")).data ?? [],
    refetchInterval: 15000,
  });

  const inArea = <T extends { area: string | null }>(xs: T[]) => (area === "todas" ? xs : xs.filter((x) => x.area === area));
  const openThreads = inArea(threads).filter((t) => t.status !== "encerrado");
  const closedThreads = inArea(threads).filter((t) => t.status === "encerrado");
  const displayedThreads = view === "historico" ? closedThreads : openThreads;
  const count = (a: ServiceArea) => threads.filter((t) => t.area === a && t.status !== "encerrado").length + reviews.filter((r) => r.area === a).length;

  async function claimReview(id: string) {
    const { error } = await supabase.from("human_reviews").update({ status: "em_analise", assigned_to: s.userId }).eq("id", id);
    if (error) { toast.error("Não foi possível assumir."); return; }
    qc.invalidateQueries({ queryKey: ["team-reviews"] });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-3xl font-semibold"><Headset className="h-7 w-7 text-primary" />Central de atendimento</h1>
        <p className="mt-1 text-sm text-muted-foreground">Conversas transferidas pelo assistente e processos em revisão humana. Prazo máximo: 3 dias.</p>
      </div>
      {myAreas.length === 0 && <p className="rounded-md border p-4 text-sm">Seu perfil ainda não pertence a nenhuma área. Peça ao administrador para incluir você em Técnico, Jurídico, Fiscal ou Atendimento.</p>}
      <div className="flex flex-wrap gap-2">
        {(["todas", ...myAreas] as const).map((a) => (
          <Button variant="outline" key={a} onClick={() => { setArea(a); setSelected(null); }} className={cn("rounded-full border px-4 py-1.5 text-sm transition-shadow hover:shadow-[var(--glow-accent)]", area === a ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
            {a === "todas" ? "Todas as áreas" : AREA_LABEL[a]}{a !== "todas" && <span className="ml-2 rounded-full bg-accent px-1.5 text-xs text-accent-foreground">{count(a)}</span>}
          </Button>
        ))}
        <div className="ml-auto flex rounded-full border p-0.5 text-sm">
          {(["conversas", "revisoes", "historico"] as const).map((v) => (
            <Button variant="ghost" size="sm" key={v} onClick={() => { setView(v); setSelected(null); }} className={cn("rounded-full px-3 py-1", view === v && "bg-muted font-medium")}>{v === "conversas" ? `Conversas (${openThreads.length})` : v === "revisoes" ? `Revisões (${inArea(reviews).length})` : <><History className="h-4 w-4" />Histórico ({closedThreads.length})</>}</Button>
          ))}
        </div>
      </div>

      {view === "revisoes" ? (
        <div className="overflow-hidden rounded-lg border bg-card">
          {inArea(reviews).length === 0 && <p className="p-6 text-sm text-muted-foreground">Nenhum processo aguardando revisão humana.</p>}
          {inArea(reviews).map((r) => {
            const p = r.processes as { code: string; title: string } | null;
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b p-4 last:border-0">
                <div className="min-w-0 flex-1">
                  <Link to="/processos/$id" params={{ id: r.process_id }} className="font-medium hover:underline">{p?.code} — {p?.title}</Link>
                  <p className="text-sm text-muted-foreground">{REVIEW_REASON_LABEL[r.reason] ?? r.reason}{r.detail ? ` · ${r.detail}` : ""}</p>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{AREA_LABEL[r.area as ServiceArea]}</span>
                <span className={cn("font-mono text-xs", new Date(r.due_at) < new Date() ? "text-destructive" : "text-muted-foreground")}>{dueLabel(r.due_at)}</span>
                {r.status === "aberta" ? <Button size="sm" onClick={() => claimReview(r.id)}>Assumir</Button> : <span className="text-xs text-muted-foreground">Em análise</span>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="max-h-[70vh] overflow-y-auto rounded-lg border bg-card">
            {displayedThreads.length === 0 && <p className="p-6 text-sm text-muted-foreground">{view === "historico" ? "Nenhuma conversa encerrada nesta área." : "Nenhuma conversa na fila."}</p>}
            {displayedThreads.map((t) => (
              <Button variant="ghost" key={t.id} onClick={() => setSelected(t.id)} className={cn("block h-auto w-full whitespace-normal rounded-none border-b p-3 text-left last:border-0 hover:bg-muted", selected === t.id && "bg-muted")}>
                <p className="truncate text-sm font-medium">{t.title}</p>
                <p className="text-xs text-muted-foreground">{THREAD_STATUS_LABEL[t.status]} · {t.area ? AREA_LABEL[t.area as ServiceArea] : "—"}</p>
                <p className="text-xs text-muted-foreground">{REVIEW_REASON_LABEL[t.handoff_reason ?? ""] ?? ""}</p>
                {view === "historico" ? <><p className="mt-1 break-words text-xs text-muted-foreground">Motivo: {t.close_reason ?? "Não registrado no encerramento anterior."}</p><p className="mt-1 text-[11px] text-muted-foreground">{t.closed_at ? new Date(t.closed_at).toLocaleString("pt-BR") : "Data de encerramento não registrada"}{t.closed_by_name ? ` · ${t.closed_by_name}` : ""}</p></> : <p className={cn("font-mono text-[11px]", t.due_at && new Date(t.due_at) < new Date() ? "text-destructive" : "text-muted-foreground")}>{dueLabel(t.due_at)}</p>}
              </Button>
            ))}
          </div>
          {selected ? <TeamThread key={selected} threadId={selected} onClosed={() => setSelected(null)} /> : <div className="flex items-center justify-center rounded-lg border border-dashed p-10 text-sm text-muted-foreground">Selecione uma conversa para ver as mensagens.</div>}
        </div>
      )}
    </div>
  );
}

function TeamThread({ threadId, onClosed }: { threadId: string; onClosed: () => void }) {
  const s = useSession();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: thread } = useQuery({ queryKey: ["team-thread", threadId], queryFn: async () => (await supabase.from("chat_threads").select("*").eq("id", threadId).maybeSingle()).data, refetchInterval: 5000 });
  const { data: messages = [] } = useQuery({
    queryKey: ["team-messages", threadId],
    queryFn: async () => ((await supabase.from("chat_messages").select("id,author,content,created_at,confidence").eq("thread_id", threadId).order("created_at")).data ?? []) as ChatMsg[],
    refetchInterval: 3000,
  });
  const refresh = () => Promise.all([["team-thread", threadId], ["team-messages", threadId], ["team-threads"]].map((k) => qc.invalidateQueries({ queryKey: k })));

  async function update(patch: Record<string, unknown>, ok: string) {
    const { error } = await supabase.from("chat_threads").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", threadId);
    if (error) { toast.error("Não foi possível atualizar a conversa."); return false; }
    toast.success(ok);
    await refresh();
    return true;
  }

  async function close() {
    const parsed = closureReasonSchema.safeParse(reason);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Informe o motivo."); return; }
    setSaving(true);
    try {
      if (await update({ status: "encerrado", close_reason: parsed.data }, "Atendimento encerrado e registrado no histórico")) {
        setClosing(false); onClosed();
      }
    } finally { setSaving(false); }
  }

  async function reply() {
    const t = text.trim();
    if (!t) return;
    const { error } = await supabase.from("chat_messages").insert({ thread_id: threadId, author: "atendente", author_id: s.userId, content: t });
    if (error) { toast.error("Não foi possível enviar."); return; }
    setText("");
    if (thread?.status === "aguardando_humano") await update({ status: "em_atendimento", assigned_to: s.userId }, "Atendimento assumido");
    else await refresh();
  }

  if (!thread) return <div className="rounded-lg border p-6 text-sm text-muted-foreground">Carregando…</div>;
  return (
    <div className="flex max-h-[70vh] flex-col rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{thread.title}</p>
          <p className="text-xs text-muted-foreground">{THREAD_STATUS_LABEL[thread.status]}{thread.status !== "encerrado" && ` · prazo ${dueLabel(thread.due_at)}`}</p>
        </div>
        {thread.status === "aguardando_humano" && <Button size="sm" onClick={() => update({ status: "em_atendimento", assigned_to: s.userId }, "Atendimento assumido")}>Assumir</Button>}
        {thread.status !== "encerrado" && <><Select value={thread.area ?? ""} onValueChange={(v) => { void update({ area: v }, `Transferido para ${AREA_LABEL[v as ServiceArea]}`); }}>
          <SelectTrigger className="h-8 w-36"><SelectValue placeholder="Transferir" /></SelectTrigger>
          <SelectContent>{AREAS.map((a) => <SelectItem key={a} value={a}>{AREA_LABEL[a]}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={() => setClosing(true)}>Encerrar</Button></>}
      </div>
      {thread.status === "encerrado" && <div className="space-y-1 border-b bg-muted/40 p-3 text-sm"><p className="break-words"><strong>Motivo do encerramento:</strong> {thread.close_reason ?? "Não registrado no encerramento anterior."}</p><p className="text-xs text-muted-foreground">{thread.closed_at ? new Date(thread.closed_at).toLocaleString("pt-BR") : "Data não registrada"}{thread.closed_by_name ? ` · Responsável: ${thread.closed_by_name}` : ""}</p></div>}
      <div className="flex-1 overflow-y-auto p-4"><ChatMessages messages={messages} viewer="atendente" /></div>
      {thread.status !== "encerrado" && <form className="flex items-end gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); void reply(); }}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Responder ao cliente…" autoFocus
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void reply(); } }} />
        <Button type="submit" size="icon" disabled={!text.trim()} aria-label="Enviar"><Send className="h-4 w-4" /></Button>
      </form>}
      <Dialog open={closing} onOpenChange={(open) => { if (!saving) setClosing(open); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Encerrar atendimento</DialogTitle><DialogDescription>Motivo obrigatório, registrado no histórico e na conversa do cliente.</DialogDescription></DialogHeader>
          <label htmlFor="close-reason" className="text-sm font-medium">Motivo do encerramento</label>
          <Textarea id="close-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={2000} placeholder="Informe a resolução ou a justificativa do encerramento…" disabled={saving} />
          <DialogFooter><Button variant="outline" disabled={saving} onClick={() => setClosing(false)}>Cancelar</Button><Button disabled={saving || !reason.trim()} onClick={() => void close()}>{saving ? "Registrando…" : "Confirmar encerramento"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
