import { beforeEach, describe, expect, test, vi } from "vitest";
import { faseDesdeOtraApp } from "../ventas/dominio";

const m = vi.hoisted(() => ({
  getMarcaPorSlug: vi.fn(),
  buscarLeadPorContacto: vi.fn(),
  registrarActividad: vi.fn(),
}));
const f = vi.hoisted(() => ({ trasCambioDeFase: vi.fn() }));
vi.mock("../ventas/fichas", async (original) => ({ ...(await original<typeof import("../ventas/fichas")>()), trasCambioDeFase: f.trasCambioDeFase }));
vi.mock("../ventas/db", () => m);
vi.mock("../imagina-leads", () => ({ createManualLead: vi.fn() }));

import { cambiarFaseExterna } from "../ventas/servicios";

describe("faseDesdeOtraApp", () => {
  test("solo avanza dentro del embudo", () => {
    expect(faseDesdeOtraApp("nuevo", "contactado")).toBe("contactado");
    expect(faseDesdeOtraApp("contactado", "interesado")).toBe("interesado");
    expect(faseDesdeOtraApp("interesado", "contactado")).toBeNull();
    expect(faseDesdeOtraApp("muestras", "interesado")).toBeNull();
  });

  test("la misma fase no cambia nada", () => {
    expect(faseDesdeOtraApp("interesado", "interesado")).toBeNull();
  });

  test("volver a llamar es lateral y sale de él al avanzar", () => {
    expect(faseDesdeOtraApp("interesado", "volver_a_llamar")).toBe("volver_a_llamar");
    expect(faseDesdeOtraApp("volver_a_llamar", "interesado")).toBe("interesado");
  });

  test("cliente y descartes se aplican siempre, salvo sobre un cliente", () => {
    expect(faseDesdeOtraApp("interesado", "cliente")).toBe("cliente");
    expect(faseDesdeOtraApp("contactado", "perdido")).toBe("perdido");
    expect(faseDesdeOtraApp("nuevo", "no_interesa")).toBe("no_interesa");
    expect(faseDesdeOtraApp("cliente", "perdido")).toBeNull();
    expect(faseDesdeOtraApp("cliente", "contactado")).toBeNull();
  });

  test("un lead descartado solo se reactiva si se interesa", () => {
    expect(faseDesdeOtraApp("no_interesa", "contactado")).toBeNull();
    expect(faseDesdeOtraApp("perdido", "volver_a_llamar")).toBeNull();
    expect(faseDesdeOtraApp("no_interesa", "interesado")).toBe("interesado");
    expect(faseDesdeOtraApp("perdido", "cliente")).toBe("cliente");
  });
});

const MARCA = { id: "m1", slug: "vitapets", nombre: "VitaPets", webhook_secret: "secreto-largo" } as never;
const ok = (datos: unknown, secreto: string | null = "secreto-largo") => cambiarFaseExterna({ slug: "vitapets", secreto, datos });

describe("cambiarFaseExterna", () => {
  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    f.trasCambioDeFase.mockReset().mockResolvedValue(null);
    m.getMarcaPorSlug.mockResolvedValue(MARCA);
    m.registrarActividad.mockResolvedValue({ ok: true });
  });

  test("marca desconocida o secreto incorrecto dan el mismo 401", async () => {
    m.getMarcaPorSlug.mockResolvedValueOnce(null);
    expect((await ok({ email: "a@b.es", fase: "contactado" })).status).toBe(401);
    expect((await ok({ email: "a@b.es", fase: "contactado" }, "otro")).status).toBe(401);
    expect(m.buscarLeadPorContacto).not.toHaveBeenCalled();
  });

  test("sin contacto o con una fase que no existe → 400", async () => {
    expect((await ok({ fase: "contactado" })).status).toBe(400);
    expect((await ok({ email: "a@b.es", fase: "ganado" })).status).toBe(400);
    expect((await ok(null)).status).toBe(400);
  });

  test("una fase que no es de la marca → 400", async () => {
    expect((await ok({ email: "a@b.es", fase: "propuesta" })).status).toBe(400);
  });

  test("lead que no está → la misma respuesta que si estuviera, sin escribir nada", async () => {
    m.buscarLeadPorContacto.mockResolvedValue(null);
    const r = await ok({ telefono: "+34 600 111 222", fase: "contactado" });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect(m.buscarLeadPorContacto).toHaveBeenCalledWith("m1", { email: null, telefono: "+34 600 111 222" });
    expect(m.registrarActividad).not.toHaveBeenCalled();
  });

  test("avanza la fase como Sistema y con la nota", async () => {
    m.buscarLeadPorContacto.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "nuevo" });
    const r = await ok({ email: "a@b.es", fase: "contactado", nota: "Colabs: invitación enviada" });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect(m.registrarActividad).toHaveBeenCalledWith({
      leadId: "l1", usuariaId: null, tipo: "cambio_fase", nota: "Colabs: invitación enviada", faseNueva: "contactado",
    });
  });

  test("no retrocede, y no cuenta en qué fase está", async () => {
    m.buscarLeadPorContacto.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "interesado" });
    const r = await ok({ email: "a@b.es", fase: "contactado" });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect(m.registrarActividad).not.toHaveBeenCalled();
  });

  test("la nota se recorta", async () => {
    m.buscarLeadPorContacto.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "nuevo" });
    await ok({ email: "a@b.es", fase: "contactado", nota: "x".repeat(900) });
    expect(m.registrarActividad.mock.calls[0][0].nota).toHaveLength(300);
  });

  test("si falla la escritura → 500", async () => {
    m.buscarLeadPorContacto.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "nuevo" });
    m.registrarActividad.mockResolvedValue({ ok: false, error: "boom" });
    expect((await ok({ email: "a@b.es", fase: "contactado" })).status).toBe(500);
  });
});
