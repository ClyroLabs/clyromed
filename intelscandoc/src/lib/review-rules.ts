// Pure rules for the SLA tracks and for sending work to a person. No I/O.
import { ABSTAIN_BELOW } from "./guardrails";

export type ServiceArea = "tecnico" | "juridico" | "fiscal" | "atendimento";
export type SlaTrack = "auto" | "humano";

export const AUTO_SLA_MINUTES = 30;
export const HUMAN_SLA_DAYS = 3;
export const CHAT_MAX_UNRESOLVED = 3;

export const AREA_LABEL: Record<ServiceArea, string> = {
  tecnico: "Técnico",
  juridico: "Jurídico",
  fiscal: "Fiscal",
  atendimento: "Atendimento",
};

export const REVIEW_REASON_LABEL: Record<string, string> = {
  baixa_confianca: "IA sem confiança suficiente",
  inconsistencia_grave: "Inconsistência grave encontrada",
  documento_pendente: "Documento obrigatório faltando ou divergente",
  tarja_falhou: "Dados pessoais não puderam ser protegidos",
  prazo_ia_excedido: "Trilha automática passou de 30 minutos",
  cliente_pediu: "Cliente pediu atendimento humano",
  tentativas_esgotadas: "Assistente não resolveu após 3 tentativas",
  tema_sensivel: "Tema sensível (jurídico, recurso ou reclamação)",
};

/** Deadline for a track, starting at `from`. */
export function slaFor(track: SlaTrack, from: Date = new Date()): Date {
  const ms = track === "auto" ? AUTO_SLA_MINUTES * 60_000 : HUMAN_SLA_DAYS * 86_400_000;
  return new Date(from.getTime() + ms);
}

export type DocumentOutcome = {
  confidence: number | null | undefined;
  redactionOk: boolean;
  issues: { severity: "alerta" | "erro"; message: string }[];
  missingRequired?: number;
  rejectedQuality?: boolean;
};

/** Decides if an AI document result must go to a person, and why. */
export function shouldSendToHuman(r: DocumentOutcome): { send: boolean; reason: string | null } {
  if (!r.redactionOk) return { send: true, reason: "tarja_falhou" };
  if (r.confidence == null || r.confidence < ABSTAIN_BELOW) return { send: true, reason: "baixa_confianca" };
  if ((r.missingRequired ?? 0) > 0 || r.rejectedQuality) return { send: true, reason: "documento_pendente" };
  if (r.issues.some((i) => i.severity === "erro")) return { send: true, reason: "inconsistencia_grave" };
  return { send: false, reason: null };
}

const SENSITIVE: { re: RegExp; area: ServiceArea }[] = [
  { re: /\b(advogad|process(o|ar) judicial|a[cç][aã]o judicial|liminar|mandado|recurso|impugna|jur[ií]dic|procon|danos? mora)/i, area: "juridico" },
  { re: /\b(reclama[cç]|den[uú]ncia|ouvidoria|insatisfeit|absurdo|descaso)/i, area: "atendimento" },
  { re: /\b(multa|autua[cç]|fiscaliza|imposto|tribut|iptu|itbi|taxa)/i, area: "fiscal" },
];
const ASK_HUMAN = /\b(atendente|humano|pessoa real|falar com (algu[eé]m|uma pessoa)|atendimento humano|operador|human agent|talk to (a )?(human|person))\b/i;

/** Detects the client asking for a person or raising a sensitive topic. */
export function detectChatEscalation(text: string): { reason: "cliente_pediu" | "tema_sensivel"; area: ServiceArea } | null {
  if (ASK_HUMAN.test(text)) return { reason: "cliente_pediu", area: sensitiveArea(text) ?? "atendimento" };
  const a = sensitiveArea(text);
  return a ? { reason: "tema_sensivel", area: a } : null;
}

function sensitiveArea(text: string): ServiceArea | null {
  return SENSITIVE.find((s) => s.re.test(text))?.area ?? null;
}

/** Hand-off after an AI reply: low confidence, model asked, or too many unresolved replies. */
export function shouldHandoffAfterReply(r: { confidence: number; modelEscalate: boolean; unresolvedCount: number }): string | null {
  if (r.modelEscalate) return "tema_sensivel";
  if (r.confidence < ABSTAIN_BELOW) return "baixa_confianca";
  if (r.unresolvedCount >= CHAT_MAX_UNRESOLVED) return "tentativas_esgotadas";
  return null;
}

export function pickArea(reason: string, hint?: ServiceArea | null): ServiceArea {
  if (hint) return hint;
  if (reason === "tarja_falhou" || reason === "baixa_confianca" || reason === "documento_pendente" || reason === "inconsistencia_grave" || reason === "prazo_ia_excedido") return "tecnico";
  return "atendimento";
}
