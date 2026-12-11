import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ExtractionZ, ParecerZ, PavtZ } from "./ai-schemas";
import { pickArea, shouldSendToHuman } from "./review-rules";
import { evaluateCompliance, missingDocs, isExpired, DOC_LABEL, type ZoneRule } from "./compliance";

const num = { type: ["number", "null"] };
const str = { type: ["string", "null"] };

const extractionSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status_documento", "motivo_rejeicao", "solucao_sugerida", "dados_extraidos", "analise_de_conformidade", "acoes_recomendadas", "doc_type_detected", "summary", "fields", "metrics", "issues", "confidence"],
  properties: {
    status_documento: { type: "string", enum: ["PROCESSADO_COM_SUCESSO", "REJEITADO_QUALIDADE_INSUFICIENTE", "PENDENCIA_IDENTIFICADA"] },
    motivo_rejeicao: str,
    solucao_sugerida: str,
    dados_extraidos: {
      type: "object",
      additionalProperties: false,
      required: ["tipo_documento", "proprietario_requerente", "identificador_documento", "inscricao_imobiliaria_iptu", "area_total_lote_m2", "area_construida_m2", "confrontacoes_e_limites"],
      properties: {
        tipo_documento: { type: "string", enum: ["MATRICULA_IMOVEL", "ART_RRT", "MEMORIAL_DESCRITIVO", "PLANTA_BAIXA", "CERTIDAO_NEGATIVA", "OUTRO"] },
        proprietario_requerente: str, identificador_documento: str, inscricao_imobiliaria_iptu: str,
        area_total_lote_m2: num, area_construida_m2: num, confrontacoes_e_limites: str,
      },
    },
    analise_de_conformidade: {
      type: "object",
      additionalProperties: false,
      required: ["carimbos_detectados", "assinatura_presente", "divergencias_identificadas", "parecer_preliminar_automatico"],
      properties: {
        carimbos_detectados: { type: "boolean" },
        assinatura_presente: { type: "boolean" },
        divergencias_identificadas: { type: "array", items: { type: "string" } },
        parecer_preliminar_automatico: { type: "string" },
      },
    },
    acoes_recomendadas: { type: "array", items: { type: "string" } },
    doc_type_detected: { type: "string" },
    summary: { type: "string" },
    confidence: { type: "number" },
    fields: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "value", "confidence"],
        properties: { name: { type: "string" }, value: { type: "string" }, confidence: { type: "number" } },
      },
    },
    metrics: {
      type: "object",
      additionalProperties: false,
      required: [
        "area_terreno", "area_construida", "area_projecao", "recuo_frontal", "recuo_lateral", "recuo_fundo",
        "altura", "pavimentos", "uso", "proprietario", "matricula", "validade", "responsavel_tecnico", "registro_profissional",
      ],
      properties: {
        area_terreno: num, area_construida: num, area_projecao: num, recuo_frontal: num, recuo_lateral: num,
        recuo_fundo: num, altura: num, pavimentos: num, uso: str, proprietario: str, matricula: str,
        validade: str, responsavel_tecnico: str, registro_profissional: str,
      },
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severity", "message"],
        properties: { severity: { type: "string", enum: ["alerta", "erro"] }, message: { type: "string" } },
      },
    },
  },
};

// Master System Prompt (especificação técnica, seção 4). Determinismo: nunca inferir dados ausentes.
const IDP_SYSTEM_PROMPT = `Você é o Motor de Inteligência Documental e Análise Urbanística da plataforma IntelScan Doc.
Sua função é realizar a leitura criteriosa de documentos oficiais, certidões cartorárias, memoriais descritivos, plantas e quadros de áreas para emitir pareceres estritamente alinhados com a legislação vigente.

DIRETRIZES INVIOLÁVEIS:
1. DETERMINISMO E FIDELIDADE ABSOLUTA: você NÃO DEVE inventar, inferir ou supor qualquer dado ausente. Opere de forma determinística. Caso uma informação esteja ilegível, raspada, apagada ou ausente, use null nos campos numéricos/estruturados e declare "INFORMACAO_ILEGIVEL_OU_AUSENTE" nos campos de texto e na lista de divergências.
2. AVALIAÇÃO DE QUALIDADE DE IMAGEM: se o documento apresentar baixa resolução, aberração cromática, sobreposição de carimbo irrecorrível ou degradação superior à capacidade de extração segura, use status_documento = "REJEITADO_QUALIDADE_INSUFICIENTE", descreva a falha visual em motivo_rejeicao e recomende a ação em solucao_sugerida (ex.: "Realizar digitalização com resolução mínima de 300 DPI em tom monocromático com iluminação uniforme."). Caso contrário, motivo_rejeicao e solucao_sugerida são null.
3. Use "PENDENCIA_IDENTIFICADA" quando houver divergências, assinatura ausente, validade vencida ou dado obrigatório ausente; senão "PROCESSADO_COM_SUCESSO".
4. Detecte carimbos e assinaturas (manuscrita ou digital gov.br/ICP-Brasil/DocuSign).
5. Preencha também: summary (resumo curto), fields (pares nome/valor lidos com confiança 0–1), metrics (métricas urbanísticas em metros e m²; datas AAAA-MM-DD; 'uso' = residencial|comercial|industrial|misto), issues (alerta|erro) e confidence (0–1).
Responda sempre em português.`;

