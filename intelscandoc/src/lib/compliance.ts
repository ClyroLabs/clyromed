export type Metrics = {
  area_terreno?: number | null;
  area_construida?: number | null;
  area_projecao?: number | null;
  recuo_frontal?: number | null;
  recuo_lateral?: number | null;
  recuo_fundo?: number | null;
  altura?: number | null;
  uso?: string | null;
};

export type ZoneRule = {
  zone_code: string;
  to_max: number | null;
  ca_max: number | null;
  recuo_frontal: number | null;
  recuo_lateral: number | null;
  recuo_fundo: number | null;
  gabarito_max: number | null;
  usos: string[];
};

export type CheckStatus = "ok" | "alerta" | "erro";
export type CheckItem = { item: string; expected: string; found: string; status: CheckStatus; source: string };

const fmt = (n: number, d = 2) => n.toLocaleString("pt-BR", { maximumFractionDigits: d });

function maxCheck(label: string, value: number | null | undefined, max: number | null, unit = ""): CheckItem | null {
  if (max == null) return null;
  if (value == null || Number.isNaN(value))
    return { item: label, expected: `≤ ${fmt(max)}${unit}`, found: "Não identificado", status: "alerta", source: "regra" };
  return { item: label, expected: `≤ ${fmt(max)}${unit}`, found: `${fmt(value)}${unit}`, status: value <= max ? "ok" : "erro", source: "regra" };
}

function minCheck(label: string, value: number | null | undefined, min: number | null): CheckItem | null {
  if (min == null) return null;
  if (value == null || Number.isNaN(value))
    return { item: label, expected: `≥ ${fmt(min)} m`, found: "Não identificado", status: "alerta", source: "regra" };
  return { item: label, expected: `≥ ${fmt(min)} m`, found: `${fmt(value)} m`, status: value >= min ? "ok" : "erro", source: "regra" };
}

export function computeIndices(m: Metrics) {
  const t = m.area_terreno ?? null;
  const to = t && m.area_projecao != null ? m.area_projecao / t : null;
  const ca = t && m.area_construida != null ? m.area_construida / t : null;
  return { to, ca };
}

export function evaluateCompliance(m: Metrics, rule: ZoneRule | null): CheckItem[] {
  if (!rule)
    return [{ item: "Zoneamento do lote", expected: "Zona identificada", found: "Zona não definida", status: "alerta", source: "gis" }];
  const { to, ca } = computeIndices(m);
  const items: (CheckItem | null)[] = [
    maxCheck("Taxa de ocupação (TO)", to, rule.to_max),
    maxCheck("Coeficiente de aproveitamento (CA)", ca, rule.ca_max),
    minCheck("Recuo frontal", m.recuo_frontal, rule.recuo_frontal),
    minCheck("Recuo lateral", m.recuo_lateral, rule.recuo_lateral),
    minCheck("Recuo de fundo", m.recuo_fundo, rule.recuo_fundo),
    maxCheck("Gabarito (altura)", m.altura, rule.gabarito_max, " m"),
  ];
  if (rule.usos.length) {
    const uso = (m.uso ?? "").toLowerCase();
    items.push({
      item: "Uso do solo",
      expected: rule.usos.join(", "),
      found: uso || "Não identificado",
      status: !uso ? "alerta" : rule.usos.includes(uso) ? "ok" : "erro",
      source: "regra",
    });
  }
  return items.filter((x): x is CheckItem => x !== null);
}

export const REQUIRED_DOCS: Record<string, string[]> = {
  alvara_construcao: ["matricula", "art_rrt", "planta", "memorial"],
  habite_se: ["matricula", "art_rrt", "certidao"],
  reurb: ["matricula", "planta", "certidao"],
  habitacional_caixa: ["matricula", "art_rrt", "planta", "certidao", "memorial"],
  registro_imoveis: ["matricula", "escritura", "itbi", "certidao"],
  documentos_empresariais: ["contrato_social", "cnpj", "certidao", "procuracao"],
  kyc_cadastro: ["rg_cnh", "cpf", "comprovante_residencia", "selfie"],
  credito_imobiliario: ["rg_cnh", "comprovante_renda", "matricula", "comprovante_residencia"],
  contrato_aditivo: ["contrato", "rg_cnh", "procuracao"],
  admissao: ["rg_cnh", "cpf", "ctps", "comprovante_residencia", "aso"],
  cadastro_restaurante: ["cnpj", "contrato_social", "alvara_sanitario", "cardapio"],
};

export const DOC_LABEL: Record<string, string> = {
  matricula: "Matrícula (RI)",
  art_rrt: "ART / RRT",
  memorial: "Memorial descritivo",
  certidao: "Certidão negativa",
  planta: "Planta técnica",
  escritura: "Escritura",
  itbi: "Guia ITBI",
  contrato_social: "Contrato social",
  cnpj: "Cartão CNPJ",
  procuracao: "Procuração",
  rg_cnh: "RG / CNH",
  cpf: "CPF",
  comprovante_residencia: "Comprovante de residência",
  selfie: "Selfie",
  comprovante_renda: "Comprovante de renda",
  contrato: "Contrato / aditivo",
  ctps: "Carteira de trabalho",
  aso: "Atestado de saúde ocupacional",
  alvara_sanitario: "Alvará sanitário",
  cardapio: "Cardápio",
  outro: "Outro",
};

export function missingDocs(type: string, present: string[]): string[] {
  return (REQUIRED_DOCS[type] ?? []).filter((d) => !present.includes(d));
}

export function isExpired(dateIso: string | null | undefined, now: Date = new Date()): boolean {
  if (!dateIso) return false;
  const d = new Date(dateIso);
  return !Number.isNaN(d.getTime()) && d.getTime() < now.getTime();
}
