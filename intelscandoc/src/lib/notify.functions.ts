import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STATUS_LABEL } from "./workflow";

// Sends the process owner an e-mail with the process's current stage.
// The caller must be able to read the process under RLS.
export const notifyStatusChange = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ processId: z.string().uuid(), origin: z.string().url().optional(), note: z.string().max(1000).optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: p } = await context.supabase
      .from("processes")
      .select("id,code,title,status,created_by,updated_at")
      .eq("id", data.processId)
      .maybeSingle();
    if (!p) throw new Error("Processo não encontrado");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: owner } = await supabaseAdmin.from("profiles").select("email,full_name").eq("id", p.created_by).maybeSingle();
    if (!owner?.email) return { sent: false };
    const { sendTemplateEmail } = await import("./email-templates/send-email");
    try {
      const r = await sendTemplateEmail("process-status", owner.email, {
        templateData: {
          name: owner.full_name ?? undefined,
          code: p.code,
          title: p.title,
          status: STATUS_LABEL[p.status as keyof typeof STATUS_LABEL] ?? p.status,
          note: data.note,
          url: data.origin ? `${data.origin}/processos/${p.id}` : undefined,
        },
        idempotencyKey: `process-status-${p.id}-${p.status}-${p.updated_at}`,
      });
      return { sent: r.sent };
    } catch (e) {
      console.error("notifyStatusChange", e);
      return { sent: false };
    }
  });