type Extraction = {
  status_documento: "PROCESSADO_COM_SUCESSO" | "REJEITADO_QUALIDADE_INSUFICIENTE" | "PENDENCIA_IDENTIFICADA";
  motivo_rejeicao: string | null;
  solucao_sugerida: string | null;
  dados_extraidos: Record<string, string | number | null>;
  analise_de_conformidade: { carimbos_detectados: boolean; assinatura_presente: boolean; divergencias_identificadas: string[]; parecer_preliminar_automatico: string };
  acoes_recomendadas: string[];
  doc_type_detected: string;
  summary: string;
  confidence: number;
  fields: { name: string; value: string; confidence: number }[];
  metrics: Record<string, number | string | null>;
  issues: { severity: "alerta" | "erro"; message: string }[];
};

async function addEvent(supabase: any, processId: string, eventType: string, payload: Record<string, unknown>) {
  await supabase.from("process_events").insert({ process_id: processId, event_type: eventType, payload });
}

/** Moves the process to the human-review track (3 days) and records why. */
async function sendProcessToHuman(supabase: any, processId: string, reason: string, detail: string) {
  const area = pickArea(reason);
  const { data: p } = await supabase.from("processes").select("sla_track").eq("id", processId).single();
  if (p?.sla_track === "humano") return;
  await supabase.from("processes").update({ sla_track: "humano", review_reason: reason, review_area: area }).eq("id", processId);
  await supabase.from("human_reviews").insert({ process_id: processId, reason, detail, area });
  await addEvent(supabase, processId, "enviado_revisao_humana", { motivo: reason, area, detalhe: detail });
}

