import { createFileRoute } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNewThread } from "./assistente";

export const Route = createFileRoute("/_authenticated/assistente/")({ component: Empty });

function Empty() {
  const newThread = useNewThread();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-accent"><Bot className="h-7 w-7" /></div>
      <h1 className="font-display text-2xl font-semibold">Assistente IntelScan</h1>
      <p className="max-w-md text-sm text-muted-foreground">Tire dúvidas sobre documentos, exigências e prazos. Respostas automáticas em até 30 minutos; se precisar, uma pessoa da equipe assume em até 3 dias.</p>
      <Button onClick={newThread}>Começar conversa</Button>
    </div>
  );
}
