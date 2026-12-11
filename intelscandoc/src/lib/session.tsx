import { createContext, useContext } from "react";

import type { AppModule } from "./modules";

export type AppRole =
  | "requerente" | "rt" | "analista" | "cartorio" | "admin" | "caixa"
  | "gestor_empresa" | "operador_empresa" | "cliente_pf" | "cliente_pj"
  | "tecnico" | "juridico" | "fiscal" | "atendimento";

export const ROLE_LABEL: Record<AppRole, string> = {
  requerente: "Requerente / Cidadão",
  rt: "Engenheiro / Arquiteto (RT)",
  analista: "Analista / Fiscal",
  cartorio: "Cartório / Notário",
  admin: "Administrador",
  caixa: "Caixa Gov (descontinuado)",
  gestor_empresa: "Gestor da empresa",
  operador_empresa: "Operador da empresa",
  cliente_pf: "Cliente pessoa física",
  cliente_pj: "Cliente pessoa jurídica",
  tecnico: "Corpo técnico",
  juridico: "Jurídico",
  fiscal: "Fiscal",
  atendimento: "Analista de atendimento",
};

export type SessionCtx = {
  userId: string;
  email: string;
  name: string;
  greetingName: string | null;
  tenantName: string;
  tenantId: string;
  module: AppModule;
  roles: AppRole[];
  has: (...r: AppRole[]) => boolean;
  isStaff: boolean;
};

export function profileIdentification(fullName: string | null | undefined, email: string) {
  const greetingName = fullName?.trim().replace(/\s+/g, " ") || null;
  return { name: greetingName ?? (email.trim() || "Minha conta"), greetingName };
}

export function workspaceLabel(tenantName: string | null | undefined) {
  const name = tenantName?.trim();
  return !name || name.toLocaleLowerCase("pt-BR") === "prefeitura municipal de demonstração"
    ? "Gestão inteligente de processos e documentos"
    : name;
}

export const SessionContext = createContext<SessionCtx | null>(null);

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession fora do layout autenticado");
  return s;
}