export const analyzeDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ documentId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { aiJson, bytesToBase64, sha256Hex, AiGatewayError } = await import("./ai.server");
    type ContentPartT = import("./ai.server").ContentPart;
    const { data: doc, error } = await supabase.from("documents").select("*").eq("id", data.documentId).single();
    if (error || !doc) throw new Error("Documento não encontrado");
    const { data: file, error: dlErr } = await supabase.storage.from("documents").download(doc.storage_path);
    if (dlErr || !file) throw new Error("Não foi possível ler o arquivo");
    const sourceHash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));

    // Privacy rule: the AI only ever receives the pages with personal data blacked out.
    const redacted = (doc.redacted_paths ?? []) as string[];
    if (doc.redaction !== "aplicada" || redacted.length === 0) {
      const issues = [{ severity: "alerta" as const, message: "Não foi possível tarjar os dados pessoais deste arquivo; a IA não recebeu o documento. Conferência humana obrigatória." }];
      await supabase.from("documents").update({ status: "revisao_humana", issues: issues as any }).eq("id", doc.id);
      await addEvent(supabase, doc.process_id, "documento_sem_tarja", { documento: doc.file_name, source_hash: sourceHash });
      await sendProcessToHuman(supabase, doc.process_id, "tarja_falhou", doc.file_name);
      return { ok: false as const, error: "Os dados pessoais não puderam ser protegidos; documento enviado para revisão humana." };
    }
    const pageParts: ContentPartT[] = [];
    for (const path of redacted) {
      const { data: pg } = await supabase.storage.from("documents").download(path);
      if (!pg) continue;
      pageParts.push({ type: "input_image", image_url: `data:image/png;base64,${bytesToBase64(new Uint8Array(await pg.arrayBuffer()))}` });
    }
    if (pageParts.length === 0) throw new Error("Páginas protegidas não encontradas");

    try {
      const run = await aiJson<Extraction>({
        name: "extracao_documento",
        instructions: IDP_SYSTEM_PROMPT,
        content: [
          { type: "input_text", text: `Tipo informado pelo requerente: ${DOC_LABEL[doc.doc_type] ?? doc.doc_type}. Data de hoje: ${new Date().toISOString().slice(0, 10)}. As páginas vêm com dados pessoais (CPF, CNPJ, RG, e-mail, telefone) tarjados em preto por privacidade: não trate a tarja como rasura nem como dado ausente.` },
          ...pageParts,
        ],
        schema: extractionSchema,
        guard: { supabase, operation: "idp_extracao", validate: ExtractionZ as any, confidenceOf: (r) => r.confidence, sourceHash },
      });
      const result = { ...run.data, dados_pessoais_detectados: (doc.pii_found as any[]) ?? [], _guard: { source_hash: sourceHash, pages_sent: pageParts.length, redaction: "tarja_local", correlation_id: run.correlationId, abstained: run.abstained, flags: run.flags } };
      const issues = [...result.issues];
      if (result.status_documento === "REJEITADO_QUALIDADE_INSUFICIENTE")
        issues.unshift({ severity: "erro", message: `Qualidade insuficiente: ${result.motivo_rejeicao ?? "imagem ilegível"}` });
      const validade = result.metrics["validade"] as string | null;
      if (isExpired(validade)) issues.push({ severity: "erro", message: `Documento vencido em ${validade}` });
      if (run.abstained) issues.push({ severity: "alerta", message: `Confiança da leitura abaixo do limite (${Math.round(result.confidence * 100)}%): conferência humana obrigatória.` });
      const status = result.status_documento === "REJEITADO_QUALIDADE_INSUFICIENTE" ? "rejeitado_qualidade" : run.abstained ? "revisao_humana" : issues.some((i) => i.severity === "erro") ? "pendencia" : "validado";
      await supabase.from("documents").update({ extraction: result as any, issues: issues as any, confidence: result.confidence, status }).eq("id", doc.id);

      const { data: proc } = await supabase.from("processes").select("extracted").eq("id", doc.process_id).single();
      const merged: Record<string, unknown> = { ...((proc?.extracted as Record<string, unknown>) ?? {}) };
      for (const [k, v] of Object.entries(result.metrics)) if (v !== null && v !== "") merged[k] = v;
      await supabase.from("processes").update({ extracted: merged as any }).eq("id", doc.process_id);
      await addEvent(supabase, doc.process_id, "documento_analisado", { documento: doc.file_name, status, confianca: result.confidence, source_hash: sourceHash });
      const verdict = shouldSendToHuman({ confidence: run.abstained ? 0 : result.confidence, redactionOk: true, issues, rejectedQuality: status === "rejeitado_qualidade" });
      if (verdict.send && verdict.reason) await sendProcessToHuman(supabase, doc.process_id, verdict.reason, `${doc.file_name}: ${issues.map((i) => i.message).slice(0, 3).join(" | ")}`);
      return { ok: true as const, status, issues: issues.length };
    } catch (e) {
      const msg = e instanceof AiGatewayError ? e.message : "Falha ao analisar o documento";
      await supabase.from("documents").update({ status: "erro_ia" }).eq("id", doc.id);
      return { ok: false as const, error: msg };
    }
  });

export const runCompliance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ processId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: p } = await supabase.from("processes").select("*").eq("id", data.processId).single();
    if (!p) throw new Error("Processo não encontrado");
    const { data: docs } = await supabase.from("documents").select("doc_type,file_name,status,issues").eq("process_id", p.id);
    let rule: ZoneRule | null = null;
    if (p.zone_code) {
      const { data: r } = await supabase.from("zoning_rules").select("*").eq("zone_code", p.zone_code).maybeSingle();
      if (r) rule = { ...r, to_max: r.to_max, usos: r.usos ?? [] } as ZoneRule;
    }
    const items = evaluateCompliance(p.extracted as any, rule);
    for (const d of missingDocs(p.type, (docs ?? []).map((d) => d.doc_type)))
      items.push({ item: `Documento obrigatório: ${DOC_LABEL[d]}`, expected: "Anexado", found: "Ausente", status: "erro", source: "documentos" });
    for (const d of docs ?? [])
      for (const iss of (d.issues as any[]) ?? [])
        items.push({ item: `${DOC_LABEL[d.doc_type] ?? d.doc_type}: ${d.file_name}`, expected: "Sem pendências", found: iss.message, status: iss.severity, source: "idp" });

    await supabase.from("checklist_items").delete().eq("process_id", p.id);
    if (items.length) await supabase.from("checklist_items").insert(items.map((i) => ({ ...i, process_id: p.id })));

    let parecer: string | null = null;
    let aiError: string | null = null;
    try {
      const { aiJson } = await import("./ai.server");
      const { data: r } = await aiJson<{ parecer: string }>({
        name: "pre_parecer",
        instructions:
          "Você é um analista técnico de prefeitura. Redija um pré-parecer técnico objetivo (máx. 250 palavras) em português, citando as inconsistências que o fiscal deve validar e sugerindo exigências. Não invente dados.",
        content: [{ type: "input_text", text: JSON.stringify({ processo: { codigo: p.code, tipo: p.type, titulo: p.title, zona: p.zone_code }, dados_extraidos: p.extracted, regra_zona: rule, checklist: items }) }],
        schema: { type: "object", additionalProperties: false, required: ["parecer"], properties: { parecer: { type: "string" } } },
        guard: { supabase, operation: "pre_parecer", validate: ParecerZ },
      });
      parecer = r.parecer;
      await supabase.from("processes").update({ pre_parecer: parecer }).eq("id", p.id);
    } catch (e: any) {
      aiError = e?.message ?? "Falha ao gerar pré-parecer";
    }
    await addEvent(supabase, p.id, "checklist_gerado", { itens: items.length, erros: items.filter((i) => i.status === "erro").length });
    const missing = items.filter((i) => i.source === "documentos" && i.status === "erro").length;
    const errs = items.filter((i) => i.status === "erro").map((i) => ({ severity: "erro" as const, message: `${i.item}: ${i.found}` }));
    const verdict = shouldSendToHuman({ confidence: 1, redactionOk: true, issues: errs, missingRequired: missing });
    if (verdict.send && verdict.reason) await sendProcessToHuman(supabase, p.id, verdict.reason, errs.slice(0, 3).map((e) => e.message).join(" | "));
    return { items: items.length, aiError, humanReview: verdict.send };
  });

