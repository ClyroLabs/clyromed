import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { InspectZ } from "./ai-schemas";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["tipo_documento", "resumo", "inconsistencias", "itens_para_validacao", "confianca"],
  properties: {
    tipo_documento: { type: "string" },
    resumo: { type: "string" },
    confianca: { type: "number" },
    inconsistencias: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["descricao", "trecho", "gravidade"],
        properties: { descricao: { type: "string" }, trecho: { type: ["string", "null"] }, gravidade: { type: "string", enum: ["alta", "media", "baixa"] } },
      },
    },
    itens_para_validacao: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["item", "motivo", "como_validar"],
        properties: { item: { type: "string" }, motivo: { type: "string" }, como_validar: { type: "string" } },
      },
    },
  },
};

export type InspectResult = {
  tipo_documento: string; resumo: string; confianca: number;
  inconsistencias: { descricao: string; trecho: string | null; gravidade: "alta" | "media" | "baixa" }[];
  itens_para_validacao: { item: string; motivo: string; como_validar: string }[];
};

const INSTRUCTIONS = `Você é um auditor documental do IntelScan Doc. Leia o documento enviado e responda em português do Brasil.
- Aponte INCONSISTÊNCIAS: dados contraditórios entre trechos, datas impossíveis ou vencidas, valores/áreas que não batem, nomes ou números de documento divergentes, CPF/CNPJ com formato inválido, campos obrigatórios em branco, rasuras.
- Liste ITENS QUE PRECISAM DE VALIDAÇÃO: informações que devem ser conferidas com fonte externa (cartório, Receita, prefeitura, conselho profissional), assinaturas, carimbos, autenticidade.
- Nunca invente dados. Cite o trecho do documento quando possível. Se estiver ilegível, diga isso no resumo.`;

export const inspectDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      fileName: z.string().max(200),
      sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
      piiCount: z.number().int().min(0).max(10_000),
      // Only redacted PNG pages are accepted — the original file never reaches the server/AI here.
      pages: z.array(z.string().max(12_000_000)).min(1).max(6),
    }).parse(i))
  .handler(async ({ data, context }) => {
    const { aiJson, AiGatewayError } = await import("./ai.server");
    const content = data.pages.map((b64) => ({ type: "input_image" as const, image_url: `data:image/png;base64,${b64}` }));
    try {
      const run = await aiJson<InspectResult>({
        name: "inspecao_documento", instructions: INSTRUCTIONS,
        content: [{ type: "input_text", text: `Arquivo: ${data.fileName}. Dados pessoais (${data.piiCount}) foram tarjados em preto por privacidade: não trate a tarja como rasura.` }, ...content], schema,
        guard: { supabase: context.supabase, operation: "inspecao_documento", validate: InspectZ, confidenceOf: (r) => r.confianca, sourceHash: data.sourceHash },
      });
      return { ok: true as const, result: run.data, abstained: run.abstained, sourceHash: data.sourceHash, correlationId: run.correlationId };
    } catch (e) {
      console.error("inspectDocument", e);
      return { ok: false as const, error: e instanceof AiGatewayError ? e.message : "Falha ao analisar o documento." };
    }
  });
