import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAccesoMarca: vi.fn(),
  requireUsuaria: vi.fn(),
  getMarcaPorSlug: vi.fn(),
  listLeadsClienteSinFicha: vi.fn(),
  getLead: vi.fn(),
  listActividadLead: vi.fn(),
  getUsuaria: vi.fn(),
  setNotasFicha: vi.fn(),
  getMarcaPorId: vi.fn(),
  getConversacionPorLead: vi.fn(),
  getAltaPorMarca: vi.fn(),
  listArchivosFicha: vi.fn(),
  firmarDescargasFicha: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/ventas/auth", () => ({ requireAccesoMarca: m.requireAccesoMarca, requireUsuaria: m.requireUsuaria }));
vi.mock("@/lib/ventas/db", () => ({
  getMarcaPorSlug: m.getMarcaPorSlug,
  listLeadsClienteSinFicha: m.listLeadsClienteSinFicha,
  getLead: m.getLead,
  listActividadLead: m.listActividadLead,
  getUsuaria: m.getUsuaria,
  setNotasFicha: m.setNotasFicha,
  getMarcaPorId: m.getMarcaPorId,
  SQL_FICHAS: "docs/sql/fichas.sql",
  SQL_FICHAS_AUTO: "docs/sql/2026-11-24-fichas-automaticas.sql",
  unirMarcaALead: vi.fn(),
}));
vi.mock("@/lib/whatsapp/db", () => ({ getConversacionPorLead: m.getConversacionPorLead }));
vi.mock("@/lib/altas/db", () => ({ getAltaPorMarca: m.getAltaPorMarca, firmarDescargas: vi.fn(async () => new Map()), listAltas: vi.fn(async () => ({ estado: "ok", altas: [] })) }));
vi.mock("@/lib/ventas/archivos-ficha-db", () => ({ listArchivosFicha: m.listArchivosFicha, firmarDescargasFicha: m.firmarDescargasFicha }));
vi.mock("@/lib/ventas/fichas", () => ({ asegurarFichaDeLead: vi.fn() }));
vi.mock("@/app/(site)/panel/_componentes/MarcaCabecera", () => ({ MarcaCabecera: () => null }));
vi.mock("@/app/(site)/panel/_componentes/DatosAlta", () => ({ DatosAlta: () => null }));
vi.mock("@/app/(site)/panel/acciones-altas", () => ({ vincularAltaAction: vi.fn(), crearAltaDesdeFichaAction: vi.fn() }));
vi.mock("@/app/(site)/panel/acciones-marcas", () => ({ guardarServiciosAction: vi.fn() }));

import FichaPage from "@/app/(site)/panel/(app)/[slug]/ficha/page";
import { guardarNotasFichaAction } from "@/app/(site)/panel/acciones-fichas";

const usuaria = { id: "u1", nombre: "Yael", rol: "admin" };
const marcaBase = { id: "m1", slug: "nubosoft", nombre: "Nubosoft", servicios: [] };
const lead = {
  id: "l1",
  marca_id: "d1",
  negocio: "Nubosoft SL",
  contacto: "Ana Pérez",
  telefono: "600111222",
  email: "ana@nubo.es",
  ciudad: "Sevilla",
  cif: "B12345678",
  web: "https://nubo.es",
  origen: "anuncio",
  origen_detalle: null,
  asignada_a: "u2",
  fase: "cliente",
};
const actividad = (n: number) => ({ id: `a${n}`, lead_id: "l1", marca_id: "d1", usuaria_id: "u2", tipo: "nota", resultado: null, nota: `Nota número ${n}`, datos: {}, created_at: "2026-11-1" + (n % 9) + "T10:00:00Z" });

async function pintar() {
  render(await FichaPage({ params: Promise.resolve({ slug: "nubosoft" }) }));
}

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.requireAccesoMarca.mockResolvedValue({ usuaria, marca: { ...marcaBase, lead_origen_id: "l1", notas_ficha: null } });
  m.getAltaPorMarca.mockResolvedValue(null);
  m.getMarcaPorSlug.mockResolvedValue({ id: "d1", slug: "dinkbit" });
  m.listLeadsClienteSinFicha.mockResolvedValue([]);
  m.getLead.mockResolvedValue(lead);
  m.listActividadLead.mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map(actividad));
  m.getUsuaria.mockImplementation(async (id: string) => ({ id, nombre: id === "u2" ? "Paula" : "Yael" }));
  m.getConversacionPorLead.mockResolvedValue(null);
  m.listArchivosFicha.mockResolvedValue({ estado: "ok", archivos: [] });
  m.firmarDescargasFicha.mockResolvedValue(new Map());
});