export const generatePavt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ processId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: gis, error } = await supabase.rpc("analyze_lot", { _process_id: data.processId });
    if (error) throw new Error(error.message);
    const g = gis as any;
    if (g?.error) return { ok: false as const, error: g.error as string };
    const { data: p } = await supabase.from("processes").select("code,type,title,extracted,zone_code,use_type").eq("id", data.processId).single();
    try {
      const { aiJson } = await import("./ai.server");
      const { data: r } = await aiJson<{ enquadramento: string; justificativa: string; restricoes: string[]; recomendacoes: string[] }>({
        name: "pavt",
        instructions:
          "Você emite Pareceres Automatizados de Viabilidade Técnica (PAVT) para lotes urbanos no Brasil, considerando Lei 13.465/2017 (REURB), Código Florestal (APP) e plano diretor. Com base nas sobreposições espaciais (percentual do lote atingido por cada camada), enquadre o lote como licenciamento_direto, reurb_s (interesse social), reurb_e (interesse específico), notificacao_inconformidade (irregularidade sanável que exige notificação ao requerente) ou inviavel. Seja técnico e conciso, em português.",
        content: [{ type: "input_text", text: JSON.stringify({ processo: p, analise_gis: g }) }],
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["enquadramento", "justificativa", "restricoes", "recomendacoes"],
          properties: {
            enquadramento: { type: "string", enum: ["licenciamento_direto", "notificacao_inconformidade", "reurb_s", "reurb_e", "inviavel"] },
            justificativa: { type: "string" },
            restricoes: { type: "array", items: { type: "string" } },
            recomendacoes: { type: "array", items: { type: "string" } },
          },
        },
        guard: { supabase, operation: "pavt", validate: PavtZ },
      });
      const pavt = { ...r, gis: g, gerado_em: new Date().toISOString() };
      await supabase.from("processes").update({ pavt: pavt as any }).eq("id", data.processId);
      await addEvent(supabase, data.processId, "pavt_emitido", { enquadramento: r.enquadramento, zona: g.zone_code });
      return { ok: true as const };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Falha ao gerar PAVT" };
    }
  });

export const issuePermit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ processId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: a }, { data: ad }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "analista" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    ]);
    if (!a && !ad) throw new Error("Apenas analistas podem emitir alvarás");
    const { data: p } = await supabase.from("processes").select("*").eq("id", data.processId).single();
    if (!p) throw new Error("Processo não encontrado");
    if (p.status !== "deferido") throw new Error("O processo precisa estar deferido");
    const kind = p.type === "habite_se" ? "Certidão de Habite-se" : p.type === "reurb" ? "Certidão de Regularização Fundiária" : "Alvará de Construção";
    const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const code = `${kind.startsWith("Alvará") ? "ALV" : kind.includes("Habite") ? "HAB" : "REG"}-${new Date().getFullYear()}-${rand}`;
    const payload = { code, kind, processo: p.code, titulo: p.title, endereco: p.address, requerente: p.applicant_name, zona: p.zone_code, dados: p.extracted, emitido_em: new Date().toISOString() };
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabase.from("permits").insert({ process_id: p.id, tenant_id: p.tenant_id, code, kind, hash, data: payload as any });
    if (error) throw new Error(error.message);
    await supabase.from("processes").update({ status: "emitido" }).eq("id", p.id);
    await addEvent(supabase, p.id, "documento_emitido", { codigo: code, hash });
    return { code, hash };
  });
