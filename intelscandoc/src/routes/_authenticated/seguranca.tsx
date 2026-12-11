import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Fingerprint, IdCard, ScanFace, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { passkeyRegisterOptions, passkeyRegisterVerify, revokePasskey } from "@/lib/security.functions";
import { deviceLabel, friendlyWebAuthnError, runPasskeyRegistration } from "@/lib/security-client";

export const Route = createFileRoute("/_authenticated/seguranca")({
  head: () => ({
    meta: [
      { title: "Segurança da conta — IntelScan Doc" },
      { name: "description", content: "Gerencie sua identidade digital, biometria e aparelhos cadastrados." },
      { property: "og:title", content: "Segurança da conta — IntelScan Doc" },
      { property: "og:description", content: "Identidade digital, biometria e aparelhos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SegurancaPage,
});

const METHOD: Record<string, string> = { govbr: "gov.br", icp_a1: "Certificado ICP-Brasil A1", icp_a3: "Certificado ICP-Brasil A3" };
const EVENT: Record<string, string> = {
  identidade_verificada: "Identidade verificada",
  identidade_cpf_divergente: "Tentativa com CPF divergente",
  prova_de_vida: "Prova de vida enviada",
  prova_de_vida_revisada: "Prova de vida revisada",
  biometria_cadastrada: "Aparelho cadastrado",
  login_biometrico: "Acesso com biometria",
  biometria_falhou: "Falha de biometria",
  aparelho_revogado: "Aparelho removido",
};

function maskCpf(c: string) {
  return c.length === 11 ? `***.${c.slice(3, 6)}.***-${c.slice(9)}` : c;
}

function SegurancaPage() {
  const s = useSession();
  const qc = useQueryClient();
  const regOpts = useServerFn(passkeyRegisterOptions);
  const regVerify = useServerFn(passkeyRegisterVerify);
  const revoke = useServerFn(revokePasskey);
  const { data } = useQuery({
    queryKey: ["security-page", s.userId],
    queryFn: async () => {
      const [idv, lv, creds, ev] = await Promise.all([
        supabase.from("identity_verifications").select("*").eq("user_id", s.userId).order("created_at", { ascending: false }).limit(1),
        supabase.from("liveness_checks").select("status,score,created_at").eq("user_id", s.userId).order("created_at", { ascending: false }).limit(1),
        supabase.from("webauthn_credentials").select("id,device_name,created_at,last_used_at").eq("user_id", s.userId).is("revoked_at", null).order("created_at"),
        supabase.from("security_events").select("id,event_type,created_at,ip").eq("user_id", s.userId).order("created_at", { ascending: false }).limit(15),
      ]);
      return { idv: idv.data?.[0], lv: lv.data?.[0], creds: creds.data ?? [], events: ev.data ?? [] };
    },
  });
  const reload = () => qc.invalidateQueries({ queryKey: ["security-page"] });

  async function addDevice() {
    try {
      await runPasskeyRegistration(() => regOpts(), (response) => regVerify({ data: { response, deviceName: deviceLabel() } }));
      toast.success("Aparelho cadastrado");
      reload();
    } catch (e) {
      toast.error(friendlyWebAuthnError(e));
    }
  }
  async function remove(id: string) {
    if (data && data.creds.length <= 1) {
      toast.error("Mantenha pelo menos um aparelho cadastrado.");
      return;
    }
    try {
      await revoke({ data: { id } });
      toast.success("Aparelho removido");
      reload();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="eyebrow">Conta</p>
        <h1 className="text-2xl font-semibold">Segurança</h1>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <div className="flex items-center gap-2 text-sm font-medium"><IdCard className="h-4 w-4 text-primary" /> Identidade digital</div>
          {data?.idv ? (
            <dl className="mt-3 space-y-1 text-sm">
              <div><dt className="inline text-muted-foreground">Método: </dt><dd className="inline">{METHOD[data.idv.method]}</dd></div>
              <div><dt className="inline text-muted-foreground">Titular: </dt><dd className="inline">{data.idv.full_name}</dd></div>
              <div><dt className="inline text-muted-foreground">CPF: </dt><dd className="inline">{maskCpf(data.idv.cpf)}</dd></div>
              {data.idv.cert_valid_to && <div><dt className="inline text-muted-foreground">Válido até: </dt><dd className="inline">{new Date(data.idv.cert_valid_to).toLocaleDateString("pt-BR")}</dd></div>}
            </dl>
          ) : <p className="mt-3 text-sm text-muted-foreground">—</p>}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <div className="flex items-center gap-2 text-sm font-medium"><ScanFace className="h-4 w-4 text-primary" /> Prova de vida</div>
          {data?.lv ? (
            <p className="mt-3 text-sm capitalize">{data.lv.status} · semelhança {Math.round(Number(data.lv.score) * 100)}% <span className="block text-xs normal-case text-muted-foreground">{new Date(data.lv.created_at).toLocaleString("pt-BR")}</span></p>
          ) : <p className="mt-3 text-sm text-muted-foreground">—</p>}
        </div>
      </div>
      <div className="rounded-lg border bg-card p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium"><Fingerprint className="h-4 w-4 text-primary" /> Aparelhos com biometria</div>
          <Button size="sm" variant="outline" onClick={addDevice}>Cadastrar este aparelho</Button>
        </div>
        <ul className="mt-4 divide-y">
          {data?.creds.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-3 text-sm">
              <div>
                <p className="font-medium">{c.device_name}</p>
                <p className="text-xs text-muted-foreground">Cadastrado em {new Date(c.created_at).toLocaleDateString("pt-BR")}{c.last_used_at && ` · último uso ${new Date(c.last_used_at).toLocaleString("pt-BR")}`}</p>
              </div>
              <Button size="icon" variant="ghost" aria-label="Remover aparelho" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-lg border bg-card p-5">
        <p className="text-sm font-medium">Atividade recente</p>
        <ul className="mt-3 space-y-2 text-sm">
          {data?.events.map((e) => (
            <li key={e.id} className="flex justify-between gap-4"><span>{EVENT[e.event_type] ?? e.event_type}</span><span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")}{e.ip && ` · ${e.ip}`}</span></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