describe("ficha: bloque «Del lead»", () => {
  test("con lead_origen_id pinta lo que sabíamos, quién lo llevaba y las 5 últimas actividades", async () => {
    await pintar();
    const bloque = screen.getByRole("region", { name: "Del lead" });
    for (const t of ["Nubosoft SL", "Ana Pérez", "600111222", "ana@nubo.es", "Sevilla", "B12345678", "https://nubo.es", "Anuncio"]) {
      expect(within(bloque).getByText(new RegExp(t))).toBeInTheDocument();
    }
    expect(within(bloque).getByText("Lo llevaba").nextElementSibling).toHaveTextContent("Paula");
    expect(within(bloque).getAllByText(/Nota número/)).toHaveLength(5);
    expect(within(bloque).getByRole("link", { name: /Ver todo/ })).toHaveAttribute("href", "/panel/dinkbit/leads/l1");
  });

  test("enlaza a la conversación de WhatsApp si la hay", async () => {
    m.getConversacionPorLead.mockResolvedValue({ id: "c9" });
    await pintar();
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "/panel/dinkbit/conversaciones?c=c9");
  });

  test("sin lead_origen_id y con leads sin ficha: ofrece «Unir al lead»", async () => {
    m.requireAccesoMarca.mockResolvedValue({ usuaria, marca: { ...marcaBase, lead_origen_id: null } });
    m.listLeadsClienteSinFicha.mockResolvedValue([{ id: "l3", negocio: "Otro SL" }]);
    await pintar();
    expect(screen.queryByRole("region", { name: "Del lead" })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Unir al lead/).length).toBeGreaterThan(0);
  });

  test("marca sin la columna: no rompe, no enseña el bloque y avisa del SQL en las notas", async () => {
    m.requireAccesoMarca.mockResolvedValue({ usuaria, marca: marcaBase });
    await pintar();
    expect(screen.queryByRole("region", { name: "Del lead" })).not.toBeInTheDocument();
    expect(screen.getByText(/docs\/sql\/2026-11-24-fichas-automaticas\.sql/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Notas de la ficha" })).not.toBeInTheDocument();
  });
});

