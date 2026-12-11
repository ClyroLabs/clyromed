import { describe, expect, it } from "vitest";
import { retrieve } from "./knowledge";

describe("assistant knowledge", () => {
  it("finds the KYC documents in the business module", () => {
    expect(retrieve("documentos para abertura de conta KYC", "b2b2c").some((c) => c.id === "tipo-kyc_cadastro")).toBe(true);
  });
  it("never returns business processes to a government tenant", () => {
    expect(retrieve("kyc conta", "gov").some((c) => c.id === "tipo-kyc_cadastro")).toBe(false);
  });
});
