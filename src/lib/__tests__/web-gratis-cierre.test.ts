import { describe, expect, test } from "vitest";
import { correoFacturacion, DESTINATARIAS_FACTURACION, leerFacturacion, leerRechazo, MOTIVOS_RECHAZO } from "../web-gratis-cierre";

const fd = (c: Record<string, string>) => {
  const f = new FormData();
  Object.entries(c).forEach(([k, v]) => f.set(k, v));
  return f;
};
const FACT = { razon_social: "Asociación Ejemplo", nif: "g12345678", direccion: "Calle Mayor 1, 46001 Valencia", email: "admin@ejemplo.es", concepto: "Web corporativa", precio: "1.200,50", pago: "unico", notas: "" };

describe("rechazo", () => {
  test("motivo obligatorio y de la lista; nota opcional", () => {
    expect(MOTIVOS_RECHAZO.map((m) => m.valor)).toEqual(["precio", "no_contesta", "ya_tiene", "no_era", "mas_adelante", "otro"]);
    expect(leerRechazo(fd({ motivo: "precio", nota: " caro " }))).toEqual({ ok: true, datos: { motivo: "precio", nota: "caro" } });
    expect(leerRechazo(fd({ motivo: "precio" }))).toEqual({ ok: true, datos: { motivo: "precio", nota: null } });
    expect(leerRechazo(fd({ motivo: "" })).ok).toBe(false);
    expect(leerRechazo(fd({ motivo: "inventado" })).ok).toBe(false);
  });
  test("«Otro» exige explicarlo en la nota", () => {
    expect(leerRechazo(fd({ motivo: "otro" })).ok).toBe(false);
    expect(leerRechazo(fd({ motivo: "otro", nota: "Se ha jubilado" })).ok).toBe(true);
  });
});

describe("facturación", () => {
  test("lee y normaliza: NIF en mayúsculas y precio con coma", () => {
    const r = leerFacturacion(fd(FACT));
    expect(r).toEqual({ ok: true, datos: { razon_social: "Asociación Ejemplo", nif: "G12345678", direccion: "Calle Mayor 1, 46001 Valencia", email: "admin@ejemplo.es", concepto: "Web corporativa", precio: 1200.5, pago: "unico", notas: null } });
  });
  test("todo obligatorio salvo las notas", () => {
    for (const k of ["razon_social", "nif", "direccion", "email", "concepto", "precio", "pago"]) {
      expect(leerFacturacion(fd({ ...FACT, [k]: "" })).ok).toBe(false);
    }
    expect(leerFacturacion(fd({ ...FACT, email: "no-es-email" })).ok).toBe(false);
    expect(leerFacturacion(fd({ ...FACT, precio: "0" })).ok).toBe(false);
    expect(leerFacturacion(fd({ ...FACT, precio: "abc" })).ok).toBe(false);
    expect(leerFacturacion(fd({ ...FACT, pago: "trimestral" })).ok).toBe(false);
  });
  test("email a Alicia y Yael, con los datos escapados", () => {
    expect(DESTINATARIAS_FACTURACION).toEqual(["alicia.ruiz@dinkbit.com", "yael@dinkbit.com"]);
    const r = leerFacturacion(fd({ ...FACT, razon_social: 'Bar <b>"Sol"</b>', notas: "Factura a mes vencido" }));
    if (!r.ok) throw new Error("debería valer");
    const c = correoFacturacion({ negocio: "Bar\nSol", leadId: "11111111-1111-4111-8111-111111111111", quien: "Paula Garcia", datos: r.datos });
    expect(c.subject).toBe("Facturar a Bar Sol");
    expect(c.html).not.toContain("<b>");
    expect(c.html).toContain("&lt;b&gt;");
    expect(c.html).toContain("1.200,50 €");
    expect(c.html).toContain("Pago único");
    expect(c.html).toContain("https://www.dinkbit.es/panel/dinkbit/leads/11111111-1111-4111-8111-111111111111");
    expect(c.text).toContain("NIF/CIF: G12345678");
    expect(c.text).toContain("Factura a mes vencido");
  });
});
