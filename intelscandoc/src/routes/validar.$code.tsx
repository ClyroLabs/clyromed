import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PrefsControls } from "@/components/PrefsControls";
import { useT } from "@/lib/i18n";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, BadgeCheck, ScanLine, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const validate = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => z.object({ code: z.string().max(40) }).parse(i))
  .handler(async ({ data }) => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const sb = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: rows } = await sb.rpc("validate_permit", { _code: data.code });
    const r = (rows as any[])?.[0];
    return r ? { found: true as const, ...r } : { found: false as const };
  });

export const Route = createFileRoute("/validar/$code")({
  loader: ({ params }) => (params.code === "consultar" ? { found: false as const, empty: true } : validate({ data: { code: params.code } })),
  head: ({ params }) => ({
    meta: [
      { title: `Validação ${params.code} — IntelScan Doc` },
      { name: "description", content: "Verifique a autenticidade de documentos e certidões emitidos pela plataforma IntelScan Doc." },
      { property: "og:title", content: "Validação de documento — IntelScan Doc" },
      { property: "og:description", content: "Confira a autenticidade de documentos e certidões por código ou QR Code." },
    ],
  }),
  component: Page,
  errorComponent: ({ error }) => <div className="p-10">{(error as Error).message}</div>,
});

function Page() {
  const { t, locale } = useT();
  const r = Route.useLoaderData() as any;
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  return (
    <div className="relative flex min-h-screen items-center justify-center p-6">
      <Button asChild variant="outline" size="sm" className="group absolute left-4 top-4 rounded-full">
        <Link to="/"><ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-0.5" /> {t("val.back")}</Link>
      </Button>
      <PrefsControls className="absolute right-4 top-4" />
      <div className="w-full max-w-lg rounded-lg border bg-card p-8 shadow-sm">
        <p className="flex items-center gap-2 font-display font-semibold"><ScanLine className="h-5 w-5 text-primary" /> {t("val.title")}</p>
        {r.empty ? null : r.found ? (
          <div className="mt-6">
            <div className="flex items-center gap-3 text-success"><BadgeCheck className="h-8 w-8" /><h1 className="text-2xl font-semibold">{t("val.ok")}</h1></div>
            <dl className="mt-6 space-y-3 text-sm">
              {[
                [t("val.doc"), r.kind], [t("val.code"), r.code], [t("val.process"), r.process_code], [t("val.object"), r.title], [t("val.address"), r.address],
                [t("val.issuer"), r.tenant_name], [t("val.issued"), new Date(r.issued_at).toLocaleString(locale)],
                [t("val.annot"), r.averbado_at ? new Date(r.averbado_at).toLocaleDateString(locale) : t("val.notAnnot")],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b pb-2"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v ?? "—"}</dd></div>
              ))}
            </dl>
            <p className="mt-4 break-all font-mono text-[10px] text-muted-foreground">SHA-256: {r.hash}</p>
          </div>
        ) : (
          <div className="mt-6 flex items-center gap-3 text-destructive"><XCircle className="h-8 w-8" /><h1 className="text-xl font-semibold">{t("val.notFound")}</h1></div>
        )}
        <form className="mt-8 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate({ to: "/validar/$code", params: { code: code.trim().toUpperCase() } }); }}>
          <Input placeholder={t("val.placeholder")} value={code} onChange={(e) => setCode(e.target.value)} />
          <Button type="submit">{t("val.submit")}</Button>
        </form>
      </div>
    </div>
  );
}
