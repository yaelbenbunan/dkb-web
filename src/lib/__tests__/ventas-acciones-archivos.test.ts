import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireUsuaria: vi.fn(),
  getMarcaPorId: vi.fn(),
  listArchivosFicha: vi.fn(),
  registrarArchivoFicha: vi.fn(),
  borrarArchivoFicha: vi.fn(),
  marcarPresupuesto: vi.fn(),
  firmarSubidaFicha: vi.fn(),
  infoArchivoFicha: vi.fn(),
  borrarObjetosFicha: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/ventas/auth", () => ({ requireUsuaria: m.requireUsuaria }));
vi.mock("@/lib/ventas/db", () => ({ getMarcaPorId: m.getMarcaPorId, SQL_FICHAS_AUTO: "docs/sql/2026-11-24-fichas-automaticas.sql" }));
vi.mock("@/lib/ventas/fichas", () => ({ asegurarFichaDeLead: vi.fn() }));
vi.mock("@/lib/ventas/archivos-ficha-db", () => ({
  listArchivosFicha: m.listArchivosFicha,
  registrarArchivoFicha: m.registrarArchivoFicha,
  borrarArchivoFicha: m.borrarArchivoFicha,
  marcarPresupuesto: m.marcarPresupuesto,
  firmarSubidaFicha: m.firmarSubidaFicha,
  infoArchivoFicha: m.infoArchivoFicha,
  borrarObjetosFicha: m.borrarObjetosFicha,
}));

import {
  borrarArchivoFichaAction,
  confirmarArchivoFichaAction,
  marcarPresupuestoAction,
  pedirSubidaFichaAction,
} from "@/app/(site)/panel/acciones-fichas";
import { construirRutaFicha } from "@/lib/ventas/archivos-ficha";

const MARCA_ID = "0b6f3c2e-1a2b-4c3d-8e9f-001122334455";
const OTRA_ID = "9a8b7c6d-1a2b-4c3d-8e9f-001122334455";
const UUID = "123e4567-e89b-42d3-a456-426614174000";
const COMERCIAL = { id: "u1", rol: "comercial", activa: true, marca_id: null };
const MARCA = { id: MARCA_ID, slug: "acme", nombre: "Acme" };
const RUTA_PDF = construirRutaFicha(MARCA_ID, "admin", "presupuesto.pdf", UUID);
const ARCHIVO = { id: "f1", marca_id: MARCA_ID, carpeta: "admin", nombre: "presupuesto.pdf", ruta: RUTA_PDF, bytes: 10, tipo_mime: "application/pdf", es_presupuesto: false, subido_por: "u1", created_at: "2026-11-24T10:00:00Z" };
const PERMISO = new Error("REDIRECT:/panel?aviso=permiso");

beforeEach(() => {
  vi.clearAllMocks();
  m.requireUsuaria.mockResolvedValue(COMERCIAL);
  m.getMarcaPorId.mockImplementation(async (id: string) => (id === MARCA_ID ? MARCA : null));
  m.firmarSubidaFicha.mockResolvedValue({ ok: true, url: "https://subida" });
  m.infoArchivoFicha.mockResolvedValue({ estado: "ok", tamano: 10, tipo: "application/pdf" });
  m.registrarArchivoFicha.mockResolvedValue({ ok: true, id: "f9" });
  m.marcarPresupuesto.mockResolvedValue({ ok: true });
  m.borrarArchivoFicha.mockResolvedValue({ ok: true });
  m.listArchivosFicha.mockResolvedValue({ estado: "ok", archivos: [ARCHIVO] });
});

