// Regras de verificação forte de identidade (puras, testáveis, usadas no cliente e no servidor).
import type { AppRole } from "./session";

export const MFA_SESSION_HOURS = 12;
export const RECOVERY_WINDOW_MINUTES = 15;
export const LIVENESS_APPROVE_SCORE = 0.8;
export const LIVENESS_REJECT_SCORE = 0.5;

export type SecurityStatus = {
  identity: { method: string; cpf: string; full_name: string; level: string | null; cert_valid_to: string | null } | null;
  liveness: "aprovado" | "pendente" | "reprovado" | null;
  passkeys: number;
  session_ok: boolean;
};

export type SecurityStep = "identity" | "liveness" | "liveness_pending" | "passkey" | "session" | "done";

/** Próxima etapa obrigatória para o usuário. Todos os perfis exigem todas as etapas. */
export function nextSecurityStep(s: SecurityStatus): SecurityStep {
  if (!s.identity) return "identity";
  if (!s.liveness || s.liveness === "reprovado") return "liveness";
  if (s.liveness === "pendente") return "liveness_pending";
  if (s.passkeys < 1) return "passkey";
  if (!s.session_ok) return "session";
  return "done";
}

/** Perfis profissionais/servidores precisam de certificado ICP-Brasil; cidadão usa gov.br ou certificado. */
export function allowedIdentityMethods(roles: AppRole[]): Array<"govbr" | "icp"> {
  const professional = roles.some((r) => r !== "requerente");
  return professional ? ["icp"] : ["govbr", "icp"];
}

export function livenessDecision(score: number): "aprovado" | "pendente" | "reprovado" {
  if (score >= LIVENESS_APPROVE_SCORE) return "aprovado";
  if (score < LIVENESS_REJECT_SCORE) return "reprovado";
  return "pendente";
}

export function onlyDigits(s: string) {
  return s.replace(/\D/g, "");
}

export function isValidCpf(raw: string): boolean {
  const c = onlyDigits(raw);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * (len + 1 - i);
    const d = ((sum * 10) % 11) % 10;
    if (d !== Number(c[len])) return false;
  }
  return true;
}

/** Pode cadastrar novo aparelho? Primeiro aparelho, sessão já verificada, ou recuperação recente (identidade + selfie). */
export function canRegisterPasskey(p: {
  passkeys: number;
  sessionOk: boolean;
  identityAt: Date | null;
  livenessApprovedAt: Date | null;
  now?: Date;
}): boolean {
  if (p.passkeys === 0 || p.sessionOk) return true;
  const now = p.now ?? new Date();
  const win = RECOVERY_WINDOW_MINUTES * 60_000;
  return !!p.identityAt && !!p.livenessApprovedAt && now.getTime() - p.identityAt.getTime() <= win && now.getTime() - p.livenessApprovedAt.getTime() <= win;
}

/** ICP-Brasil e-CPF: CN no formato "NOME DO TITULAR:12345678901". */
export function parseIcpCommonName(cn: string): { name: string; cpf: string | null } {
  const m = cn.match(/^(.*?):(\d{11}|\d{14})$/);
  if (!m) return { name: cn.trim(), cpf: null };
  return { name: (m[1] ?? "").trim(), cpf: m[2] ?? null };
}
