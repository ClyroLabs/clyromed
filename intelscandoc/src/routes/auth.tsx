import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScanLine } from "lucide-react";
import { PrefsControls } from "@/components/PrefsControls";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — IntelScan Doc" },
      { name: "description", content: "Acesse sua conta IntelScan Doc para ler, gerir e automatizar processos e documentos com IA." },
      { property: "og:title", content: "Entrar — IntelScan Doc" },
      { property: "og:description", content: "Acesse sua conta IntelScan Doc." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { t } = useT();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/painel" });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/painel" });
        else toast.success(t("auth.created"));
      }
    } catch (err: any) {
      toast.error(err.message === "Invalid login credentials" ? t("auth.badCreds") : err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="blueprint-grid hidden flex-col justify-between bg-ink p-12 text-ink-foreground lg:flex">
        <Link to="/" className="flex items-center gap-2 font-display text-lg font-semibold">
          <ScanLine className="h-6 w-6 text-accent" /> IntelScan Doc
        </Link>
        <div>
          <p className="eyebrow text-accent">{t("auth.eyebrow")}</p>
          <h1 className="mt-4 max-w-md text-4xl font-semibold leading-tight">{t("auth.headline")}</h1>
        </div>
        <p className="text-sm opacity-60">{t("auth.slogan")}</p>
      </div>
      <div className="relative flex min-h-screen flex-col items-center justify-center p-6 pt-20 lg:min-h-0 lg:pt-6">
        <Link to="/" className="absolute left-5 top-5 flex items-center gap-2 font-display font-semibold lg:hidden"><ScanLine className="h-5 w-5 text-primary" /> IntelScan Doc</Link>
        <PrefsControls className="absolute right-4 top-4" />
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div>
            <h2 className="text-2xl font-semibold">{mode === "in" ? t("auth.in") : t("auth.up")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "in" ? t("auth.inHint") : t("auth.upHint")}
            </p>
          </div>
          {mode === "up" && (
            <div className="space-y-2">
              <Label htmlFor="name">{t("auth.name")}</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">{t("auth.email")}</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t("auth.password")}</Label>
            <Input id="password" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div className="rounded-md border bg-muted/50 p-3 text-xs text-muted-foreground">
            <p className="text-center font-medium text-foreground">{t("auth.stepsTitle")}</p>
            <p className="mt-1 text-center">{t("auth.steps")}</p>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t("auth.wait") : mode === "in" ? t("auth.in") : t("auth.up")}
          </Button>
          <button type="button" className="w-full text-sm text-primary hover:underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
            {mode === "in" ? t("auth.toUp") : t("auth.toIn")}
          </button>
        </form>
      </div>
    </div>
  );
}
