import ReactMarkdown from "react-markdown";
import { Bot, Headset, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type ChatMsg = { id: string; author: string; content: string; created_at: string; confidence?: number | null };

/** Transcript shared by the client assistant and the team console. `viewer` decides which side is "mine". */
export function ChatMessages({ messages, viewer, typing }: { messages: ChatMsg[]; viewer: "cliente" | "atendente"; typing?: boolean }) {
  return (
    <div className="space-y-4">
      {messages.map((m) => {
        if (m.author === "sistema")
          return (
            <div key={m.id} className="mx-auto flex max-w-xl items-start gap-2 rounded-md border border-accent/50 bg-accent/10 px-3 py-2 text-xs text-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-foreground" />
              <span>{m.content}</span>
            </div>
          );
        const mine = m.author === viewer;
        if (mine)
          return (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-sm text-primary-foreground">{m.content}</div>
            </div>
          );
        const Icon = m.author === "ia" ? Bot : m.author === "atendente" ? Headset : null;
        return (
          <div key={m.id} className="flex items-start gap-3">
            <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", m.author === "cliente" ? "bg-muted text-xs font-semibold" : "bg-primary text-accent")}>
              {Icon ? <Icon className="h-4 w-4" /> : "C"}
            </div>
            <div className="min-w-0 max-w-[85%] text-sm">
              <p className="mb-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                {m.author === "ia" ? "Assistente IA" : m.author === "atendente" ? "Atendente" : "Cliente"}
                {m.author === "ia" && m.confidence != null && ` · confiança ${Math.round(Number(m.confidence) * 100)}%`}
              </p>
              <div className="leading-relaxed [&_a]:underline [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
            </div>
          </div>
        );
      })}
      {typing && (
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-accent"><Bot className="h-4 w-4" /></div>
          <div className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${i * 150}ms` }} />)}</div>
        </div>
      )}
    </div>
  );
}

export const THREAD_STATUS_LABEL: Record<string, string> = {
  bot: "Assistente",
  aguardando_humano: "Aguardando atendente",
  em_atendimento: "Em atendimento",
  encerrado: "Encerrada",
};
