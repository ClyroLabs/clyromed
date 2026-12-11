import { Link } from "@tanstack/react-router";
import { ScanLine, ShieldCheck } from "lucide-react";
import { useT, type TKey } from "@/lib/i18n";

type Item = { k: TKey; to?: string; params?: Record<string, string>; hash?: string };
const COLS: { title: TKey; items: Item[] }[] = [
  { title: "ft.platform", items: [{ k: "ft.access", to: "/painel" }, { k: "ft.signup", to: "/auth" }, { k: "ft.validate", to: "/validar/$code", params: { code: "consultar" } }] },
  { title: "ft.solutions", items: [{ k: "f1.t", to: "/", hash: "solucoes" }, { k: "f2.t", to: "/", hash: "solucoes" }, { k: "f3.t", to: "/", hash: "solucoes" }, { k: "f4.t", to: "/", hash: "solucoes" }] },
  { title: "ft.security", items: [{ k: "ft.sec1", to: "/seguranca" }, { k: "ft.sec2", to: "/seguranca" }, { k: "ft.sec3", to: "/seguranca" }, { k: "ft.sec4", to: "/seguranca" }] },
  { title: "ft.for", items: [{ k: "ft.for1", to: "/auth" }, { k: "ft.for2", to: "/auth" }, { k: "ft.for3", to: "/auth" }, { k: "ft.for4", to: "/auth" }] },
];

export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className="bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="text-center sm:col-span-2 sm:text-left lg:col-span-1">
          <Link to="/" className="inline-flex items-center gap-2.5 font-display text-xl font-semibold">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <ScanLine className="h-5 w-5" />
            </span>
            IntelScan Doc
          </Link>
          <p className="mx-auto mt-4 max-w-xs text-sm sm:mx-0 text-ink-foreground/70">{t("auth.slogan")}</p>
        </div>
        {COLS.map((c) => (
          <div key={c.title} className="min-w-0 text-center sm:text-left">
            <p className="eyebrow text-accent">{t(c.title)}</p>
            <ul className="mt-4 space-y-2.5 text-sm text-ink-foreground/75">
              {c.items.map((i) => (
                <li key={i.k}>
                  {i.to ? (
                    <Link to={i.to as any} params={i.params as any} {...(i.hash ? { hash: i.hash } : {})} className="transition-colors duration-300 hover:text-accent">{t(i.k)}</Link>
                  ) : (
                    t(i.k)
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-foreground/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-6 py-5 text-center text-xs text-ink-foreground/60 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} IntelScan Doc · {t("ft.rights")}</span>
          <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-accent" /> {t("landing.footer")}</span>
        </div>
      </div>
    </footer>
  );
}
