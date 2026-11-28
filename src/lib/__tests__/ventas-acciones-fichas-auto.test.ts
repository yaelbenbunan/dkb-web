import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireUsuaria: vi.fn(),
  getLead: vi.fn(),
  getMarcaPorId: vi.fn(),
  unirMarcaALead: vi.fn(),
  asegurarFichaDeLead: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/ventas/auth", () => ({ requireUsuaria: m.requireUsuaria }));
vi.mock("@/lib/ventas/db", () => ({ getLead: m.getLead, getMarcaPorId: m.getMarcaPorId, unirMarcaALead: m.unirMarcaALead, SQL_FICHAS_AUTO: "docs/sql/2026-11-24-fichas-automaticas.sql" }));
vi.mock("@/lib/ventas/fichas", () => ({ asegurarFichaDeLead: m.asegurarFichaDeLead }));

import { crearFichaDeLeadAction, unirFichaALeadAction } from "@/app/(site)/panel/acciones-fichas";

const COMERCIAL = { id: "u1", rol: "comercial", activa: true, marca_id: null };
const DINKBIT = { id: "d1", slug: "dinkbit", nombre: "Dinkbit" };
const LEAD = { id: "l1", marca_id: "d1", fase: "cliente", negocio: "Acme" };
const FICHA = { id: "m1", slug: "acme", nombre: "Acme" };

async function destino(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return String((e as Error).message).replace("REDIRECT:", "");
  }
  throw new Error("no redirigió");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.requireUsuaria.mockResolvedValue(COMERCIAL);
  m.getLead.mockResolvedValue(LEAD);
  m.getMarcaPorId.mockImplementation(async (id: string) => (id === "d1" ? DINKBIT : id === "m1" ? FICHA : null));
  m.asegurarFichaDeLead.mockResolvedValue({ estado: "creada", marca: FICHA });
  m.unirMarcaALead.mockResolvedValue({ ok: true });
});

describe("crearFichaDeLeadAction", () => {
  test("una comercial crea la ficha y va a ella", async () => {
    expect(await destino(crearFichaDeLeadAction("l1"))).toBe("/panel/acme/ficha");
    expect(m.requireUsuaria).toHaveBeenCalledWith("equipo");
    expect(m.asegurarFichaDeLead).toHaveBeenCalledWith("l1", COMERCIAL);
    expect(m.revalidatePath).toHaveBeenCalledWith("/panel", "layout");
  });

  test("si la ficha ya existía también va a ella", async () => {
    m.asegurarFichaDeLead.mockResolvedValue({ estado: "existia", marca: FICHA });
    expect(await destino(crearFichaDeLeadAction("l1"))).toBe("/panel/acme/ficha");
  });

  test("el rol cliente no pasa: el permiso lo corta antes de tocar nada", async () => {
    m.requireUsuaria.mockRejectedValue(new Error("REDIRECT:/panel?aviso=permiso"));
    await expect(crearFichaDeLeadAction("l1")).rejects.toThrow("permiso");
    expect(m.asegurarFichaDeLead).not.toHaveBeenCalled();
  });

  test("un lead que no existe", async () => {
    m.getLead.mockResolvedValue(null);
    expect(await crearFichaDeLeadAction("x")).toEqual({ ok: false, error: "Lead no encontrado." });
  });

  test("un lead que aún no es cliente", async () => {
    m.getLead.mockResolvedValue({ ...LEAD, fase: "contactado" });
    expect(await crearFichaDeLeadAction("l1")).toEqual({ ok: false, error: "Este lead aún no es cliente." });
    expect(m.asegurarFichaDeLead).not.toHaveBeenCalled();
  });

  test("un lead de otra marca no crea ficha", async () => {
    m.asegurarFichaDeLead.mockResolvedValue({ estado: "no_aplica" });
    const r = await crearFichaDeLeadAction("l1");
    expect(r).toMatchObject({ ok: false });
  });

  test("sin la migración lo dice con el SQL", async () => {
    m.asegurarFichaDeLead.mockResolvedValue({ estado: "falta_migracion" });
    expect(await crearFichaDeLeadAction("l1")).toMatchObject({ ok: false, error: expect.stringContaining("2026-11-24-fichas-automaticas.sql") });
  });

  test("un fallo al crear se enseña", async () => {
    m.asegurarFichaDeLead.mockResolvedValue({ estado: "error", error: "boom" });
    expect(await crearFichaDeLeadAction("l1")).toMatchObject({ ok: false, error: expect.stringContaining("boom") });
  });
});

describe("unirFichaALeadAction", () => {
  test("une la ficha al lead y enlaza a ella", async () => {
    const r = await unirFichaALeadAction("m1", "l1");
    expect(m.requireUsuaria).toHaveBeenCalledWith("equipo");
    expect(m.unirMarcaALead).toHaveBeenCalledWith("m1", "l1");
    expect(r).toMatchObject({ ok: true, enlace: { href: "/panel/dinkbit/leads/l1" } });
    expect(m.revalidatePath).toHaveBeenCalledWith("/panel", "layout");
  });

  test("rechaza el rol cliente", async () => {
    m.requireUsuaria.mockRejectedValue(new Error("REDIRECT:/panel?aviso=permiso"));
    await expect(unirFichaALeadAction("m1", "l1")).rejects.toThrow("permiso");
    expect(m.unirMarcaALead).not.toHaveBeenCalled();
  });

  test("un lead de otra marca", async () => {
    m.getLead.mockResolvedValue({ ...LEAD, marca_id: "otra" });
    m.getMarcaPorId.mockImplementation(async (id: string) => (id === "otra" ? { id: "otra", slug: "hydrup" } : FICHA));
    expect(await unirFichaALeadAction("m1", "l1")).toMatchObject({ ok: false });
    expect(m.unirMarcaALead).not.toHaveBeenCalled();
  });

  test("un lead que no es cliente", async () => {
    m.getLead.mockResolvedValue({ ...LEAD, fase: "propuesta" });
    expect(await unirFichaALeadAction("m1", "l1")).toEqual({ ok: false, error: "Este lead aún no es cliente." });
    expect(m.unirMarcaALead).not.toHaveBeenCalled();
  });

  test("rechaza unir la marca Dinkbit como si fuera una ficha de cliente", async () => {
    const r = await unirFichaALeadAction("d1", "l1");
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("Dinkbit") });
    expect(m.unirMarcaALead).not.toHaveBeenCalled();
  });

  test("una ficha que no existe", async () => {
    expect(await unirFichaALeadAction("nada", "l1")).toEqual({ ok: false, error: "Ficha no encontrada." });
  });

  test("si la ficha ya estaba unida, el error de la unión llega tal cual", async () => {
    m.unirMarcaALead.mockResolvedValue({ ok: false, error: "Esta ficha ya está unida a un lead." });
    expect(await unirFichaALeadAction("m1", "l1")).toEqual({ ok: false, error: "Esta ficha ya está unida a un lead." });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