describe("pedirSubidaFichaAction", () => {
  const pedir = { carpeta: "assets", nombre: "Logo final.svg", tamano: 100, tipo: "image/svg+xml", presupuesto: false };

  test("firma una ruta de esa marca y carpeta, hecha en el servidor", async () => {
    const r = await pedirSubidaFichaAction(MARCA_ID, pedir);
    expect(m.requireUsuaria).toHaveBeenCalledWith("equipo");
    expect(r).toMatchObject({ ok: true, url: "https://subida" });
    const ruta = (r as { ruta: string }).ruta;
    expect(ruta).toMatch(new RegExp(`^${MARCA_ID}/assets/[0-9a-f-]{36}-logo-final\\.svg$`));
    expect(m.firmarSubidaFicha).toHaveBeenCalledWith(ruta);
  });

  test("el rol cliente no pasa", async () => {
    m.requireUsuaria.mockRejectedValue(PERMISO);
    await expect(pedirSubidaFichaAction(MARCA_ID, pedir)).rejects.toThrow("permiso");
    expect(m.firmarSubidaFicha).not.toHaveBeenCalled();
  });

  test("una carpeta que no existe", async () => {
    expect(await pedirSubidaFichaAction(MARCA_ID, { ...pedir, carpeta: "otra" })).toMatchObject({ ok: false });
    expect(m.firmarSubidaFicha).not.toHaveBeenCalled();
  });

  test("un presupuesto que no es PDF", async () => {
    expect(await pedirSubidaFichaAction(MARCA_ID, { ...pedir, presupuesto: true })).toMatchObject({ ok: false });
    expect(m.firmarSubidaFicha).not.toHaveBeenCalled();
  });

  test("una marca que no existe", async () => {
    expect(await pedirSubidaFichaAction(OTRA_ID, pedir)).toMatchObject({ ok: false });
    expect(m.firmarSubidaFicha).not.toHaveBeenCalled();
  });
});

describe("confirmarArchivoFichaAction", () => {
  const confirmar = { carpeta: "admin", ruta: RUTA_PDF, nombre: "Presupuesto.pdf", presupuesto: false };

  test("registra la fila con quién la subió", async () => {
    expect(await confirmarArchivoFichaAction(MARCA_ID, confirmar)).toMatchObject({ ok: true });
    expect(m.registrarArchivoFicha).toHaveBeenCalledWith({
      marca_id: MARCA_ID,
      carpeta: "admin",
      nombre: "Presupuesto.pdf",
      ruta: RUTA_PDF,
      bytes: 10,
      tipo_mime: "application/pdf",
      es_presupuesto: false,
      subido_por: "u1",
    });
    expect(m.marcarPresupuesto).not.toHaveBeenCalled();
    expect(m.revalidatePath).toHaveBeenCalled();
  });

  test("el rol cliente no pasa", async () => {
    m.requireUsuaria.mockRejectedValue(PERMISO);
    await expect(confirmarArchivoFichaAction(MARCA_ID, confirmar)).rejects.toThrow("permiso");
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
  });

  test("una carpeta que no existe", async () => {
    expect(await confirmarArchivoFichaAction(MARCA_ID, { ...confirmar, carpeta: "otra" })).toMatchObject({ ok: false });
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
  });

  test("una ruta de otra marca u otra carpeta no se acepta", async () => {
    expect(await confirmarArchivoFichaAction(MARCA_ID, { ...confirmar, ruta: construirRutaFicha(OTRA_ID, "admin", "x.pdf", UUID) })).toMatchObject({ ok: false });
    expect(await confirmarArchivoFichaAction(MARCA_ID, { ...confirmar, carpeta: "assets" })).toMatchObject({ ok: false });
    expect(await confirmarArchivoFichaAction(MARCA_ID, { ...confirmar, ruta: `${MARCA_ID}/admin/../x.pdf` })).toMatchObject({ ok: false });
    expect(m.infoArchivoFicha).not.toHaveBeenCalled();
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
  });

  test("un objeto que no está en el bucket: «no se llegó a subir»", async () => {
    m.infoArchivoFicha.mockResolvedValue({ estado: "no_existe" });
    const r = await confirmarArchivoFichaAction(MARCA_ID, confirmar);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("no se llegó a subir") });
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
  });

  test("un objeto de más de 50 MB se borra y no se registra", async () => {
    m.infoArchivoFicha.mockResolvedValue({ estado: "ok", tamano: 50 * 1024 * 1024 + 1, tipo: "application/pdf" });
    expect(await confirmarArchivoFichaAction(MARCA_ID, confirmar)).toMatchObject({ ok: false });
    expect(m.borrarObjetosFicha).toHaveBeenCalledWith([RUTA_PDF]);
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
  });

  test("con presupuesto y PDF, lo marca como el presupuesto", async () => {
    expect(await confirmarArchivoFichaAction(MARCA_ID, { ...confirmar, presupuesto: true })).toMatchObject({ ok: true });
    expect(m.marcarPresupuesto).toHaveBeenCalledWith("f9", MARCA_ID);
  });

  test("con presupuesto y algo que no es PDF, no", async () => {
    const ruta = construirRutaFicha(MARCA_ID, "admin", "foto.png", UUID);
    expect(await confirmarArchivoFichaAction(MARCA_ID, { carpeta: "admin", ruta, nombre: "foto.png", presupuesto: true })).toMatchObject({ ok: false });
    expect(m.registrarArchivoFicha).not.toHaveBeenCalled();
    expect(m.marcarPresupuesto).not.toHaveBeenCalled();
  });

  test("un fallo al registrar se enseña", async () => {
    m.registrarArchivoFicha.mockResolvedValue({ ok: false, error: "Falta ejecutar en Supabase docs/sql/2026-11-24-fichas-automaticas.sql." });
    expect(await confirmarArchivoFichaAction(MARCA_ID, confirmar)).toMatchObject({ ok: false, error: expect.stringContaining("fichas-automaticas.sql") });
  });
});

