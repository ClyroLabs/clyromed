import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Headset, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChatMessages, THREAD_STATUS_LABEL, type ChatMsg } from "@/components/chat/ChatMessages";
import { requestHuman, sendChatMessage } from "@/lib/chat.functions";

export const Route = createFileRoute("/_authenticated/assistente/$threadId")({ component: Thread });

function Thread() {
  const { threadId } = Route.useParams();
  return <ThreadView key={threadId} threadId={threadId} />;
}

function ThreadView({ threadId }: { threadId: string }) {
  const qc = useQueryClient();
  const send = useServerFn(sendChatMessage);
  const askHuman = useServerFn(requestHuman);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<ChatMsg | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: thread } = useQuery({ queryKey: ["chat-thread", threadId], queryFn: async () => (await supabase.from("chat_threads").select("*").eq("id", threadId).maybeSingle()).data, refetchInterval: 5000 });
  const { data: messages = [] } = useQuery({
    queryKey: ["chat-messages", threadId],
    queryFn: async () => ((await supabase.from("chat_messages").select("id,author,content,created_at,confidence").eq("thread_id", threadId).order("created_at")).data ?? []) as ChatMsg[],
    refetchInterval: 4000,
  });

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, pending]);

  const refresh = () => Promise.all(["chat-messages", "chat-thread", "chat-threads"].map((k) => qc.invalidateQueries({ queryKey: k === "chat-threads" ? [k] : [k, threadId] })));

  async function submit() {
    const t = text.trim();
    if (!t || pending) return;
    setText("");
    setPending({ id: "pending", author: "cliente", content: t, created_at: new Date().toISOString() });
    try {
      await send({ data: { threadId, text: t } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao enviar");
      setText(t);
    } finally {
      await refresh();
      setPending(null);
      inputRef.current?.focus();
    }
  }

  if (thread === null) return <div className="p-8 text-sm text-muted-foreground">Conversa não encontrada. <Link to="/assistente" className="underline">Voltar</Link></div>;
  const shown = pending && !messages.some((m) => m.content === pending.content && m.author === "cliente" && Date.parse(m.created_at) > Date.parse(pending.created_at) - 5000) ? [...messages, pending] : messages;
  const withHuman = thread && thread.status !== "bot" && thread.status !== "encerrado";

  return (
    <>
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Link to="/assistente" className="md:hidden" aria-label="Voltar"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{thread?.title ?? "…"}</p>
          <p className="text-xs text-muted-foreground">{thread ? THREAD_STATUS_LABEL[thread.status] : ""}{withHuman && thread?.due_at ? ` · resposta até ${new Date(thread.due_at).toLocaleString("pt-BR")}` : ""}</p>
        </div>
        {thread?.status === "bot" && (
          <Button variant="outline" size="sm" onClick={async () => { await askHuman({ data: { threadId } }); await refresh(); }}>
            <Headset className="h-4 w-4" />Falar com uma pessoa
          </Button>
        )}
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl">
          {shown.length === 0 && <p className="text-center text-sm text-muted-foreground">Pergunte, por exemplo: “Quais documentos preciso para o meu processo?”</p>}
          <ChatMessages messages={shown} viewer="cliente" typing={!!pending && thread?.status === "bot"} />
          <div ref={endRef} />
        </div>
      </div>
      <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border bg-card p-2">
          <Textarea ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }}
            placeholder={withHuman ? "Escreva para o atendente…" : "Escreva sua dúvida…"} className="max-h-40 min-h-10 resize-none border-0 shadow-none focus-visible:ring-0" />
          <Button type="submit" size="icon" disabled={!text.trim() || !!pending} aria-label="Enviar"><Send className="h-4 w-4" /></Button>
        </div>
      </form>
    </>
  );
}
