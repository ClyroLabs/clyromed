import type { ProcessType } from "./workflow";
import type { AppRole } from "./session";

export type AppModule = "gov" | "b2b2c";

export const MODULE_LABEL: Record<AppModule, string> = { gov: "GOV / B2G", b2b2c: "B2B2C — Empresas" };

export const MODULE_TYPES: Record<AppModule, ProcessType[]> = {
  gov: ["alvara_construcao", "habite_se", "reurb", "registro_imoveis", "documentos_empresariais"],
  b2b2c: ["kyc_cadastro", "credito_imobiliario", "contrato_aditivo", "admissao", "cadastro_restaurante"],
};

export const MODULE_ROLES: Record<AppModule, AppRole[]> = {
  gov: ["requerente", "rt", "analista", "cartorio", "tecnico", "juridico", "fiscal", "atendimento", "admin"],
  b2b2c: ["gestor_empresa", "operador_empresa", "cliente_pf", "cliente_pj", "tecnico", "juridico", "fiscal", "atendimento", "admin"],
};

/** Roles that can open new processes, per module. */
export const MODULE_OPENERS: Record<AppModule, AppRole[]> = {
  gov: ["requerente", "rt", "admin"],
  b2b2c: ["cliente_pf", "cliente_pj", "operador_empresa", "gestor_empresa", "admin"],
};

export function typesFor(m: AppModule): ProcessType[] {
  return MODULE_TYPES[m];
}

export function isTypeAllowed(m: AppModule, t: string): boolean {
  return (MODULE_TYPES[m] as string[]).includes(t);
}

export function asModule(v: unknown): AppModule {
  return v === "b2b2c" ? "b2b2c" : "gov";
}
