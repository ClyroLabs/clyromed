import { describe, expect, it } from "vitest";
import { allowedIdentityMethods, canRegisterPasskey, isValidCpf, livenessDecision, nextSecurityStep, parseIcpCommonName } from "./security-rules";

const base = { identity: { method: "govbr", cpf: "52998224725", full_name: "A", level: "prata", cert_valid_to: null }, liveness: "aprovado" as const, passkeys: 1, session_ok: true };

describe("verificação obrigatória para todos", () => {
  it("sem identidade digital exige identidade", () => expect(nextSecurityStep({ ...base, identity: null })).toBe("identity"));
  it("sem selfie exige prova de vida", () => expect(nextSecurityStep({ ...base, liveness: null })).toBe("liveness"));
  it("selfie em revisão bloqueia", () => expect(nextSecurityStep({ ...base, liveness: "pendente" })).toBe("liveness_pending"));
  it("sem aparelho exige biometria", () => expect(nextSecurityStep({ ...base, passkeys: 0 })).toBe("passkey"));
  it("cada login exige biometria", () => expect(nextSecurityStep({ ...base, session_ok: false })).toBe("session"));
  it("tudo ok libera", () => expect(nextSecurityStep(base)).toBe("done"));
});

describe("método de identidade por perfil", () => {
  it("cidadão pode gov.br ou certificado", () => expect(allowedIdentityMethods(["requerente"])).toEqual(["govbr", "icp"]));
  it("RT exige certificado", () => expect(allowedIdentityMethods(["requerente", "rt"])).toEqual(["icp"]));
  it("analista exige certificado", () => expect(allowedIdentityMethods(["analista"])).toEqual(["icp"]));
});

describe("prova de vida", () => {
  it("0.8 aprova", () => expect(livenessDecision(0.8)).toBe("aprovado"));
  it("0.6 vai para revisão", () => expect(livenessDecision(0.6)).toBe("pendente"));
  it("0.4 reprova", () => expect(livenessDecision(0.4)).toBe("reprovado"));
});

describe("recuperação de aparelho", () => {
  const now = new Date("2026-01-01T12:00:00Z");
  it("bloqueia novo aparelho sem verificação", () => expect(canRegisterPasskey({ passkeys: 1, sessionOk: false, identityAt: null, livenessApprovedAt: null, now })).toBe(false));
  it("permite com identidade e selfie nos últimos 15 min", () =>
    expect(canRegisterPasskey({ passkeys: 1, sessionOk: false, identityAt: new Date("2026-01-01T11:50:00Z"), livenessApprovedAt: new Date("2026-01-01T11:55:00Z"), now })).toBe(true));
  it("bloqueia se a verificação tem mais de 15 min", () =>
    expect(canRegisterPasskey({ passkeys: 1, sessionOk: false, identityAt: new Date("2026-01-01T11:40:00Z"), livenessApprovedAt: new Date("2026-01-01T11:55:00Z"), now })).toBe(false));
});

describe("CPF e certificado", () => {
  it("CPF válido", () => expect(isValidCpf("529.982.247-25")).toBe(true));
  it("CPF inválido", () => expect(isValidCpf("111.111.111-11")).toBe(false));
  it("lê CN ICP-Brasil", () => expect(parseIcpCommonName("MARIA SILVA:52998224725")).toEqual({ name: "MARIA SILVA", cpf: "52998224725" }));
});
