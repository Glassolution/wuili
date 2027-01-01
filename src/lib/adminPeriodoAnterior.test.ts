import { describe, expect, it } from "vitest";
import { estaNoPeriodoAnterior, periodoAnterior } from "./adminPeriodoAnterior";

// 31/12/2026, 20h15 em Belém.
const agora = new Date("2026-12-31T23:15:00Z");

describe("periodoAnterior", () => {
  it("compara hoje com ontem até a mesma hora", () => {
    const ontem = periodoAnterior("day", agora);
    expect(ontem).toMatchObject({ de: "2026-12-30", a: "2026-12-30", rotulo: "ontem até esta hora" });
    expect(estaNoPeriodoAnterior("2026-12-30T23:14:00Z", ontem)).toBe(true);
    expect(estaNoPeriodoAnterior("2026-12-30T23:16:00Z", ontem)).toBe(false);
    // 23h30 do dia 29 em Belém já é dia 30 em UTC.
    expect(estaNoPeriodoAnterior("2026-12-30T02:30:00Z", ontem)).toBe(false);
  });

  it("depois das 21h, quando em UTC já é outro dia, continua no dia de Belém", () => {
    expect(periodoAnterior("day", new Date("2027-01-01T01:00:00Z"))).toMatchObject({ de: "2026-12-30", a: "2026-12-30" });
  });

  it("usa os 7 dias logo antes da semana", () => {
    expect(periodoAnterior("week", agora)).toMatchObject({ de: "2026-12-18", a: "2026-12-24" });
  });

  it("para no último dia quando o mês anterior é mais curto", () => {
    const novembro = periodoAnterior("month", agora);
    expect(novembro).toMatchObject({ de: "2026-11-01", a: "2026-11-30" });
    expect(novembro.ate.toISOString()).toBe("2026-11-30T23:15:00.000Z");
  });

  it("vira o ano em janeiro", () => {
    expect(periodoAnterior("month", new Date("2027-01-10T15:00:00Z"))).toMatchObject({ de: "2026-12-01", a: "2026-12-10" });
  });

  it("usa um intervalo do mesmo tamanho nas datas escolhidas", () => {
    expect(periodoAnterior({ from: "2026-12-10", to: "2026-12-14" }, agora)).toMatchObject({
      de: "2026-12-05", a: "2026-12-09", rotulo: "05/12 a 09/12",
    });
  });
});