describe("ficha: presupuesto", () => {
  const pdf = { id: "f1", ruta: "m1/admin/p.pdf", nombre: "presupuesto.pdf", es_presupuesto: true };
  test("con presupuesto: iframe con la URL firmada y enlace Descargar", async () => {
    m.listArchivosFicha.mockResolvedValue({ estado: "ok", archivos: [{ id: "f0", ruta: "x", nombre: "x.png", es_presupuesto: false }, pdf] });
    m.firmarDescargasFicha.mockImplementation(async (_a: unknown, o?: { descargar?: boolean }) => new Map([[pdf.ruta, o?.descargar === false ? "https://s/ver" : "https://s/bajar"]]));
    await pintar();
    const bloque = screen.getByRole("region", { name: "Presupuesto" });
    const marco = within(bloque).getByTitle("Presupuesto");
    expect(marco).toHaveAttribute("src", "https://s/ver");
    expect(marco).toHaveAttribute("height", "720");
    expect(within(bloque).getByRole("link", { name: /Descargar/ })).toHaveAttribute("href", "https://s/bajar");
  });
  test("sin presupuesto: invita a subirlo en Archivos", async () => {
    await pintar();
    const bloque = screen.getByRole("region", { name: "Presupuesto" });
    expect(within(bloque).getByText(/Sube el presupuesto en/)).toBeInTheDocument();
    expect(within(bloque).getByRole("link", { name: /Archivos/ })).toHaveAttribute("href", "/panel/nubosoft/archivos");
  });
  test("sin migración: no aparece la tarjeta", async () => {
    m.listArchivosFicha.mockResolvedValue({ estado: "falta_migracion" });
    await pintar();
    expect(screen.queryByRole("region", { name: "Presupuesto" })).not.toBeInTheDocument();
  });
  test("si falla la lectura, la página sigue y no hay tarjeta", async () => {
    m.listArchivosFicha.mockRejectedValue(new Error("boom"));
    await pintar();
    expect(screen.queryByRole("region", { name: "Presupuesto" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Del lead" })).toBeInTheDocument();
  });
});

describe("ficha: alta", () => {
  test("sin alta: botón «Crear alta»", async () => {
    await pintar();
    expect(screen.getByRole("button", { name: "Crear alta" })).toBeInTheDocument();
  });
  test("con un alta sin enviar y activa: su enlace para copiar, sin «Crear alta»", async () => {
    m.getAltaPorMarca.mockResolvedValue({ id: "a1", token: "T".repeat(43), activa: true, enviada_en: null, respuestas: {}, archivos: [] });
    await pintar();
    expect(screen.queryByRole("button", { name: "Crear alta" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Enlace del alta")).toHaveValue(`https://www.dinkbit.es/alta/${"T".repeat(43)}`);
  });
});

describe("ficha: editar el alta y rellenarla nosotros", () => {
  const enviada = (extra: Record<string, unknown> = {}) => ({
    id: "a1", token: "T".repeat(43), activa: false, enviada_en: "2026-11-20T10:00:00Z", respuestas: {}, archivos: [], editada_por: null, editada_en: null, ...extra,
  });
  test("sin alta: «Rellenar nosotros» junto a «Crear alta», hacia el editor", async () => {
    await pintar();
    expect(screen.getByRole("button", { name: "Crear alta" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rellenar nosotros" })).toHaveAttribute("href", "/panel/nubosoft/ficha/editar");
  });
  test("alta sin enviar con el enlace activo: no se ofrece rellenarla", async () => {
    m.getAltaPorMarca.mockResolvedValue({ id: "a1", token: "T".repeat(43), activa: true, enviada_en: null, respuestas: {}, archivos: [] });
    await pintar();
    expect(screen.queryByRole("link", { name: "Rellenar nosotros" })).not.toBeInTheDocument();
  });
  test("alta sin enviar y desactivada: se puede rellenar", async () => {
    m.getAltaPorMarca.mockResolvedValue({ id: "a1", token: "T".repeat(43), activa: false, enviada_en: null, respuestas: {}, archivos: [] });
    await pintar();
    expect(screen.getByRole("link", { name: "Rellenar nosotros" })).toBeInTheDocument();
  });
  test("alta enviada: botón «Editar» y, si el equipo la editó, quién y cuándo", async () => {
    m.getAltaPorMarca.mockResolvedValue(enviada({ editada_por: "u1", editada_en: "2026-11-24T10:00:00Z" }));
    await pintar();
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute("href", "/panel/nubosoft/ficha/editar");
    expect(screen.getByText("Editado por Yael el 24/11")).toBeInTheDocument();
  });
  test("alta enviada sin editar: «Editar» sin la línea de edición", async () => {
    m.getAltaPorMarca.mockResolvedValue(enviada());
    await pintar();
    expect(screen.getByRole("link", { name: "Editar" })).toBeInTheDocument();
    expect(screen.queryByText(/Editado por/)).not.toBeInTheDocument();
  });
});

describe("ficha: notas", () => {
  test("enseña el editor con el texto y quién lo editó, con dd/mm", async () => {
    m.requireAccesoMarca.mockResolvedValue({
      usuaria,
      marca: { ...marcaBase, lead_origen_id: null, notas_ficha: "Quiere logo nuevo", notas_ficha_editadas_por: "u1", notas_ficha_editadas_en: "2026-11-24T10:00:00Z" },
    });
    await pintar();
    expect(screen.getByRole("textbox", { name: "Notas de la ficha" })).toHaveValue("Quiere logo nuevo");
    expect(screen.getByText("Editado por Yael el 24/11")).toBeInTheDocument();
  });
});

describe("guardarNotasFichaAction", () => {
  const fd = (n: string) => {
    const f = new FormData();
    f.set("notas", n);
    return f;
  };
  beforeEach(() => {
    m.requireUsuaria.mockResolvedValue(usuaria);
    m.getMarcaPorId.mockResolvedValue(marcaBase);
    m.setNotasFicha.mockResolvedValue({ ok: true });
  });

  test("más de 20 000 caracteres: error y no guarda", async () => {
    const r = await guardarNotasFichaAction("m1", null, fd("a".repeat(20001)));
    expect(r.ok).toBe(false);
    expect(m.setNotasFicha).not.toHaveBeenCalled();
  });

  test("guarda con la usuaria del equipo", async () => {
    const r = await guardarNotasFichaAction("m1", null, fd("hola"));
    expect(r.ok).toBe(true);
    expect(m.requireUsuaria).toHaveBeenCalledWith("equipo");
    expect(m.setNotasFicha).toHaveBeenCalledWith("m1", "hola", "u1");
  });

  test("rol cliente: no guarda", async () => {
    m.requireUsuaria.mockResolvedValue({ ...usuaria, rol: "cliente" });
    const r = await guardarNotasFichaAction("m1", null, fd("hola"));
    expect(r.ok).toBe(false);
    expect(m.setNotasFicha).not.toHaveBeenCalled();
  });
});
