import { describe, expect, test, vi } from "vitest";

const desde = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: desde }) }));

import { enlaceVigente, enlaceDesdeCodigo, leadAdmiteComentarios, leadAdmiteVer, numerosSiguientes, rutaPropuesta, superaLimiteTandas } from "../propuesta-db";

const LEAD = "3f2b8c1e-7a4d-4e6b-9c21-5d8e0a1b2c3d";
const ahora = new Date("2026-12-09T12:00:00Z");

describe("rutaPropuesta", () => {
  test("usa el archivo guardado si lo hay; si no, el del envío", () => {
    expect(rutaPropuesta(LEAD, { estado: "entregada", envio: "2026-12-02T13:00:00.000Z", entregada_at: "x" })).toBe(
      `propuestas-web-gratis/${LEAD}/2026-12-02T130000.000Z.html`,
    );
    expect(rutaPropuesta(LEAD, { estado: "entregada", envio: "e", entregada_at: "x", archivo: `propuestas-web-gratis/${LEAD}/v2.html` })).toBe(`propuestas-web-gratis/${LEAD}/v2.html`);
  });
  test("sin propuesta entregada, o con un archivo de otro lead, no hay ruta", () => {
    expect(rutaPropuesta(LEAD, null)).toBeNull();
    expect(rutaPropuesta(LEAD, { estado: "falta_info", envio: "e", pedido_at: "x", preguntas: [] })).toBeNull();
    expect(rutaPropuesta(LEAD, { estado: "entregada", envio: "e", entregada_at: "x", archivo: "propuestas-web-gratis/otro/v.html" })).toBeNull();
  });
});

describe("enlaceVigente", () => {
  test("reutiliza el activo más nuevo y descarta caducados y desactivados", () => {
    const e = enlaceVigente(
      [
        { id: "a", caduca_at: "2026-12-01T00:00:00Z", desactivado_at: null, creado_at: "2026-11-01T00:00:00Z" },
        { id: "b", caduca_at: "2027-01-01T00:00:00Z", desactivado_at: "2026-12-05T00:00:00Z", creado_at: "2026-12-04T00:00:00Z" },
        { id: "c", caduca_at: "2027-01-05T00:00:00Z", desactivado_at: null, creado_at: "2026-12-06T00:00:00Z" },
      ],
      ahora,
    );
    expect(e?.id).toBe("c");
    expect(enlaceVigente([{ id: "a", caduca_at: "2026-12-01T00:00:00Z", desactivado_at: null, creado_at: "x" }], ahora)).toBeNull();
  });
});

describe("tandas", () => {
  test("límite de 10 tandas distintas en 24 h", () => {
    const filas = (n: number) => Array.from({ length: n }, (_, i) => ({ tanda: `t${i}` }));
    expect(superaLimiteTandas(filas(9), "nueva")).toBe(false);
    expect(superaLimiteTandas(filas(10), "nueva")).toBe(true);
    // Repetir una tanda ya enviada no cuenta como otra.
    expect(superaLimiteTandas(filas(10), "t3")).toBe(false);
  });
  test("la numeración sigue a la del lead", () => {
    expect(numerosSiguientes(0, 3)).toEqual([1, 2, 3]);
    expect(numerosSiguientes(7, 2)).toEqual([8, 9]);
  });
});

describe("enlaceDesdeCodigo", () => {
  test("con un código malo no consulta la base", async () => {
    process.env.PROPUESTA_ENLACE_SECRETO = "s".repeat(40);
    expect(await enlaceDesdeCodigo("no-vale", ahora)).toBeNull();
    expect(desde).not.toHaveBeenCalled();
  });
});

describe("leadAdmiteComentarios", () => {
  test("solo en «Revisión del cliente», sin archivar ni excluir", () => {
    expect(leadAdmiteComentarios({ fase: "revision_cliente", archivado: false, excluido: false })).toBe(true);
    for (const fase of ["perdido", "no_interesa", "cliente", "propuesta", "landing_lista"]) {
      expect(leadAdmiteComentarios({ fase, archivado: false, excluido: false })).toBe(false);
    }
    expect(leadAdmiteComentarios({ fase: "revision_cliente", archivado: true, excluido: false })).toBe(false);
    expect(leadAdmiteComentarios({ fase: "revision_cliente", archivado: false, excluido: true })).toBe(false);
    expect(leadAdmiteComentarios(null)).toBe(false);
  });
});

describe("leadAdmiteVer (enlace sin comentarios)", () => {
  test("solo en «Presupuesto enviado» y «Cliente», sin archivar ni excluir", () => {
    const l = { fase: "propuesta", archivado: false, excluido: false };
    expect(leadAdmiteVer(l)).toBe(true);
    expect(leadAdmiteVer({ ...l, fase: "cliente" })).toBe(true);
    expect(leadAdmiteVer({ ...l, fase: "revision_cliente" })).toBe(false);
    expect(leadAdmiteVer({ ...l, fase: "rechazado" })).toBe(false);
    expect(leadAdmiteVer({ ...l, archivado: true })).toBe(false);
    expect(leadAdmiteVer({ ...l, excluido: true })).toBe(false);
    expect(leadAdmiteVer(null)).toBe(false);
  });
});
