import { describe, expect, it } from "vitest";
import { canTransition } from "./workflow";

describe("FSM de status (espelhada no trigger do banco)", () => {
  it("não pula da triagem para deferido", () => expect(canTransition("triagem", "deferido")).toBe(false));
  it("não emite sem deferir", () => expect(canTransition("analise", "emitido")).toBe(false));
  it("indeferido é final", () => expect(canTransition("indeferido", "analise")).toBe(false));
  it("caminho válido triagem → análise → deferido → emitido", () => {
    expect(canTransition("triagem", "analise")).toBe(true);
    expect(canTransition("analise", "deferido")).toBe(true);
    expect(canTransition("deferido", "emitido")).toBe(true);
  });
});
