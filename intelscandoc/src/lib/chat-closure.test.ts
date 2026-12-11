import { describe, expect, it } from "vitest";
import { closureReasonSchema } from "./chat-closure";

describe("encerramento de atendimento", () => {
  it("exige motivo não vazio", () => {
    expect(closureReasonSchema.safeParse("   ").success).toBe(false);
    expect(closureReasonSchema.parse("  Pendência esclarecida pelo jurídico.  ")).toBe("Pendência esclarecida pelo jurídico.");
  });
});