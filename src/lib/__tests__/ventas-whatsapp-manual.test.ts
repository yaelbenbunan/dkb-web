import { describe, expect, test } from "vitest";
import { CONTACT_INFO } from "../contact-info";
import { avisoLandingLista, avisoRevisionCliente, numeroWhatsApp } from "../ventas/whatsapp-manual";

describe("numeroWhatsApp", () => {
  test("móviles españoles, con o sin prefijo", () => {
    for (const t of ["600112233", "600 11 22 33", "+34 600-11-22-33", "0034600112233", "34600112233"]) {
      expect(numeroWhatsApp(t)).toEqual({ numero: "34600112233", fijo: false });
    }
    expect(numeroWhatsApp("711223344")).toEqual({ numero: "34711223344", fijo: false });
  });

  test("los fijos españoles se marcan", () => {
    expect(numeroWhatsApp("+34911222333")).toEqual({ numero: "34911222333", fijo: true });
    expect(numeroWhatsApp("811 222 333")).toEqual({ numero: "34811222333", fijo: true });
  });

  test("otros países, solo con prefijo internacional", () => {
    expect(numeroWhatsApp("+351 912 345 678")).toEqual({ numero: "351912345678", fijo: false });
    expect(numeroWhatsApp("00 33 6 12 34 56 78")).toEqual({ numero: "33612345678", fijo: false });
  });

  test("sin un número claro no hay enlace", () => {
    for (const t of [null, undefined, "", "no tiene", "12345", "+34 12345", "512345678", "351912345678", "+1234567890123456"]) {
      expect(numeroWhatsApp(t)).toBeNull();
    }
  });
});

describe("avisoLandingLista", () => {
  const lead = { fase: "landing_lista" as const, negocio: "Café & Té", contacto: "Ana Pérez", telefono: "600112233", excluido: false, archivado: false };
  const paula = { nombre: "Paula Garcia", rol: "comercial" as const };

  test("mensaje con nombre, negocio, quien escribe y enlace de citas", () => {
    const aviso = avisoLandingLista("dinkbit", lead, paula)!;
    const url = new URL(aviso.web);
    expect(url.origin + url.pathname).toBe("https://web.whatsapp.com/send");
    expect(url.searchParams.get("phone")).toBe("34600112233");
    const texto = url.searchParams.get("text")!;
    expect(texto).toContain("Hola, Ana. Soy Paula, de dinkbit.");
    expect(texto).toContain("la web de Café & Té");
    expect(texto).toContain(CONTACT_INFO.calendly);
    expect(new URL(aviso.app).pathname).toBe("/34600112233");
    expect(new URL(aviso.app).searchParams.get("text")).toBe(texto);
    expect(aviso.fijo).toBe(false);
  });

  test("sin nombre de contacto saluda igual; un fijo se marca", () => {
    const aviso = avisoLandingLista("dinkbit", { ...lead, contacto: " ", telefono: "911222333" }, paula)!;
    expect(new URL(aviso.web).searchParams.get("text")).toMatch(/^Hola\. Soy Paula/);
    expect(aviso.fijo).toBe(true);
  });

  test("solo en Landing lista, en dinkbit, para el equipo y con teléfono", () => {
    expect(avisoLandingLista("dinkbit", { ...lead, fase: "interesado" }, paula)).toBeNull();
    expect(avisoLandingLista("hydrup", lead, paula)).toBeNull();
    expect(avisoLandingLista("dinkbit", lead, { nombre: "X", rol: "cliente" })).toBeNull();
    expect(avisoLandingLista("dinkbit", lead, { nombre: "X", rol: "agente" })).toBeNull();
    expect(avisoLandingLista("dinkbit", { ...lead, telefono: null }, paula)).toBeNull();
    expect(avisoLandingLista("dinkbit", { ...lead, excluido: true }, paula)).toBeNull();
    expect(avisoLandingLista("dinkbit", { ...lead, archivado: true }, paula)).toBeNull();
  });
});

describe("avisoRevisionCliente", () => {
  const lead = { fase: "revision_cliente" as const, negocio: "Café & Té", contacto: "Ana Pérez", telefono: "600112233", excluido: false, archivado: false };
  const paula = { nombre: "Paula Garcia", rol: "comercial" as const };
  const ENLACE = "https://www.dinkbit.es/propuesta/AbC_123";

  test("mensaje con el nombre de pila y el enlace", () => {
    const texto = new URL(avisoRevisionCliente("dinkbit", lead, paula, ENLACE)!.web).searchParams.get("text")!;
    expect(texto).toBe(`Hola, Ana. Aquí tienes tu propuesta para que nos digas qué cambiarías: toca «Comentar» y pulsa donde quieras un cambio. ${ENLACE}`);
  });

  test("solo en «Revisión del cliente», en dinkbit, con teléfono y para el equipo", () => {
    expect(avisoRevisionCliente("dinkbit", { ...lead, fase: "landing_lista" }, paula, ENLACE)).toBeNull();
    expect(avisoRevisionCliente("hydrup", lead, paula, ENLACE)).toBeNull();
    expect(avisoRevisionCliente("dinkbit", { ...lead, telefono: null }, paula, ENLACE)).toBeNull();
    expect(avisoRevisionCliente("dinkbit", lead, { nombre: "X", rol: "cliente" as never }, ENLACE)).toBeNull();
    expect(avisoRevisionCliente("dinkbit", { ...lead, archivado: true }, paula, ENLACE)).toBeNull();
  });

  test("sin nombre, saluda sin coma", () => {
    const texto = new URL(avisoRevisionCliente("dinkbit", { ...lead, contacto: null }, paula, ENLACE)!.web).searchParams.get("text")!;
    expect(texto.startsWith("Hola. Aquí tienes")).toBe(true);
  });
});
