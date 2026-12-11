import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { retrieve } from "./knowledge";
import { asModule } from "./modules";
import { AREA_LABEL, HUMAN_SLA_DAYS, REVIEW_REASON_LABEL, detectChatEscalation, pickArea, shouldHandoffAfterReply, slaFor, type ServiceArea } from "./review-rules";
import { STATUS_LABEL, TYPE_LABEL, type ProcessStatus, type ProcessType } from "./workflow";

const ChatReplyZ = z.object({
  resposta: z.string().min(1).max(4000),
  confianca: z.number().min(0).max(1),
  resolvido: z.boolean(),
  escalar: z.boolean(),
  area: z.enum(["tecnico", "juridico", "fiscal", "atendimento"]).nullable(),
});
type ChatReply = z.infer<typeof ChatReplyZ>;

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["resposta", "confianca", "resolvido", "escalar", "area"],
  properties: {
    resposta: { type: "string" },
    confianca: { type: "number" },
    resolvido: { type: "boolean" },
    escalar: { type: "boolean" },
    area: { type: ["string", "null"], enum: ["tecnico", "juridico", "fiscal", "atendimento", null] },
  },
};

const INSTRUCTIONS = `Você é o Assistente IntelScan Doc, que orienta clientes sobre documentos e processos da plataforma.
Regras:
- Responda em português do Brasil, de forma curta e clara, usando markdown simples (listas quando útil).
- Use SOMENTE o CONHECIMENTO e os PROCESSOS DO CLIENTE fornecidos. Se a resposta não estiver lá, diga que vai encaminhar e use confianca baixa.
- Nunca prometa deferimento, prazos diferentes dos informados ou decisões: a IA apenas orienta.
- confianca (0–1): quão bem o conhecimento fornecido sustenta a resposta.
- resolvido: true se a dúvida foi respondida por completo.
- escalar: true para assuntos jurídicos, recursos, reclamações, fraude ou quando o cliente estiver insatisfeito; indique a area (tecnico, juridico, fiscal, atendimento).`;

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

async function handoff(threadId: string, reason: string, area: ServiceArea) {
  const db = await admin();
  const due = slaFor("humano").toISOString();
  const { error } = await db.from("chat_threads").update({ status: "aguardando_humano", area, handoff_reason: reason, due_at: due, updated_at: new Date().toISOString() }).eq("id", threadId);
  if (error) throw new Error("Falha ao transferir o atendimento");
  await db.from("chat_messages").insert({
    thread_id: threadId, author: "sistema", author_id: null,
    content: `Transferido para atendimento humano — equipe ${AREA_LABEL[area]}. Motivo: ${REVIEW_REASON_LABEL[reason] ?? reason}. Prazo máximo de resposta: ${HUMAN_SLA_DAYS} dias. Você pode continuar escrevendo aqui.`,
  });
}

export const sendChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ threadId: z.string().uuid(), text: z.string().trim().min(1).max(2000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: thread } = await supabase.from("chat_threads").select("*").eq("id", data.threadId).eq("user_id", userId).maybeSingle();
    if (!thread) throw new Error("Conversa não encontrada");
    const { error: insErr } = await supabase.from("chat_messages").insert({ thread_id: thread.id, author: "cliente", author_id: userId, content: data.text });
    if (insErr) throw new Error("Não foi possível enviar a mensagem");
    const db = await admin();
    if (thread.title === "Nova conversa") await db.from("chat_threads").update({ title: data.text.slice(0, 60) }).eq("id", thread.id);
    await db.from("chat_threads").update({ updated_at: new Date().toISOString() }).eq("id", thread.id);

    if (thread.status === "encerrado") {
      await db.from("chat_threads").update({ status: "bot", unresolved_count: 0 }).eq("id", thread.id);
    } else if (thread.status !== "bot") {
      return { mode: "humano" as const };
    }

    const esc = detectChatEscalation(data.text);
    if (esc) {
      await handoff(thread.id, esc.reason, esc.area);
      return { mode: "transferido" as const };
    }

    const [{ data: mod }, { data: procs }, { data: history }] = await Promise.all([
      supabase.rpc("current_module"),
      supabase.from("processes").select("code,title,type,status,sla_track,stage_deadline").eq("created_by", userId).order("updated_at", { ascending: false }).limit(8),
      supabase.from("chat_messages").select("author,content").eq("thread_id", thread.id).order("created_at", { ascending: false }).limit(12),
    ]);
    const chunks = retrieve(data.text, asModule(mod));
    const knowledge = chunks.map((c) => `[${c.title}] ${c.text}`).join("\n");
    const myProcs = (procs ?? []).map((p) => `${p.code} — ${p.title} (${TYPE_LABEL[p.type as ProcessType] ?? p.type}) · etapa ${STATUS_LABEL[p.status as ProcessStatus] ?? p.status} · ${p.sla_track === "humano" ? "em revisão humana" : "trilha automática"} · prazo ${p.stage_deadline ?? "—"}`).join("\n") || "Nenhum processo.";
    const convo = (history ?? []).reverse().map((m) => `${m.author.toUpperCase()}: ${m.content}`).join("\n");

    const { aiJson, AiGatewayError } = await import("./ai.server");
    let reply: ChatReply;
    try {
      const run = await aiJson<ChatReply>({
        name: "assistente_chat", instructions: INSTRUCTIONS, schema,
        content: [{ type: "input_text", text: `CONHECIMENTO:\n${knowledge}\n\nPROCESSOS DO CLIENTE:\n${myProcs}\n\nCONVERSA:\n${convo}` }],
        guard: { supabase, operation: "assistente_chat", validate: ChatReplyZ, confidenceOf: (r) => r.confianca },
      });
      reply = run.data;
    } catch (e) {
      const msg = e instanceof AiGatewayError ? e.message : "O assistente está indisponível agora.";
      await db.from("chat_messages").insert({ thread_id: thread.id, author: "sistema", author_id: null, content: msg });
      if (!(e instanceof AiGatewayError) || e.status !== 429) await handoff(thread.id, "baixa_confianca", "atendimento");
      return { mode: "erro" as const };
    }

    const unresolved = reply.resolvido ? 0 : thread.unresolved_count + 1;
    await db.from("chat_messages").insert({ thread_id: thread.id, author: "ia", author_id: null, content: reply.resposta, confidence: reply.confianca, sources: chunks.map((c) => c.title) });
    await db.from("chat_threads").update({ unresolved_count: unresolved }).eq("id", thread.id);
    const reason = shouldHandoffAfterReply({ confidence: reply.confianca, modelEscalate: reply.escalar, unresolvedCount: unresolved });
    if (reason) {
      await handoff(thread.id, reason, pickArea(reason, reply.area));
      return { mode: "transferido" as const };
    }
    return { mode: "ia" as const };
  });

/** Client button: "Falar com uma pessoa". */
export const requestHuman = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ threadId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: thread } = await context.supabase.from("chat_threads").select("id,status").eq("id", data.threadId).eq("user_id", context.userId).maybeSingle();
    if (!thread) throw new Error("Conversa não encontrada");
    if (thread.status === "bot" || thread.status === "encerrado") await handoff(thread.id, "cliente_pediu", "atendimento");
    return { ok: true };
  });
