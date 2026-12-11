import { describe, expect, it } from "vitest";
import { profileIdentification, workspaceLabel } from "./session";

describe("profile identification", () => {
  it("uses the saved profile name without dropping surnames", () => {
    expect(profileIdentification("  Bruno   Antognioni  ", "conta@example.test")).toEqual({ name: "Bruno Antognioni", greetingName: "Bruno Antognioni" });
  });
  it("does not treat an email as a person's name", () => {
    expect(profileIdentification("  ", "conta@example.test")).toEqual({ name: "conta@example.test", greetingName: null });
  });
  it("handles an absent profile and email", () => {
    expect(profileIdentification(null, "")).toEqual({ name: "Minha conta", greetingName: null });
  });
  it("preserves actual organization names", () => {
    expect(workspaceLabel("Organização Real")).toBe("Organização Real");
  });
});