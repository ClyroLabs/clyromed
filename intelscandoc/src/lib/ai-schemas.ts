// Zod schemas enforced on every structured AI output (guide §8.4, gate G-08).
import { z } from "zod";

const conf = z.number().min(0).max(1);

export const ExtractionZ = z.object({
  status_documento: z.enum(["PROCESSADO_COM_SUCESSO", "REJEITADO_QUALIDADE_INSUFICIENTE", "PENDENCIA_IDENTIFICADA"]),
  motivo_rejeicao: z.string().nullable(),
  solucao_sugerida: z.string().nullable(),
  dados_extraidos: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  analise_de_conformidade: z.object({
    carimbos_detectados: z.boolean(),
    assinatura_presente: z.boolean(),
    divergencias_identificadas: z.array(z.string()),
    parecer_preliminar_automatico: z.string(),
  }),
  acoes_recomendadas: z.array(z.string()),
  doc_type_detected: z.string(),
  summary: z.string(),
  confidence: conf,
  fields: z.array(z.object({ name: z.string(), value: z.string(), confidence: conf })),
  metrics: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  issues: z.array(z.object({ severity: z.enum(["alerta", "erro"]), message: z.string() })),
});

export const ParecerZ = z.object({ parecer: z.string().min(1).max(4000) });

export const PavtZ = z.object({
  enquadramento: z.enum(["licenciamento_direto", "notificacao_inconformidade", "reurb_s", "reurb_e", "inviavel"]),
  justificativa: z.string().min(1),
  restricoes: z.array(z.string()),
  recomendacoes: z.array(z.string()),
});

export const InspectZ = z.object({
  tipo_documento: z.string(),
  resumo: z.string(),
  confianca: conf,
  inconsistencias: z.array(z.object({ descricao: z.string(), trecho: z.string().nullable(), gravidade: z.enum(["alta", "media", "baixa"]) })),
  itens_para_validacao: z.array(z.object({ item: z.string(), motivo: z.string(), como_validar: z.string() })),
});
