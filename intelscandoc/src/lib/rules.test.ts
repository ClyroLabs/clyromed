import { describe, expect, it } from "vitest";
import { evaluateCompliance, missingDocs, isExpired, type ZoneRule } from "./compliance";
import { canTransition, slaInfo } from "./workflow";

const zr1: ZoneRule = { zone_code: "ZR-1", to_max: 0.5, ca_max: 1, recuo_frontal: 4, recuo_lateral: 1.5, recuo_fundo: 3, gabarito_max: 9, usos: ["residencial"] };

describe("conformidade", () => {
  it("TO acima do limite gera erro", () => {
    const items = evaluateCompliance({ area_terreno: 300, area_projecao: 180 }, zr1);
    expect(items.find((i) => i.item.startsWith("Taxa"))?.status).toBe("erro");
  });
  it("recuo frontal igual ao mínimo é ok", () => {
    const items = evaluateCompliance({ recuo_frontal: 4 }, zr1);
    expect(items.find((i) => i.item === "Recuo frontal")?.status).toBe("ok");
  });
  it("dado ausente gera alerta", () => {
    const items = evaluateCompliance({}, zr1);
    expect(items.find((i) => i.item === "Gabarito (altura)")?.status).toBe("alerta");
  });
  it("uso não permitido gera erro", () => {
    const items = evaluateCompliance({ uso: "comercial" }, zr1);
    expect(items.find((i) => i.item === "Uso do solo")?.status).toBe("erro");
  });
  it("lista documentos faltantes do alvará", () => {
    expect(missingDocs("alvara_construcao", ["matricula", "planta"])).toEqual(["art_rrt", "memorial"]);
  });
  it("certidão vencida", () => {
    expect(isExpired("2020-01-01", new Date("2026-10-15"))).toBe(true);
  });
});

describe("fluxo e SLA", () => {
  it("exigências só volta para análise", () => {
    expect(canTransition("exigencias", "analise")).toBe(true);
    expect(canTransition("exigencias", "deferido")).toBe(false);
  });
  it("alvará só é emitido após deferimento", () => {
    expect(canTransition("analise", "emitido")).toBe(false);
    expect(canTransition("deferido", "emitido")).toBe(true);
  });
  it("prazo de 10 dias com 7 dias passados restam 3", () => {
    const s = slaInfo("2026-10-11T00:00:00Z", "2026-10-01T00:00:00Z", new Date("2026-10-08T00:00:00Z"));
    expect(s.daysLeft).toBe(3);
    expect(s.state).toBe("ok");
  });
  it("prazo vencido", () => {
    expect(slaInfo("2026-10-01T00:00:00Z", "2026-09-20T00:00:00Z", new Date("2026-10-02T00:00:00Z")).state).toBe("vencido");
  });
});
