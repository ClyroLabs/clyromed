/**
 * Placeholder compartilhado das rotas clínicas ainda não construídas
 * (SCAFFOLD — Etapa 3). Cada rota vazia usa este componente com título,
 * descrição e rota próprios. A implementação real de cada tela vem nas
 * próximas etapas; nada aqui finge ser funcional.
 */
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function ScaffoldPlaceholder({
  title,
  description,
  route,
}: {
  title: string;
  description: string;
  route: string;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center px-4 py-16">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
            SCAFFOLD — Etapa 3: esta tela ainda não foi construída. A rota{" "}
            <code className="mx-1 rounded bg-muted px-1.5 py-0.5">{route}</code>{" "}
            existe apenas para a estrutura do app ficar completa. A
            implementação vem nas próximas etapas.
          </p>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            Voltar ao painel
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
