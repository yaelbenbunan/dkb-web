import { beforeEach, describe, expect, test, vi } from "vitest";

/**
 * «Editar el alta» y «Rellenar nosotros» desde la ficha: el equipo corrige un
 * alta ya enviada (y el enlace del cliente se apaga) o la rellena entera
 * cuando el cliente no lo hará.
 */

const m = vi.hoisted(() => ({
  requireUsuaria: vi.fn(),
  getMarcaPorId: vi.fn(),
  getAltaPorMarca: vi.fn(),
  getAltaPorToken: vi.fn(),
  crearAlta: vi.fn(),
  guardarEdicionEquipo: vi.fn(),
  guardarEnvioAlta: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/ventas/db", async (original) => ({ ...(await original<typeof import("@/lib/ventas/db")>()), getMarcaPorId: m.getMarcaPorId }));
vi.mock("@/lib/ventas/auth", () => ({ requireUsuaria: m.requireUsuaria }));
vi.mock("@/lib/altas/db", () => ({
  getAltaPorMarca: m.getAltaPorMarca,
  getAltaPorToken: m.getAltaPorToken,
  crearAlta: m.crearAlta,
  guardarEdicionEquipo: m.guardarEdicionEquipo,
  guardarEnvioAlta: m.guardarEnvioAlta,
  borrarArchivos: vi.fn(),
  infoArchivo: vi.fn(),
  firmarSubida: vi.fn(),
  usoAlta: vi.fn(),
  modificarPendientes: vi.fn(),
}));
vi.mock("@/lib/altas/aviso", () => ({ avisarAltaEnviada: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { guardarAltaEquipoAction } from "@/app/(site)/panel/acciones-altas";
import { enviarAltaAction } from "@/app/(alta)/alta/[token]/acciones";

const TOKEN = "A".repeat(43);
const ALTA_ID = "11111111-2222-4333-8444-555555555555";
const MARCA_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const EQUIPO = { id: "u-com", nombre: "Paula", rol: "comercial", activa: true };
const MARCA = { id: MARCA_ID, slug: "nubosoft", nombre: "Nubosoft", servicios: [] as string[] };

function respuestas(): Record<string, unknown> {
  return {
    contacto_nombre: "Laura",
    contacto_email: "laura@nubosoft.es",
    contacto_telefono: "600000000",
    razon_social: "Nubosoft S.L.",
    cif: "B12345678",
    direccion_facturacion: "Calle Mayor 1",
    email_facturas: "facturas@nubosoft.es",
    servicios: "Software",
    diferencia: "Soporte",
    tipo_cliente: "b2b",
    cliente_ideal: "Pymes",
    zona: "espana",
    presupuesto: "a_definir",
    forma_pago: "tarjeta",
    consentimiento_marca: true,
  };
}

function alta(extra: Record<string, unknown> = {}) {
  return {
    id: ALTA_ID,
    token: TOKEN,
    cliente: "Nubosoft",
    activa: true,
    respuestas: respuestas(),
    archivos: [],
    enviada_en: "2026-11-20T10:00:00Z",
    created_at: "",
    creada_por: null,
    marca_id: MARCA_ID,
    servicios: [],
    editada_por: null,
    editada_en: null,
    rellenada_por_equipo: false,
    ...extra,
  };
}

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.requireUsuaria.mockResolvedValue(EQUIPO);
  m.getMarcaPorId.mockResolvedValue(MARCA);
  m.crearAlta.mockResolvedValue({ ok: true, id: ALTA_ID });
  m.guardarEdicionEquipo.mockResolvedValue({ ok: true });
  m.guardarEnvioAlta.mockResolvedValue({ ok: true });
});

describe("guardarAltaEquipoAction", () => {
  test("pide rol de equipo (admin y comercial)", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(m.requireUsuaria).toHaveBeenCalledWith("equipo");
  });

  test("rol cliente: se queda en el permiso y no escribe nada", async () => {
    m.requireUsuaria.mockRejectedValue(new Error("NEXT_REDIRECT"));
    m.getAltaPorMarca.mockResolvedValue(alta());
    await expect(guardarAltaEquipoAction(MARCA_ID, respuestas())).rejects.toThrow("NEXT_REDIRECT");
    expect(m.guardarEdicionEquipo).not.toHaveBeenCalled();
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("cliente que no existe: error y no escribe", async () => {
    m.getMarcaPorId.mockResolvedValue(null);
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r).toEqual({ ok: false, error: "Cliente no encontrado." });
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("sin alta («Rellenar nosotros»): crea una ya enviada, sin enlace activo, unida a la ficha y con sus servicios", async () => {
    m.getMarcaPorId.mockResolvedValue({ ...MARCA, servicios: ["web"] });
    m.getAltaPorMarca.mockResolvedValue(null);
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r.ok).toBe(true);
    expect(m.crearAlta).toHaveBeenCalledTimes(1);
    const fila = m.crearAlta.mock.calls[0][0];
    expect(fila).toMatchObject({
      cliente: "Nubosoft",
      creadaPor: "u-com",
      marcaId: MARCA_ID,
      rellenadaPorEquipo: true,
      activa: false,
      servicios: ["web"],
      respuestas: expect.objectContaining({ razon_social: "Nubosoft S.L.", cif: "B12345678" }),
    });
    expect(typeof fila.token).toBe("string");
    expect(Number.isNaN(Date.parse(fila.enviadaEn))).toBe(false);
    expect(m.guardarEdicionEquipo).not.toHaveBeenCalled();
    expect(m.revalidatePath).toHaveBeenCalledWith("/panel/nubosoft/ficha");
  });

  test("sin alta y respuesta inválida: error del campo y no crea nada", async () => {
    m.getAltaPorMarca.mockResolvedValue(null);
    const r = await guardarAltaEquipoAction(MARCA_ID, { ...respuestas(), cif: "" });
    expect(r.ok).toBe(false);
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("alta sin enviar: no se edita, se explica qué hacer", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta({ enviada_en: null, respuestas: {} }));
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r).toEqual({
      ok: false,
      error: "El cliente aún no la ha enviado: espera a que lo haga o desactiva su enlace y rellénala vosotros.",
    });
    expect(m.guardarEdicionEquipo).not.toHaveBeenCalled();
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("alta sin enviar con el enlace ya desactivado: el equipo la rellena (enviada y marcada como del equipo)", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta({ enviada_en: null, activa: false, respuestas: {} }));
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r.ok).toBe(true);
    expect(m.guardarEdicionEquipo).toHaveBeenCalledWith(ALTA_ID, expect.objectContaining({ cif: "B12345678" }), "u-com", { rellenada: true });
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("alta enviada: guarda las respuestas validadas con la usuaria y avisa de que el enlace queda desactivado", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    const r = await guardarAltaEquipoAction(MARCA_ID, { ...respuestas(), razon_social: "  Nubosoft Cloud S.L.  ", campo_inventado: "x" });
    expect(r).toMatchObject({ ok: true, mensaje: "Guardado. El enlace del cliente queda desactivado para que no sustituya estos cambios." });
    expect(m.guardarEdicionEquipo).toHaveBeenCalledTimes(1);
    const [id, guardadas, usuariaId] = m.guardarEdicionEquipo.mock.calls[0];
    expect(id).toBe(ALTA_ID);
    expect(usuariaId).toBe("u-com");
    expect(guardadas.razon_social).toBe("Nubosoft Cloud S.L.");
    expect(guardadas).not.toHaveProperty("campo_inventado");
    expect(m.crearAlta).not.toHaveBeenCalled();
  });

  test("alta enviada: pasa la fecha de envío leída para detectar un reenvío del cliente", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(m.guardarEdicionEquipo.mock.calls[0][3]).toEqual({ enviadaPrevia: alta().enviada_en });
  });

  test("alta enviada y respuesta inválida: error del campo y no guarda", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    const r = await guardarAltaEquipoAction(MARCA_ID, { ...respuestas(), contacto_email: "no-es-un-email" });
    expect(r.ok).toBe(false);
    expect(m.guardarEdicionEquipo).not.toHaveBeenCalled();
  });

  test("respuestas que no son un objeto: error y no guarda", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    expect((await guardarAltaEquipoAction(MARCA_ID, "hola")).ok).toBe(false);
    expect(m.guardarEdicionEquipo).not.toHaveBeenCalled();
  });

  test("las respuestas de una sección que ya no se pide (cambiaron los servicios) no se borran", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta({ respuestas: { ...respuestas(), testimonios: "Muy contentos" } }));
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r.ok).toBe(true);
    expect(m.guardarEdicionEquipo.mock.calls[0][1]).toMatchObject({ testimonios: "Muy contentos" });
  });

  test("sin la migración: el error de la base se devuelve tal cual (cita el SQL) y no revienta", async () => {
    m.getAltaPorMarca.mockResolvedValue(alta());
    m.guardarEdicionEquipo.mockResolvedValue({ ok: false, error: "Falta ejecutar docs/sql/2026-11-24-fichas-automaticas.sql en Supabase." });
    const r = await guardarAltaEquipoAction(MARCA_ID, respuestas());
    expect(r).toEqual({ ok: false, error: "Falta ejecutar docs/sql/2026-11-24-fichas-automaticas.sql en Supabase." });
  });

  test("tras guardar, el enlace del cliente ya no vale: enviarAltaAction responde «Este enlace no es válido.»", async () => {
    // Una sola fila en memoria: la edición del equipo la apaga como lo hace la base.
    const fila = alta();
    m.getAltaPorMarca.mockImplementation(async () => fila);
    m.getAltaPorToken.mockImplementation(async (t: string) => (t === fila.token ? fila : null));
    m.guardarEdicionEquipo.mockImplementation(async (_id: string, r: Record<string, unknown>, u: string) => {
      Object.assign(fila, { respuestas: r, activa: false, editada_por: u, editada_en: new Date().toISOString() });
      return { ok: true };
    });
    expect((await guardarAltaEquipoAction(MARCA_ID, respuestas())).ok).toBe(true);
    const r = await enviarAltaAction(TOKEN, respuestas(), [], []);
    expect(r).toEqual({ ok: false, error: "Este enlace no es válido." });
    expect(m.guardarEnvioAlta).not.toHaveBeenCalled();
  });
});
