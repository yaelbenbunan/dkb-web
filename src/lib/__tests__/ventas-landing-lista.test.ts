import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { EMBUDO_WEB_GRATIS, FASE_LABELS, FASES, esFaseActiva, faseTrasLlamada, flujoDeMarca } from "../ventas/dominio";
import { calcularEmbudo } from "../ventas/metricas";
import { columnaDeFase, columnasTablero, fasesDestino, siguienteFase } from "../ventas/tablero";

describe("fase «Landing lista»", () => {
  test("ahora se llama «Propuesta lista» y solo existe en el embudo «Web gratis»", () => {
    expect(FASE_LABELS.landing_lista).toBe("Propuesta lista");
    expect(esFaseActiva("landing_lista")).toBe(true);
    expect(flujoDeMarca(EMBUDO_WEB_GRATIS).fases).toContain("landing_lista");
    expect(flujoDeMarca("dinkbit").fases).not.toContain("landing_lista");
    expect(flujoDeMarca("hydrup").fases).not.toContain("landing_lista");
    expect(columnasTablero("hydrup").map((c) => c.id)).not.toContain("landing_lista");
  });

  test("en «Web gratis» va entre «Cita agendada» y «Presentación hecha»", () => {
    expect(columnaDeFase("landing_lista", EMBUDO_WEB_GRATIS)).toBe("landing_lista");
    expect(siguienteFase("cita_agendada", EMBUDO_WEB_GRATIS)).toBe("landing_lista");
    expect(siguienteFase("landing_lista", EMBUDO_WEB_GRATIS)).toBe("revision_cliente");
    expect(fasesDestino("landing_lista", EMBUDO_WEB_GRATIS)).not.toContain("landing_lista");
  });

  test("llamadas: solo avanza si hay interés", () => {
    expect(faseTrasLlamada("landing_lista", "no_contesta")).toBe("landing_lista");
    expect(faseTrasLlamada("landing_lista", "interesado")).toBe("interesado");
    expect(faseTrasLlamada("landing_lista", "no_interesa")).toBe("no_interesa");
  });

  test("tener la landing lista no cuenta como contactado", () => {
    const e = calcularEmbudo([{ id: "a", fase: "landing_lista" }], [], "dinkbit");
    expect(e.total).toBe(1);
    expect(e.porFase.landing_lista).toBe(1);
    expect(e.alcanzaron.contactado).toBe(0);
  });

  test("el SQL más reciente admite exactamente las mismas fases que el código", () => {
    const sql = readFileSync("docs/sql/2026-12-09-embudo-web-gratis.sql", "utf8");
    const lista = sql.match(/check \(fase in \(([^)]+)\)\)/)![1];
    expect([...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...FASES].sort());
  });
});
