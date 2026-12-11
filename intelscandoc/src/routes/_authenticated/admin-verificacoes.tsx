import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { reviewLiveness, revokePasskey } from "@/lib/security.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin-verificacoes")({
  head: () => ({
    meta: [
      { title: "Verificações de identidade — IntelScan Doc" },
      { name: "description", content: "Revise provas de vida e gerencie aparelhos biométricos dos usuários." },
      { property: "og:title", content: "Verificações de identidade — IntelScan Doc" },
      { property: "og:description", content: "Painel administrativo de verificações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminVerificacoes,
});

type Filter = "pendente" | "aprovado" | "reprovado";

function AdminVerificacoes() {
  const s = useSession();
  const qc = useQueryClient();
  const review = useServerFn(reviewLiveness);
  const revoke = useServerFn(revokePasskey);
  const [filter, setFilter] = useState<Filter>("pendente");
  const [photos, setPhotos] = useState<Record<string, { selfie?: string | undefined; doc?: string | undefined }>>({});

  const { data } = useQuery({
    enabled: s.has("admin"),
    queryKey: ["admin-verif", filter],
    queryFn: async () => {
      const [lv, profiles, creds, idv] = await Promise.all([
        supabase.from("liveness_checks").select("*").eq("status", filter).order("created_at", { ascending: false }).limit(50),
        supabase.from("profiles").select("id,full_name,email"),
        supabase.from("webauthn_credentials").select("id,user_id,device_name,last_used_at").is("revoked_at", null),
        supabase.from("identity_verifications").select("user_id,method,cpf").eq("status", "aprovado"),
      ]);
      const name = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name ?? p.email]));
      return { lv: lv.data ?? [], creds: creds.data ?? [], idv: idv.data ?? [], name };
    },
  });

  if (!s.has("admin")) return <p>Acesso restrito a administradores.</p>;

  async function showPhotos(id: string, selfie: string, doc: string) {
    const [a, b] = await Promise.all([
      supabase.storage.from("identity").createSignedUrl(selfie, 120),
      supabase.storage.from("identity").createSignedUrl(doc, 120),
    ]);
    setPhotos((p) => ({ ...p, [id]: { selfie: a.data?.signedUrl, doc: b.data?.signedUrl } }));
  }
  async function decide(id: string, decision: "aprovado" | "reprovado") {
    try {
      await review({ data: { id, decision } });
      toast.success(decision === "aprovado" ? "Aprovado" : "Reprovado");
      qc.invalidateQueries({ queryKey: ["admin-verif"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  async function revokeCred(id: string) {
    try {
      await revoke({ data: { id } });
      toast.success("Aparelho revogado");
      qc.invalidateQueries({ queryKey: ["admin-verif"] });
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">Administração</p>
        <h1 className="text-2xl font-semibold">Verificações de identidade</h1>
      </div>
      <section className="space-y-4">
        <div className="flex gap-2">
          {(["pendente", "aprovado", "reprovado"] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={cn("rounded-md border px-3 py-1.5 text-sm capitalize", filter === f ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground")}>{f === "pendente" ? "Pendentes" : f === "aprovado" ? "Aprovadas" : "Reprovadas"}</button>
          ))}
        </div>
        {data?.lv.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma prova de vida nesta situação.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {data?.lv.map((l) => (
            <div key={l.id} className="rounded-lg border bg-card p-4 text-sm">
              <p className="font-medium">{data.name.get(l.user_id) ?? l.user_id}</p>
              <p className="text-xs text-muted-foreground">Semelhança {Math.round(Number(l.score) * 100)}% · {new Date(l.created_at).toLocaleString("pt-BR")}</p>
              {photos[l.id] ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <img src={photos[l.id]?.selfie} alt="Selfie" className="aspect-square rounded object-cover" />
                  <img src={photos[l.id]?.doc} alt="Documento" className="aspect-square rounded object-cover" />
                </div>
              ) : <Button size="sm" variant="outline" className="mt-3" onClick={() => showPhotos(l.id, l.selfie_path, l.document_path)}>Ver fotos</Button>}
              {l.status === "pendente" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" onClick={() => decide(l.id, "aprovado")}>Aprovar</Button>
                  <Button size="sm" variant="outline" onClick={() => decide(l.id, "reprovado")}>Reprovar</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-lg border bg-card p-5">
        <p className="text-sm font-medium">Aparelhos biométricos ativos</p>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2">Usuário</th><th>Identidade</th><th>Aparelho</th><th>Último uso</th><th /></tr></thead>
          <tbody className="divide-y">
            {data?.creds.map((c) => {
              const id = data.idv.find((i) => i.user_id === c.user_id);
              return (
                <tr key={c.id}>
                  <td className="py-2">{data.name.get(c.user_id) ?? "—"}</td>
                  <td>{id ? (id.method === "govbr" ? "gov.br" : "ICP-Brasil") : "—"}</td>
                  <td>{c.device_name}</td>
                  <td>{c.last_used_at ? new Date(c.last_used_at).toLocaleString("pt-BR") : "—"}</td>
                  <td className="text-right"><Button size="sm" variant="ghost" onClick={() => revokeCred(c.id)}>Revogar</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
