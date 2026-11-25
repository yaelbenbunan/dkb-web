import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  getLead: vi.fn(),
  getMarcaPorId: vi.fn(),
  listMarcas: vi.fn(),
  buscarMarcaPorLeadOrigen: vi.fn(),
  crearMarcaDesdeLead: vi.fn(),
  anclarAlCrear: vi.fn(),
}));
vi.mock("../ventas/db", () => ({
  getLead: m.getLead,
  getMarcaPorId: m.getMarcaPorId,
  listMarcas: m.listMarcas,
  buscarMarcaPorLeadOrigen: m.buscarMarcaPorLeadOrigen,
  crearMarcaDesdeLead: m.crearMarcaDesdeLead,
  SQL_FICHAS_AUTO: "docs/sql/2026-11-24-fichas-automaticas.sql",
}));
vi.mock("../ventas/anclaje", () => ({ anclarAlCrear: m.anclarAlCrear }));

import { asegurarFichaDeLead, trasCambioDeFase } from "../ventas/fichas";

const USUARIA = { id: "u1", nombre: "Paula" } as never;
const FICHA = { id: "f1", slug: "gym-sol", nombre: "Gym Sol" };

beforeEach(() => {
  vi.resetAllMocks();
  m.getLead.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "cliente", negocio: "Gym Sol" });
  m.getMarcaPorId.mockResolvedValue({ id: "m1", slug: "dinkbit" });
  m.listMarcas.mockResolvedValue([{ slug: "dinkbit" }]);
  m.buscarMarcaPorLeadOrigen.mockResolvedValue(null);
  m.crearMarcaDesdeLead.mockResolvedValue({ ok: true, marca: FICHA });
});

describe("asegurarFichaDeLead", () => {
  test("crea la ficha de un lead de Dinkbit en Cliente y la ancla", async () => {
    const r = await asegurarFichaDeLead("l1", USUARIA);
    expect(r).toEqual({ estado: "creada", marca: FICHA });
    expect(m.crearMarcaDesdeLead).toHaveBeenCalledWith({ nombre: "Gym Sol", slug: "gym-sol", leadId: "l1" });
    expect(m.anclarAlCrear).toHaveBeenCalledWith(USUARIA, "f1");
  });
  test("si ya hay ficha, no crea", async () => {
    m.buscarMarcaPorLeadOrigen.mockResolvedValue(FICHA);
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "existia", marca: FICHA });
    expect(m.crearMarcaDesdeLead).not.toHaveBeenCalled();
  });
  test("choque de la carrera: relee y devuelve existia", async () => {
    m.buscarMarcaPorLeadOrigen.mockResolvedValueOnce(null).mockResolvedValueOnce(FICHA);
    m.crearMarcaDesdeLead.mockResolvedValue({ ok: false, error: "x", yaExiste: true });
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "existia", marca: FICHA });
    expect(m.anclarAlCrear).not.toHaveBeenCalled();
  });
  test("lead de otra marca: no_aplica", async () => {
    m.getMarcaPorId.mockResolvedValue({ id: "m2", slug: "hydrup" });
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "no_aplica" });
    expect(m.crearMarcaDesdeLead).not.toHaveBeenCalled();
  });
  test("lead que no está en cliente: no_aplica", async () => {
    m.getLead.mockResolvedValue({ id: "l1", marca_id: "m1", fase: "interesado", negocio: "Gym Sol" });
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "no_aplica" });
    expect(m.crearMarcaDesdeLead).not.toHaveBeenCalled();
  });
  test("sin usuaria (bot): crea y no ancla", async () => {
    expect((await asegurarFichaDeLead("l1", null)).estado).toBe("creada");
    expect(m.anclarAlCrear).not.toHaveBeenCalled();
  });
  test("sin la columna: falta_migracion y no crea", async () => {
    m.buscarMarcaPorLeadOrigen.mockResolvedValue("falta_migracion");
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "falta_migracion" });
    expect(m.crearMarcaDesdeLead).not.toHaveBeenCalled();
  });
  test("error de crear: estado error", async () => {
    m.crearMarcaDesdeLead.mockResolvedValue({ ok: false, error: "No se pudo crear la ficha." });
    expect(await asegurarFichaDeLead("l1", USUARIA)).toEqual({ estado: "error", error: "No se pudo crear la ficha." });
  });
  test("si anclar falla, la ficha sigue creada", async () => {
    m.anclarAlCrear.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await asegurarFichaDeLead("l1", USUARIA)).estado).toBe("creada");
  });
});

describe("trasCambioDeFase", () => {
  test("otra fase: null y sin consultas", async () => {
    expect(await trasCambioDeFase("l1", "interesado", USUARIA)).toBeNull();
    expect(await trasCambioDeFase("l1", null, USUARIA)).toBeNull();
    expect(m.getLead).not.toHaveBeenCalled();
  });
  test("a cliente delega", async () => {
    expect((await trasCambioDeFase("l1", "cliente", USUARIA))?.estado).toBe("creada");
  });
  test("si lanza, devuelve error y no propaga", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.getLead.mockRejectedValue(new Error("red caída"));
    expect(await trasCambioDeFase("l1", "cliente", USUARIA)).toEqual({ estado: "error", error: "red caída" });
  });
});
