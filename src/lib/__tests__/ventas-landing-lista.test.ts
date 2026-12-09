import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { FASE_LABELS, FASES, esFaseActiva, faseTrasLlamada, flujoDeMarca } from "../ventas/dominio";
import { calcularEmbudo } from "../ventas/metricas";
import { columnaDeFase, columnasTablero, fasesDestino, siguienteFase } from "../ventas/tablero";

describe("fase «Landing lista»", () => {
  test("solo existe en dinkbit y es activa", () => {
    expect(FASE_LABELS.landing_lista).toBe("Landing lista");
    expect(esFaseActiva("landing_lista")).toBe(true);
    expect(flujoDeMarca("dinkbit").fases).toContain("landing_lista");
    expect(flujoDeMarca("dinkbit").activas).toContain("landing_lista");
    expect(flujoDeMarca("hydrup").fases).not.toContain("landing_lista");
    expect(columnasTablero("hydrup").map((c) => c.id)).not.toContain("landing_lista");
    expect(fasesDestino("nuevo", "hydrup")).not.toContain("landing_lista");
  });

  test("tiene columna antes de Interesado y se puede elegir en «Mover a…»", () => {
    expect(columnasTablero("dinkbit").map((c) => c.id)).toEqual([
      "nuevo", "contactado", "volver_a_llamar", "landing_lista", "interesado", "revision_cliente", "propuesta", "cliente", "descartados",
    ]);
    expect(columnaDeFase("landing_lista", "dinkbit")).toBe("landing_lista");
    expect(fasesDestino("nuevo", "dinkbit")).toEqual(["contactado", "landing_lista", "interesado", "revision_cliente", "propuesta", "cliente"]);
    expect(fasesDestino("landing_lista", "dinkbit")).not.toContain("landing_lista");
  });

  test("«→» no pasa por ella, pero desde ella sigue a Interesado", () => {
    expect(siguienteFase("nuevo", "dinkbit")).toBe("contactado");
    expect(siguienteFase("contactado", "dinkbit")).toBe("interesado");
    expect(siguienteFase("landing_lista", "dinkbit")).toBe("interesado");
    expect(siguienteFase("landing_lista", "hydrup")).toBeNull();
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
    const sql = readFileSync("docs/sql/2026-12-09-revision-cliente-y-comentarios.sql", "utf8");
    const lista = sql.match(/check \(fase in \(([^)]+)\)\)/)![1];
    expect([...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...FASES].sort());
  });
});
