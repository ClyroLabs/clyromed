import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PrefsControls } from "@/components/PrefsControls";
import { SiteFooter } from "@/components/SiteFooter";
import { useT, type TKey } from "@/lib/i18n";
import { FileSearch, Map, QrCode, ShieldCheck, Workflow, Landmark, ScanLine } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "IntelScan Doc — Leitura, gestão e automação inteligente de documentos" },
      { name: "description", content: "IA que lê, classifica e valida documentos, automatiza fluxos de processos e emite documentos autenticáveis por QR Code." },
      { property: "og:title", content: "IntelScan Doc — Leitura, gestão e automação inteligente de documentos" },
      { property: "og:description", content: "Documentos lidos por IA, processos automatizados e trilha de auditoria imutável." },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: FileSearch, k: "f1" },
  { icon: ShieldCheck, k: "f2" },
  { icon: Map, k: "f3" },
  { icon: Workflow, k: "f4" },
  { icon: QrCode, k: "f5" },
  { icon: Landmark, k: "f6" },
] as const;

function Landing() {
  const { t } = useT();
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <span className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold"><ScanLine className="h-5 w-5 shrink-0 text-primary" /> <span className="truncate">IntelScan Doc</span></span>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <PrefsControls />
          <Button asChild size="sm" className="sm:h-9 sm:px-4"><Link to="/painel">{t("nav.access")}</Link></Button>
        </div>
      </header>

      <section className="blueprint-grid bg-ink text-ink-foreground">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="eyebrow text-accent">{t("landing.eyebrow")}</p>
            <h1 className="mt-4 text-[2.1rem] font-semibold leading-[1.05] sm:text-5xl md:text-6xl">{t("landing.title")}</h1>
            <p className="mt-6 max-w-xl text-base sm:text-lg text-ink-foreground/75">{t("landing.lead")}</p>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
              <Button size="lg" asChild><Link to="/auth">{t("landing.start")}</Link></Button>
              <Button size="lg" variant="outline" className="border-ink-foreground/40 text-ink-foreground hover:border-ink-foreground" asChild><Link to="/validar/$code" params={{ code: "consultar" }}>{t("landing.validate")}</Link></Button>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-5 font-mono text-xs text-card-foreground shadow-2xl transition-all duration-300 hover:-translate-y-1 hover:border-accent/60 hover:shadow-[var(--glow-accent)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
            <p className="eyebrow text-muted-foreground">Processo IS-2026-1042 · Triagem</p>
            {[
              ["Taxa de ocupação", "0,48 ≤ 0,50", "ok"],
              ["Coeficiente de aproveitamento", "1,12 > 1,00", "erro"],
              ["Recuo frontal", "4,20 m ≥ 4,00 m", "ok"],
              ["Certidão negativa", "vencida em 02/09", "erro"],
              ["Sobreposição APP", "12,4% do lote", "alerta"],
            ].map(([a, b, s]) => (
              <div key={a} className="mt-3 flex items-center justify-between border-b pb-2">
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${s === "ok" ? "bg-success" : s === "erro" ? "bg-destructive" : "bg-warning"}`} />
                  {a}
                </span>
                <span className="text-muted-foreground">{b}</span>
              </div>
            ))}
            <p className="mt-4 text-primary">→ PAVT: passível de REURB-S com restrições</p>
          </div>
        </div>
      </section>

      <section id="solucoes" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.k} className="group flex flex-col items-center rounded-xl border bg-card p-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-accent/60 hover:shadow-[var(--glow-accent)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:items-start sm:text-left">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent/20 text-primary transition-colors duration-300 group-hover:bg-accent group-hover:text-accent-foreground"><f.icon className="h-5 w-5" /></span>
              <h3 className="mt-4 font-semibold">{t(`${f.k}.t` as TKey)}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{t(`${f.k}.d` as TKey)}</p>
            </div>
          ))}
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