describe("borrarArchivoFichaAction", () => {
  test("borra la fila y el objeto de esa marca", async () => {
    expect(await borrarArchivoFichaAction(MARCA_ID, "f1")).toMatchObject({ ok: true });
    expect(m.borrarArchivoFicha).toHaveBeenCalledWith("f1", MARCA_ID);
    expect(m.borrarObjetosFicha).toHaveBeenCalledWith([RUTA_PDF]);
  });

  test("un id de otra marca: error y no toca el bucket", async () => {
    // Pedido desde la marca MARCA_ID, el archivo «f-ajeno» no está en su lista.
    expect(await borrarArchivoFichaAction(MARCA_ID, "f-ajeno")).toMatchObject({ ok: false });
    expect(m.borrarArchivoFicha).not.toHaveBeenCalled();
    expect(m.borrarObjetosFicha).not.toHaveBeenCalled();
    expect(m.listArchivosFicha).toHaveBeenCalledWith(MARCA_ID);
  });

  test("si no se pudo borrar la fila, el objeto se queda", async () => {
    m.borrarArchivoFicha.mockResolvedValue({ ok: false, error: "No se pudo guardar." });
    expect(await borrarArchivoFichaAction(MARCA_ID, "f1")).toMatchObject({ ok: false });
    expect(m.borrarObjetosFicha).not.toHaveBeenCalled();
  });

  test("el rol cliente no pasa", async () => {
    m.requireUsuaria.mockRejectedValue(PERMISO);
    await expect(borrarArchivoFichaAction(MARCA_ID, "f1")).rejects.toThrow("permiso");
    expect(m.borrarArchivoFicha).not.toHaveBeenCalled();
  });
});

describe("marcarPresupuestoAction", () => {
  test("marca un PDF de la marca", async () => {
    expect(await marcarPresupuestoAction(MARCA_ID, "f1")).toMatchObject({ ok: true });
    expect(m.marcarPresupuesto).toHaveBeenCalledWith("f1", MARCA_ID);
  });

  test("null quita la marca", async () => {
    expect(await marcarPresupuestoAction(MARCA_ID, null)).toMatchObject({ ok: true });
    expect(m.marcarPresupuesto).toHaveBeenCalledWith(null, MARCA_ID);
  });

  test("un archivo que no es PDF no puede ser el presupuesto", async () => {
    m.listArchivosFicha.mockResolvedValue({ estado: "ok", archivos: [{ ...ARCHIVO, nombre: "logo.png", ruta: construirRutaFicha(MARCA_ID, "admin", "logo.png", UUID) }] });
    expect(await marcarPresupuestoAction(MARCA_ID, "f1")).toMatchObject({ ok: false });
    expect(m.marcarPresupuesto).not.toHaveBeenCalled();
  });

  test("un id de otra marca", async () => {
    expect(await marcarPresupuestoAction(MARCA_ID, "f-ajeno")).toMatchObject({ ok: false });
    expect(m.marcarPresupuesto).not.toHaveBeenCalled();
  });

  test("el rol cliente no pasa", async () => {
    m.requireUsuaria.mockRejectedValue(PERMISO);
    await expect(marcarPresupuestoAction(MARCA_ID, "f1")).rejects.toThrow("permiso");
  });
});
