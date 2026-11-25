import { describe, expect, test } from "vitest";
import {
  CARPETAS_FICHA,
  construirRutaFicha,
  esCarpetaFicha,
  MAX_BYTES_FICHA,
  rutaEsDeFicha,
  tamanoLegible,
  TEXTO_CARPETA,
  validarArchivoFicha,
} from "../ventas/archivos-ficha";

const MARCA = "0b6f3c2e-1a2b-4c3d-8e9f-001122334455";
const OTRA = "9a8b7c6d-1a2b-4c3d-8e9f-001122334455";
const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("carpetas", () => {
  test("tres carpetas con su texto", () => {
    expect(CARPETAS_FICHA).toEqual(["admin", "assets", "entregables"]);
    expect(TEXTO_CARPETA).toEqual({ admin: "Admin", assets: "Assets", entregables: "Entregables" });
  });

  test("esCarpetaFicha solo acepta las tres", () => {
    expect(esCarpetaFicha("assets")).toBe(true);
    expect(esCarpetaFicha("otra")).toBe(false);
    expect(esCarpetaFicha(undefined)).toBe(false);
    expect(esCarpetaFicha("toString")).toBe(false);
  });
});

describe("construirRutaFicha", () => {
  test("<marca>/<carpeta>/<uuid>-<nombre saneado>", () => {
    expect(construirRutaFicha(MARCA, "admin", "Presupuesto Año 2026.PDF", UUID)).toBe(`${MARCA}/admin/${UUID}-presupuesto-ano-2026.pdf`);
  });

  test("un nombre con carpetas o .. no se escapa", () => {
    expect(construirRutaFicha(MARCA, "assets", "../../otra/logo.svg", UUID)).toBe(`${MARCA}/assets/${UUID}-logo.svg`);
  });
});

describe("rutaEsDeFicha", () => {
  const buena = construirRutaFicha(MARCA, "assets", "logo.svg", UUID);

  test("acepta la ruta que firma el servidor (también sin extensión)", () => {
    expect(rutaEsDeFicha(buena, MARCA, "assets")).toBe(true);
    expect(rutaEsDeFicha(construirRutaFicha(MARCA, "entregables", "LEEME", UUID), MARCA, "entregables")).toBe(true);
  });

  test("rechaza otra marca", () => {
    expect(rutaEsDeFicha(buena, OTRA, "assets")).toBe(false);
  });

  test("rechaza otra carpeta", () => {
    expect(rutaEsDeFicha(buena, MARCA, "admin")).toBe(false);
  });

  test("rechaza ..", () => {
    expect(rutaEsDeFicha(`${MARCA}/assets/../${UUID}-logo.svg`, MARCA, "assets")).toBe(false);
    expect(rutaEsDeFicha(`${MARCA}/assets/${UUID}-..`, MARCA, "assets")).toBe(false);
    expect(rutaEsDeFicha(`${MARCA}/assets/${UUID}-a/../../${OTRA}/x.pdf`, MARCA, "assets")).toBe(false);
  });

  test("rechaza una ruta sin uuid", () => {
    expect(rutaEsDeFicha(`${MARCA}/assets/logo.svg`, MARCA, "assets")).toBe(false);
    expect(rutaEsDeFicha(`${MARCA}/assets/123-logo.svg`, MARCA, "assets")).toBe(false);
  });

  test("rechaza más de 300 caracteres", () => {
    const larga = `${MARCA}/assets/${UUID}-${"a".repeat(300)}.pdf`;
    expect(rutaEsDeFicha(larga, MARCA, "assets")).toBe(false);
  });

  test("rechaza lo que no es texto", () => {
    expect(rutaEsDeFicha(null, MARCA, "assets")).toBe(false);
    expect(rutaEsDeFicha(42, MARCA, "assets")).toBe(false);
  });
});

describe("validarArchivoFicha", () => {
  test("acepta cualquier formato: .docx y .zip", () => {
    expect(validarArchivoFicha("contrato.docx", 1000, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", { presupuesto: false })).toMatchObject({ ok: true });
    expect(validarArchivoFicha("fotos.zip", 1000, "application/zip", { presupuesto: false })).toMatchObject({ ok: true });
  });

  test("rechaza vacío", () => {
    expect(validarArchivoFicha("a.pdf", 0, "application/pdf", { presupuesto: false })).toMatchObject({ ok: false });
  });

  test("rechaza más de 50 MB", () => {
    expect(MAX_BYTES_FICHA).toBe(50 * 1024 * 1024);
    expect(validarArchivoFicha("a.pdf", MAX_BYTES_FICHA + 1, "application/pdf", { presupuesto: false })).toMatchObject({ ok: false });
    expect(validarArchivoFicha("a.pdf", MAX_BYTES_FICHA, "application/pdf", { presupuesto: false })).toMatchObject({ ok: true });
  });

  test("el presupuesto solo puede ser PDF", () => {
    expect(validarArchivoFicha("presupuesto.png", 1000, "image/png", { presupuesto: true })).toMatchObject({ ok: false });
    expect(validarArchivoFicha("presupuesto.pdf", 1000, "application/pdf", { presupuesto: true })).toMatchObject({ ok: true });
  });

  test("rechaza un nombre vacío", () => {
    expect(validarArchivoFicha("", 1000, "", { presupuesto: false })).toMatchObject({ ok: false });
  });
});

describe("tamanoLegible", () => {
  test("KB y MB con coma", () => {
    expect(tamanoLegible(10)).toBe("1 KB");
    expect(tamanoLegible(3.4 * 1024 * 1024)).toBe("3,4 MB");
  });
});
