import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

/** El editor del alta en la ficha (/panel/<slug>/ficha/editar). */

const m = vi.hoisted(() => ({
  requireAccesoMarca: vi.fn(),
  getAltaPorMarca: vi.fn(),
  guardarAltaEquipoAction: vi.fn(),
}));
vi.mock("@/lib/ventas/auth", () => ({ requireAccesoMarca: m.requireAccesoMarca }));
vi.mock("@/lib/altas/db", () => ({ getAltaPorMarca: m.getAltaPorMarca }));
vi.mock("@/lib/ventas/db", () => ({ SQL_FICHAS_AUTO: "docs/sql/2026-11-24-fichas-automaticas.sql" }));
vi.mock("@/app/(site)/panel/_componentes/MarcaCabecera", () => ({ MarcaCabecera: () => null }));
vi.mock("@/app/(site)/panel/acciones-altas", () => ({ guardarAltaEquipoAction: m.guardarAltaEquipoAction }));

import EditarAltaPage from "@/app/(site)/panel/(app)/[slug]/ficha/editar/page";

const usuaria = { id: "u1", nombre: "Yael", rol: "comercial" };
const marca = { id: "m1", slug: "nubosoft", nombre: "Nubosoft", servicios: [], notas_ficha: null };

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

const enviada = (extra: Record<string, unknown> = {}) => ({
  id: "a1", token: "T".repeat(43), cliente: "Nubosoft", activa: true, enviada_en: "2026-11-20T10:00:00Z",
  respuestas: respuestas(), archivos: [], servicios: [], marca_id: "m1", editada_por: null, editada_en: null, rellenada_por_equipo: false, ...extra,
});

async function pintar() {
  render(await EditarAltaPage({ params: Promise.resolve({ slug: "nubosoft" }) }));
}

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.requireAccesoMarca.mockResolvedValue({ usuaria, marca });
  m.getAltaPorMarca.mockResolvedValue(enviada());
  m.guardarAltaEquipoAction.mockResolvedValue({ ok: true, mensaje: "Guardado. El enlace del cliente queda desactivado para que no sustituya estos cambios." });
});

describe("editor del alta", () => {
  test("pide acceso a la ficha (la clienta no lo tiene)", async () => {
    await pintar();
    expect(m.requireAccesoMarca).toHaveBeenCalledWith("nubosoft", "ficha");
  });

  test("alta enviada: los mismos campos con lo que rellenó, sin los de archivos y con la nota", async () => {
    await pintar();
    expect(screen.getByLabelText(/Razón social/)).toHaveValue("Nubosoft S.L.");
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText(/Los archivos se suben en la pestaña Archivos/)).toBeInTheDocument();
    expect(screen.getByText(/el enlace del cliente queda desactivado/i)).toBeInTheDocument();
  });

  test("guardar manda las respuestas al servidor y enseña el mensaje", async () => {
    await pintar();
    fireEvent.change(screen.getByLabelText(/Razón social/), { target: { value: "Nubosoft Cloud S.L." } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(m.guardarAltaEquipoAction).toHaveBeenCalledTimes(1));
    const [marcaId, enviadas] = m.guardarAltaEquipoAction.mock.calls[0];
    expect(marcaId).toBe("m1");
    expect(enviadas).toMatchObject({ razon_social: "Nubosoft Cloud S.L.", cif: "B12345678" });
    expect(await screen.findByText("Guardado. El enlace del cliente queda desactivado para que no sustituya estos cambios.")).toBeInTheDocument();
  });

  test("respuesta inválida: error en pantalla y no se llama al servidor", async () => {
    await pintar();
    fireEvent.change(screen.getByLabelText(/Razón social/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(m.guardarAltaEquipoAction).not.toHaveBeenCalled();
  });

  test("sin alta («Rellenar nosotros»): formulario vacío", async () => {
    m.getAltaPorMarca.mockResolvedValue(null);
    await pintar();
    expect(screen.getByRole("heading", { name: "Rellenar el alta" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Razón social/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Guardar alta" })).toBeInTheDocument();
  });

  test("alta sin enviar con el enlace activo: no hay editor, se explica", async () => {
    m.getAltaPorMarca.mockResolvedValue(enviada({ enviada_en: null, respuestas: {} }));
    await pintar();
    expect(screen.getByText("El cliente aún no la ha enviado: espera a que lo haga o desactiva su enlace y rellénala vosotros.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
  });

  test("sin la migración (el alta no trae las columnas nuevas): aviso con el SQL, sin editor", async () => {
    const vieja: Record<string, unknown> = enviada();
    for (const k of ["editada_por", "editada_en", "rellenada_por_equipo", "servicios"]) delete vieja[k];
    m.getAltaPorMarca.mockResolvedValue(vieja);
    await pintar();
    expect(screen.getByText(/docs\/sql\/2026-11-24-fichas-automaticas\.sql/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
  });

  test("sin la migración y sin alta: aviso con el SQL, sin editor", async () => {
    m.getAltaPorMarca.mockResolvedValue(null);
    const vieja: Record<string, unknown> = { ...marca };
    delete vieja.notas_ficha;
    m.requireAccesoMarca.mockResolvedValue({ usuaria, marca: vieja });
    await pintar();
    expect(screen.getByText(/docs\/sql\/2026-11-24-fichas-automaticas\.sql/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
  });

  test("si falla la lectura del alta: aviso, sin tumbar la página", async () => {
    m.getAltaPorMarca.mockRejectedValue(new Error("caída"));
    await pintar();
    expect(screen.getByText(/No se pudo leer el alta/)).toBeInTheDocument();
  });
});
