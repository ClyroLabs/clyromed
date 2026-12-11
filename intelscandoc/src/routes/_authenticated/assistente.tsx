import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCirclePlus, MessagesSquare } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { THREAD_STATUS_LABEL } from "@/components/chat/ChatMessages";
import { cn } from "@/lib/utils";

const META = "Converse com o assistente IntelScan sobre documentos, exigências e o andamento dos seus processos.";
export const Route = createFileRoute("/_authenticated/assistente")({
  head: () => ({ meta: [{ title: "Assistente — IntelScan Doc" }, { name: "description", content: META }, { property: "og:title", content: "Assistente — IntelScan Doc" }, { property: "og:description", content: META }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: AssistenteLayout,
});

export const threadsQuery = { queryKey: ["chat-threads"], queryFn: async () => (await supabase.from("chat_threads").select("id,title,status,updated_at").order("updated_at", { ascending: false })).data ?? [] };

export function useNewThread() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async () => {
    const { data, error } = await supabase.from("chat_threads").insert({}).select("id").single();
    if (error || !data) { toast.error("Não foi possível abrir uma nova conversa."); return; }
    await qc.invalidateQueries({ queryKey: ["chat-threads"] });
    navigate({ to: "/assistente/$threadId", params: { threadId: data.id } });
  };
}

function AssistenteLayout() {
  const { data: threads = [] } = useQuery({ ...threadsQuery, refetchInterval: 8000 });
  const params = useParams({ strict: false }) as { threadId?: string };
  const newThread = useNewThread();
  return (
    <div className="-m-4 flex h-[calc(100vh-4rem)] sm:-m-6 md:h-screen lg:-m-8">
      <aside className={cn("w-full shrink-0 flex-col border-r bg-card md:flex md:w-72", params.threadId ? "hidden" : "flex")}>
        <div className="flex items-center justify-between border-b p-4">
          <p className="flex items-center gap-2 font-display font-semibold"><MessagesSquare className="h-4 w-4 text-primary" />Conversas</p>
          <Button size="sm" onClick={newThread}><MessageCirclePlus className="h-4 w-4" />Nova</Button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          {threads.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nenhuma conversa ainda.</p>}
          {threads.map((t) => (
            <Link key={t.id} to="/assistente/$threadId" params={{ threadId: t.id }} className={cn("block rounded-md px-3 py-2 text-sm hover:bg-muted", params.threadId === t.id && "bg-muted font-medium")}>
              <span className="block truncate">{t.title}</span>
              <span className={cn("text-[11px]", t.status === "bot" ? "text-muted-foreground" : "text-accent-foreground")}>{THREAD_STATUS_LABEL[t.status]}</span>
            </Link>
          ))}
        </nav>
      </aside>
      <section className={cn("min-w-0 flex-1 flex-col", params.threadId ? "flex" : "hidden md:flex")}>
        <Outlet />
      </section>
    </div>
  );
}
