import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Fingerprint, KeyRound, LogOut, ScanFace, ScanLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { clearLoginCheck, makeTestCode, markLoginChecked } from "@/lib/login-check";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/verificacao")({
  head: () => ({
    meta: [
      { title: "Confirme seu acesso — IntelScan Doc" },
      { name: "description", content: "Confirme seu acesso com código, digital ou rosto." },
      { property: "og:title", content: "Confirme seu acesso — IntelScan Doc" },
      { property: "og:description", content: "Código de confirmação, digital ou biometria facial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VerificacaoPage,
});

type Method = "code" | "finger" | "face";

function VerificacaoPage() {
  const s = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [method, setMethod] = useState<Method>("code");
  const [testCode, setTestCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [scanning, setScanning] = useState(false);

  function done() {
    markLoginChecked(s.userId);
    toast.success("Acesso confirmado");
    navigate({ to: "/painel", replace: true });
  }

  function scan() {
    setScanning(true);
    setTimeout(() => { setScanning(false); done(); }, 1500);
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    clearLoginCheck();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const tabs = [
    { k: "code" as const, label: "Código", icon: KeyRound },
    { k: "finger" as const, label: "Digital", icon: Fingerprint },
    { k: "face" as const, label: "Rosto", icon: ScanFace },
  ];

  return (
    <div className="flex min-h-screen flex-col items-center bg-muted/40 px-4 py-10">
      <div className="mb-8 flex w-full max-w-md items-center justify-between">
        <span className="flex items-center gap-2 font-display text-lg font-semibold"><ScanLine className="h-5 w-5 text-accent" /> IntelScan Doc</span>
        <button onClick={signOut} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><LogOut className="h-4 w-4" /> Sair</button>
      </div>
      <div className="w-full max-w-md space-y-5 rounded-xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <h1 className="text-xl font-semibold">Confirme seu acesso</h1>
          <p className="mt-1 text-sm text-muted-foreground">Escolha uma forma de confirmação.</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {tabs.map((t) => (
            <button key={t.k} onClick={() => setMethod(t.k)} className={cn("flex flex-col items-center gap-1 rounded-md border px-2 py-3 text-sm", method === t.k ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground")}>
              <t.icon className="h-5 w-5" /> {t.label}
            </button>
          ))}
        </div>
        {method === "code" && (
          <div className="space-y-3">
            {!testCode ? (
              <Button className="w-full" onClick={() => setTestCode(makeTestCode())}>Enviar código</Button>
            ) : (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (typed.trim() === testCode) done(); else toast.error("Código incorreto"); }}>
                <p className="rounded-md border border-dashed bg-muted/50 p-3 text-center text-sm">Código de teste: <span className="font-mono text-base font-semibold tracking-widest">{testCode}</span></p>
                <Input inputMode="numeric" maxLength={6} placeholder="Digite o código" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
                <Button className="w-full" type="submit">Confirmar</Button>
              </form>
            )}
          </div>
        )}
        {method !== "code" && (
          <div className="space-y-4 text-center">
            {method === "finger" ? <Fingerprint className={cn("mx-auto h-16 w-16 text-primary", scanning && "animate-pulse")} /> : <ScanFace className={cn("mx-auto h-16 w-16 text-primary", scanning && "animate-pulse")} />}
            <Button className="w-full" disabled={scanning} onClick={scan}>{scanning ? "Lendo…" : method === "finger" ? "Usar digital" : "Usar reconhecimento facial"}</Button>
          </div>
        )}
        <p className="text-center text-xs italic text-muted-foreground">Modo de teste: a confirmação é simulada nesta fase.</p>
      </div>
    </div>
  );
}
