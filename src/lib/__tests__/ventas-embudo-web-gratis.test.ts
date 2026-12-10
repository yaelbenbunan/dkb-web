import { describe, expect, test } from "vitest";
import { claveFlujo, EMBUDO_WEB_GRATIS, esLeadWebGratis, esFaseDescarte, esFaseActiva, etiquetaFase, conFormulario, FASE_LABELS, flujoDeMarca } from "../ventas/dominio";
import { columnasTablero, fasesDestino, siguienteFase } from "../ventas/tablero";
import { readFileSync } from "node:fs";
import { FASES } from "../ventas/dominio";

const lead = (c: Record<string, unknown> = {}) => ({ origen_detalle: null, extra: null, ...c });

describe("qué lead es de «Web gratis»", () => {
  test("por origen_detalle o por el origen del formulario", () => {
    expect(esLeadWebGratis(lead({ origen_detalle: "web-gratis" }))).toBe(true);
    expect(esLeadWebGratis(lead({ extra: { requisitos_web: { origen: "web-gratis", negocio: "x" } } }))).toBe(true);
    expect(esLeadWebGratis(lead({ extra: { requisitos_web: { origen: "tu-web-gratis" } } }))).toBe(false);
    expect(esLeadWebGratis(lead({ origen_detalle: "kit-digital" }))).toBe(false);
    expect(esLeadWebGratis(lead())).toBe(false);
  });
  test("la clave del flujo: solo dinkbit tiene el embudo propio", () => {
    expect(claveFlujo("dinkbit", lead({ origen_detalle: "web-gratis" }))).toBe(EMBUDO_WEB_GRATIS);
    expect(claveFlujo("dinkbit", lead())).toBe("dinkbit");
    expect(claveFlujo("hydrup", lead({ origen_detalle: "web-gratis" }))).toBe("hydrup");
  });
});

describe("embudo «Web gratis»", () => {
  test("fases, nombres y camino", () => {
    const f = flujoDeMarca(EMBUDO_WEB_GRATIS);
    expect(f.camino).toEqual(["nuevo", "cita_agendada", "landing_lista", "revision_cliente", "propuesta", "cliente"]);
    expect(f.activas).toEqual(["nuevo", "cita_agendada", "landing_lista", "revision_cliente", "propuesta"]);
    expect(f.fases).toEqual(["nuevo", "cita_agendada", "landing_lista", "revision_cliente", "propuesta", "cliente", "rechazado"]);
    expect(etiquetaFase("propuesta", EMBUDO_WEB_GRATIS)).toBe("Presupuesto enviado");
    expect(etiquetaFase("propuesta", "dinkbit")).toBe("Propuesta enviada");
    expect(etiquetaFase("nuevo", EMBUDO_WEB_GRATIS)).toBe("Nuevo");
    expect(["propuesta", "cliente", "rechazado"].map((f) => conFormulario(f as never, EMBUDO_WEB_GRATIS))).toEqual([true, true, true]);
    expect(conFormulario("revision_cliente", EMBUDO_WEB_GRATIS)).toBe(false);
    expect(conFormulario("propuesta", "dinkbit")).toBe(false);
    expect(f.conMuestras).toBe(false);
    expect(FASE_LABELS.cita_agendada).toBe("Cita agendada");
    expect(FASE_LABELS.landing_lista).toBe("Propuesta lista");
    expect(FASE_LABELS.revision_cliente).toBe("Presentación hecha");
    expect(FASE_LABELS.rechazado).toBe("Rechazado");
    expect(esFaseDescarte("rechazado")).toBe(true);
    expect(esFaseActiva("cita_agendada")).toBe(true);
  });
  test("tablero: columnas y «→»", () => {
    expect(columnasTablero(EMBUDO_WEB_GRATIS).map((c) => c.id)).toEqual(["nuevo", "cita_agendada", "landing_lista", "revision_cliente", "propuesta", "cliente", "descartados"]);
    expect(columnasTablero(EMBUDO_WEB_GRATIS).find((c) => c.id === "propuesta")?.titulo).toBe("Presupuesto enviado");
    expect(columnasTablero(EMBUDO_WEB_GRATIS).find((c) => c.id === "descartados")?.fases).toEqual(["rechazado"]);
    expect(siguienteFase("nuevo", EMBUDO_WEB_GRATIS)).toBe("cita_agendada");
    expect(siguienteFase("revision_cliente", EMBUDO_WEB_GRATIS)).toBe("propuesta");
    expect(siguienteFase("propuesta", EMBUDO_WEB_GRATIS)).toBe("cliente");
    expect(fasesDestino("nuevo", EMBUDO_WEB_GRATIS)).toEqual(["cita_agendada", "landing_lista", "revision_cliente", "propuesta", "cliente", "rechazado"]);
  });
  test("el tablero normal de dinkbit vuelve a su camino, sin las fases de «Web gratis»", () => {
    const f = flujoDeMarca("dinkbit");
    expect(f.activas).toEqual(["nuevo", "contactado", "volver_a_llamar", "interesado", "propuesta"]);
    expect(f.fases).not.toContain("landing_lista");
    expect(f.fases).not.toContain("cita_agendada");
    expect(f.fases).not.toContain("rechazado");
  });
  test("el SQL admite exactamente las fases del código", () => {
    const sql = readFileSync("docs/sql/2026-12-09-embudo-web-gratis.sql", "utf8");
    const lista = sql.match(/check \(fase in \(([^)]+)\)\)/)![1];
    expect([...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...FASES].sort());
  });
});
