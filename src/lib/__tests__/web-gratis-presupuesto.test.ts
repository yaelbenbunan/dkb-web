import { describe, expect, test } from "vitest";
import {
  fechaLarga,
  fechaPorDefecto,
  importe,
  leerPresupuesto,
  leerPresupuestoGuardado,
  numeroPresupuesto,
  PRESUPUESTO_POR_DEFECTO,
  textoHosting,
} from "../web-gratis-presupuesto";
import { pdfPresupuesto } from "../web-gratis-presupuesto-pdf";

const HOY = new Date("2026-12-10T10:00:00Z");
const fd = (c: Record<string, string>) => {
  const f = new FormData();
  Object.entries(c).forEach(([k, v]) => f.set(k, v));
  return f;
};
const OK = { concepto: "Diseño y desarrollo de web one page", precio: "290", confirmar_antes: "2026-12-17", hosting_anual: "120", notas: "" };

describe("valores por defecto", () => {
  test("one page por 290 € y 7 días para confirmar", () => {
    expect(PRESUPUESTO_POR_DEFECTO).toEqual({ concepto: "Diseño y desarrollo de web one page", precio: 290, dias: 7 });
    expect(fechaPorDefecto(HOY)).toBe("2026-12-17");
  });
  test("la fecha es la de Madrid aunque en UTC aún sea ayer", () => {
    expect(fechaPorDefecto(new Date("2026-12-09T23:30:00Z"))).toBe("2026-12-17");
  });
});

describe("leerPresupuesto", () => {
  test("lee los campos y el precio en formato español", () => {
    expect(leerPresupuesto(fd({ ...OK, precio: "1.200,50", notas: " Incluye logo " }), HOY)).toEqual({
      ok: true,
      datos: { concepto: OK.concepto, precio: 1200.5, confirmar_antes: "2026-12-17", hosting_anual: 120, notas: "Incluye logo" },
    });
  });
  test("el coste del hosting es obligatorio", () => {
    expect(leerPresupuesto(fd({ ...OK, hosting_anual: "" }), HOY)).toEqual({ ok: false, error: "Falta el coste del hosting si no confirma a tiempo." });
  });
  test("precio no válido", () => {
    expect(leerPresupuesto(fd({ ...OK, precio: "abc" }), HOY).ok).toBe(false);
  });
  test("la fecha no puede haber pasado (hoy sí vale)", () => {
    expect(leerPresupuesto(fd({ ...OK, confirmar_antes: "2026-12-09" }), HOY)).toEqual({ ok: false, error: "La fecha para confirmar no puede haber pasado." });
    expect(leerPresupuesto(fd({ ...OK, confirmar_antes: "2026-12-10" }), HOY).ok).toBe(true);
    expect(leerPresupuesto(fd({ ...OK, confirmar_antes: "17/12/2026" }), HOY).ok).toBe(false);
  });
  test("sin concepto no vale", () => {
    expect(leerPresupuesto(fd({ ...OK, concepto: " " }), HOY).ok).toBe(false);
  });
});

describe("guardado, número y textos", () => {
  test("lee lo guardado y descarta lo que no cuadra", () => {
    const g = { concepto: "Web", precio: 290, confirmar_antes: "2026-12-17", hosting_anual: 120, notas: null, numero: "P-1", fecha: "2026-12-10" };
    expect(leerPresupuestoGuardado({ presupuesto_web: g })).toEqual(g);
    expect(leerPresupuestoGuardado({ presupuesto_web: { ...g, precio: "290" } })).toBeNull();
    expect(leerPresupuestoGuardado(null)).toBeNull();
  });
  test("número con la fecha y el código del cliente", () => {
    expect(numeroPresupuesto("DKB-0042", HOY)).toBe("P-20261210-DKB-0042");
    expect(numeroPresupuesto(null, HOY)).toBe("P-20261210");
  });
  test("fechas e importes en español", () => {
    expect(fechaLarga("2026-12-17")).toBe("17 de diciembre de 2026");
    expect(importe(290)).toBe("290 €");
    expect(importe(1200.5)).toBe("1.200,50 €");
  });
  test("texto del hosting", () => {
    expect(textoHosting({ confirmar_antes: "2026-12-17", hosting_anual: 120 })).toBe(
      "El hosting del primer año va incluido si confirmas antes del 17 de diciembre de 2026. Si confirmas después, el hosting cuesta 120 € + IVA al año. A partir del segundo año, 120 € + IVA al año.",
    );
  });
});

describe("pdfPresupuesto", () => {
  test("genera un PDF aunque el nombre tenga caracteres raros", async () => {
    const pdf = await pdfPresupuesto({
      presupuesto: { concepto: "Web one page", precio: 290, confirmar_antes: "2026-12-17", hosting_anual: 120, notas: "Con formulario", numero: "P-20261210", fecha: "2026-12-10" },
      negocio: "Café & Té 🍵",
      contacto: "Ana Pérez",
      enlace: "https://www.dinkbit.es/propuesta/ver/abc",
    });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
  });
});
