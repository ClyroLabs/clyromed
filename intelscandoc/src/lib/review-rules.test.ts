import { describe, expect, it } from "vitest";
import { detectChatEscalation, pickArea, shouldHandoffAfterReply, shouldSendToHuman, slaFor } from "./review-rules";

const ok = { confidence: 0.9, redactionOk: true, issues: [] as { severity: "alerta" | "erro"; message: string }[] };

describe("SLA", () => {
  it("automated track is 30 minutes", () => {
    expect(slaFor("auto", new Date(0)).getTime()).toBe(30 * 60_000);
  });
  it("human review track is 3 days", () => {
    expect(slaFor("humano", new Date(0)).getTime()).toBe(3 * 86_400_000);
  });
});

describe("send to human review", () => {
  it("clean result stays automated", () => expect(shouldSendToHuman(ok).send).toBe(false));
  it("confidence below 60% goes to a person", () => expect(shouldSendToHuman({ ...ok, confidence: 0.59 }).reason).toBe("baixa_confianca"));
  it("high severity inconsistency goes to a person", () => expect(shouldSendToHuman({ ...ok, issues: [{ severity: "erro", message: "x" }] }).reason).toBe("inconsistencia_grave"));
  it("missing required document goes to a person", () => expect(shouldSendToHuman({ ...ok, missingRequired: 1 }).reason).toBe("documento_pendente"));
  it("failed redaction goes to a person", () => expect(shouldSendToHuman({ ...ok, redactionOk: false }).reason).toBe("tarja_falhou"));
  it("document issues route to technical team", () => expect(pickArea("inconsistencia_grave")).toBe("tecnico"));
});

describe("assistant hand-off", () => {
  it("client asking for a person", () => expect(detectChatEscalation("Quero falar com um atendente")?.reason).toBe("cliente_pediu"));
  it("legal topic goes to legal team", () => expect(detectChatEscalation("Vou entrar com recurso contra o indeferimento")).toEqual({ reason: "tema_sensivel", area: "juridico" }));
  it("complaint goes to service team", () => expect(detectChatEscalation("Quero registrar uma reclamação")?.area).toBe("atendimento"));
  it("ordinary question stays with the assistant", () => expect(detectChatEscalation("Quais documentos preciso para o habite-se?")).toBeNull());
  it("low confidence reply hands off", () => expect(shouldHandoffAfterReply({ confidence: 0.4, modelEscalate: false, unresolvedCount: 0 })).toBe("baixa_confianca"));
  it("third unresolved reply hands off", () => expect(shouldHandoffAfterReply({ confidence: 0.9, modelEscalate: false, unresolvedCount: 3 })).toBe("tentativas_esgotadas"));
  it("two unresolved replies keep the assistant", () => expect(shouldHandoffAfterReply({ confidence: 0.9, modelEscalate: false, unresolvedCount: 2 })).toBeNull());
});
