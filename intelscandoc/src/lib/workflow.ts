export type ProcessStatus = "triagem" | "analise" | "exigencias" | "deferido" | "indeferido" | "emitido";
export type ProcessType =
  | "alvara_construcao" | "habite_se" | "reurb" | "habitacional_caixa"
  | "registro_imoveis" | "documentos_empresariais"
  | "kyc_cadastro" | "credito_imobiliario" | "contrato_aditivo" | "admissao" | "cadastro_restaurante";

export const STATUS_LABEL: Record<ProcessStatus, string> = {
  triagem: "Triagem",
  analise: "Análise técnica",
  exigencias: "Exigências",
  deferido: "Deferido",
  indeferido: "Indeferido",
  emitido: "Emitido",
};

/** Status labels used by the B2B2C module (same underlying workflow). */
export const STATUS_LABEL_B2B2C: Record<ProcessStatus, string> = {
  triagem: "Triagem",
  analise: "Análise",
  exigencias: "Exigências",
  deferido: "Aprovado",
  indeferido: "Reprovado",
  emitido: "Concluído",
};

export const STATUS_ORDER: ProcessStatus[] = ["triagem", "analise", "exigencias", "deferido", "emitido", "indeferido"];

export const TYPE_LABEL: Record<ProcessType, string> = {
  alvara_construcao: "Alvará de Construção",
  habite_se: "Habite-se",
  reurb: "Regularização (REURB)",
  habitacional_caixa: "Habitacional Caixa (descontinuado)",
  registro_imoveis: "Registro de Imóveis",
  documentos_empresariais: "Documentos Empresariais",
  kyc_cadastro: "Abertura de conta / KYC",
  credito_imobiliario: "Financiamento / Crédito imobiliário",
  contrato_aditivo: "Contratos e aditivos",
  admissao: "Admissão de funcionários",
  cadastro_restaurante: "Cadastramento de restaurante",
};

const TRANSITIONS: Record<ProcessStatus, ProcessStatus[]> = {
  triagem: ["analise", "exigencias", "indeferido"],
  analise: ["exigencias", "deferido", "indeferido"],
  exigencias: ["analise"],
  deferido: ["emitido"],
  indeferido: [],
  emitido: [],
};

export function nextStatuses(from: ProcessStatus): ProcessStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: ProcessStatus, to: ProcessStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export type SlaState = "ok" | "atencao" | "vencido" | "sem_prazo";

export function slaInfo(deadline: string | null, startedAt: string, now: Date = new Date()) {
  if (!deadline) return { state: "sem_prazo" as SlaState, daysLeft: null, elapsedDays: daysBetween(new Date(startedAt), now), totalDays: null };
  const d = new Date(deadline);
  const s = new Date(startedAt);
  const totalDays = Math.max(1, Math.round((d.getTime() - s.getTime()) / 86400000));
  const msLeft = d.getTime() - now.getTime();
  const daysLeft = Math.ceil(msLeft / 86400000);
  const elapsedDays = daysBetween(s, now);
  let state: SlaState = "ok";
  if (msLeft < 0) state = "vencido";
  else if (daysLeft <= Math.max(1, Math.ceil(totalDays * 0.2))) state = "atencao";
  return { state, daysLeft, elapsedDays, totalDays };
}

function daysBetween(a: Date, b: Date) {
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 86400000));
}
