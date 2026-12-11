// Knowledge base for the assistant (retrieval-augmented answers), built from the platform's own rules.
import { REQUIRED_DOCS, DOC_LABEL } from "./compliance";
import { MODULE_TYPES, MODULE_LABEL, type AppModule } from "./modules";
import { STATUS_LABEL, STATUS_LABEL_B2B2C, TYPE_LABEL } from "./workflow";
import { AUTO_SLA_MINUTES, HUMAN_SLA_DAYS, REVIEW_REASON_LABEL } from "./review-rules";

export type KnowledgeChunk = { id: string; title: string; text: string; module: AppModule | "all" };

export function buildKnowledge(): KnowledgeChunk[] {
  const out: KnowledgeChunk[] = [];
  for (const m of ["gov", "b2b2c"] as AppModule[]) {
    out.push({ id: `mod-${m}`, module: m, title: `Módulo ${MODULE_LABEL[m]}`, text: `Tipos de processo atendidos: ${MODULE_TYPES[m].map((t) => TYPE_LABEL[t]).join(", ")}.` });
    for (const t of MODULE_TYPES[m]) {
      const docs = (REQUIRED_DOCS[t] ?? []).map((d) => DOC_LABEL[d] ?? d);
      out.push({ id: `tipo-${t}`, module: m, title: `Processo: ${TYPE_LABEL[t]}`, text: docs.length ? `Documentos obrigatórios para ${TYPE_LABEL[t]}: ${docs.join("; ")}. Envie PDF ou foto nítida (300 DPI); dados pessoais são tarjados no seu aparelho antes da leitura pela IA.` : `${TYPE_LABEL[t]}: documentos definidos pela organização.` });
    }
    const labels = m === "gov" ? STATUS_LABEL : STATUS_LABEL_B2B2C;
    out.push({ id: `etapas-${m}`, module: m, title: "Etapas do processo", text: `Etapas: ${Object.values(labels).join(" → ")}. Não é possível pular etapas; exigências voltam para análise após o envio das correções.` });
  }
  out.push({ id: "sla", module: "all", title: "Prazos (SLA)", text: `Análise, resposta e resolução de pendências pela IA em até ${AUTO_SLA_MINUTES} minutos. Quando há pendência que exige revisão humana, o prazo máximo é de ${HUMAN_SLA_DAYS} dias.` });
  out.push({ id: "revisao", module: "all", title: "Revisão humana", text: `O processo vai para uma pessoa da equipe quando: ${Object.values(REVIEW_REASON_LABEL).join("; ")}.` });
  out.push({ id: "privacidade", module: "all", title: "Privacidade e LGPD", text: "CPF, CNPJ, RG, e-mail e telefone são tarjados no aparelho antes de qualquer leitura por IA. O original fica guardado em área privada. Toda ação fica na trilha de auditoria imutável." });
  out.push({ id: "validacao", module: "all", title: "Validar documento emitido", text: "Documentos emitidos têm QR Code e código; qualquer pessoa pode conferir na página pública de validação." });
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const STOP = new Set(["de", "da", "do", "das", "dos", "para", "com", "que", "uma", "um", "o", "a", "os", "as", "e", "em", "no", "na", "meu", "minha", "como", "qual", "quais", "por", "se"]);
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));

/** Top-k chunks for the question within the tenant's module (keyword overlap with prefix match). */
export function retrieve(query: string, module: AppModule, k = 4): KnowledgeChunk[] {
  const q = tokens(query);
  const scored = buildKnowledge()
    .filter((c) => c.module === "all" || c.module === module)
    .map((c) => {
      const words = tokens(`${c.title} ${c.text}`);
      let score = 0;
      for (const t of q) if (words.some((w) => w.startsWith(t.slice(0, 5)))) score++;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);
  const hits = scored.filter((s) => s.score > 0).slice(0, k).map((s) => s.c);
  return hits.length ? hits : scored.slice(0, 2).map((s) => s.c);
}
