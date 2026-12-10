import { describe, expect, test } from "vitest";
import { codigoEnlace, codigoVer, DIAS_ENLACE, estadoEnlace, idDeCodigo, leadDeCodigoVer, urlEnlace, urlVer } from "../propuesta-enlace";

const SECRETO = "s".repeat(40);
const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";

describe("código del enlace de la propuesta", () => {
  test("ida y vuelta devuelve el id", () => {
    const c = codigoEnlace(ID, SECRETO);
    expect(idDeCodigo(c, SECRETO)).toBe(ID);
    expect(c).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(urlEnlace(c)).toBe(`https://www.dinkbit.es/propuesta/${c}`);
  });

  test("con otro secreto no vale", () => {
    expect(idDeCodigo(codigoEnlace(ID, SECRETO), "o".repeat(40))).toBeNull();
  });

  test("un carácter cambiado no vale", () => {
    const c = codigoEnlace(ID, SECRETO);
    const otro = c.slice(0, 30) + (c[30] === "A" ? "B" : "A") + c.slice(31);
    expect(idDeCodigo(otro, SECRETO)).toBeNull();
  });

  test("formas raras devuelven null sin lanzar", () => {
    for (const c of ["", "abc", "x".repeat(43), "!".repeat(43), codigoEnlace(ID, SECRETO) + "A", "../../etc/passwd"]) {
      expect(idDeCodigo(c, SECRETO)).toBeNull();
    }
  });

  test("sin secreto o con uno corto no hay códigos", () => {
    expect(() => codigoEnlace(ID, "corto")).toThrow();
    expect(idDeCodigo(codigoEnlace(ID, SECRETO), "")).toBeNull();
  });
});

describe("estado del enlace", () => {
  const ahora = new Date("2026-12-09T12:00:00Z");
  test("activo, caducado y desactivado", () => {
    expect(DIAS_ENLACE).toBe(30);
    expect(estadoEnlace({ caduca_at: "2026-12-20T00:00:00Z", desactivado_at: null }, ahora)).toBe("activo");
    expect(estadoEnlace({ caduca_at: "2026-12-01T00:00:00Z", desactivado_at: null }, ahora)).toBe("caducado");
    expect(estadoEnlace({ caduca_at: "2026-12-20T00:00:00Z", desactivado_at: "2026-12-08T00:00:00Z" }, ahora)).toBe("desactivado");
  });
});

describe("código del enlace para ver la web (sin comentarios)", () => {
  test("ida y vuelta devuelve el id del lead", () => {
    const c = codigoVer(ID, SECRETO);
    expect(c).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(leadDeCodigoVer(c, SECRETO)).toBe(ID);
    expect(urlVer(c)).toBe(`https://www.dinkbit.es/propuesta/ver/${c}`);
  });

  test("no se cruza con el de comentarios", () => {
    expect(leadDeCodigoVer(codigoEnlace(ID, SECRETO), SECRETO)).toBeNull();
    expect(idDeCodigo(codigoVer(ID, SECRETO), SECRETO)).toBeNull();
  });

  test("con otro secreto o roto, null", () => {
    expect(leadDeCodigoVer(codigoVer(ID, SECRETO), "o".repeat(40))).toBeNull();
    expect(leadDeCodigoVer("x".repeat(43), SECRETO)).toBeNull();
    expect(leadDeCodigoVer("", SECRETO)).toBeNull();
  });
});
