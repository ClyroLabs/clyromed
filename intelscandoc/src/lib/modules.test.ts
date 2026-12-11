import { describe, expect, it } from "vitest";
import { isTypeAllowed, typesFor, asModule } from "./modules";

describe("módulos", () => {
  it("GOV inclui registro de imóveis e documentos empresariais", () => {
    expect(typesFor("gov")).toContain("registro_imoveis");
    expect(typesFor("gov")).toContain("documentos_empresariais");
  });
  it("B2B2C tem os 5 processos de empresa", () => {
    expect(typesFor("b2b2c")).toEqual(["kyc_cadastro", "credito_imobiliario", "contrato_aditivo", "admissao", "cadastro_restaurante"]);
  });
  it("Caixa não está em nenhum módulo", () => {
    expect(isTypeAllowed("gov", "habitacional_caixa")).toBe(false);
    expect(isTypeAllowed("b2b2c", "habitacional_caixa")).toBe(false);
  });
  it("empresa não abre alvará e prefeitura não abre KYC", () => {
    expect(isTypeAllowed("b2b2c", "alvara_construcao")).toBe(false);
    expect(isTypeAllowed("gov", "kyc_cadastro")).toBe(false);
  });
  it("módulo desconhecido vira gov", () => expect(asModule(null)).toBe("gov"));
});
