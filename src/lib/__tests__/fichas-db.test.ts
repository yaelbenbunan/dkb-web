import { beforeEach, describe, expect, test, vi } from "vitest";

/** Cliente de Supabase de mentira: cada consulta apunta lo que se le pide y devuelve la siguiente respuesta de la cola. */
const s = vi.hoisted(() => ({
  respuestas: [] as unknown[],
  consultas: [] as { tabla: string; op: string; valores?: unknown; filtros: [string, string, unknown][] }[],
  createSignedUrl: vi.fn(),
}));
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => ({
    from: (tabla: string) => {
      const q = { tabla, op: "select", valores: undefined as unknown, filtros: [] as [string, string, unknown][] };
      s.consultas.push(q);
      const cadena: Record<string, unknown> = {};
      const fin = () => Promise.resolve(s.respuestas.shift());
      const filtro = (tipo: string) => (c: string, v: unknown) => (q.filtros.push([tipo, c, v]), cadena);
      Object.assign(cadena, {
        select: () => cadena,
        insert: (v: unknown) => ((q.op = "insert"), (q.valores = v), cadena),
        update: (v: unknown) => ((q.op = "update"), (q.valores = v), cadena),
        delete: () => ((q.op = "delete"), cadena),
        eq: filtro("eq"),
        is: filtro("is"),
        in: filtro("in"),
        not: (c: string, o: string, v: unknown) => (q.filtros.push([`not.${o}`, c, v]), cadena),
        order: () => cadena,
        single: fin,
        maybeSingle: fin,
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => fin().then(ok, ko),
      });
      return cadena;
    },
    storage: { from: () => ({ createSignedUrl: s.createSignedUrl }) },
  }),
}));

import { crearAlta, guardarEdicionEquipo, setServiciosAlta } from "@/lib/altas/db";
import { crearMarcaDesdeLead, getMarcaPorLeadOrigen, listLeadsClienteSinFicha, setNotasFicha, unirMarcaALead, SQL_FICHAS_AUTO } from "@/lib/ventas/db";
import { firmarDescargasFicha, marcarPresupuesto, registrarArchivoFicha } from "@/lib/ventas/archivos-ficha-db";

beforeEach(() => {
  s.respuestas = [];
  s.consultas = [];
  s.createSignedUrl.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("marcas desde un lead", () => {
  test("crearMarcaDesdeLead: el choque del índice único es «ya existe»", async () => {
    s.respuestas = [{ data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "ventas_marcas_lead_origen_unico"' } }];
    expect(await crearMarcaDesdeLead({ nombre: "A", slug: "a", leadId: "l1" })).toMatchObject({ ok: false, yaExiste: true });
  });

  test("crearMarcaDesdeLead: un choque de slug no es «ya existe»", async () => {
    s.respuestas = [{ data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "ventas_marcas_slug_key"' } }];
    const r = await crearMarcaDesdeLead({ nombre: "A", slug: "a", leadId: "l1" });
    expect(r).toMatchObject({ ok: false });
    expect((r as { yaExiste?: true }).yaExiste).toBeUndefined();
  });

  test("crearMarcaDesdeLead: sin la columna, avisa del SQL que falta", async () => {
    s.respuestas = [{ data: null, error: { code: "42703", message: "column lead_origen_id does not exist" } }];
    const r = await crearMarcaDesdeLead({ nombre: "A", slug: "a", leadId: "l1" });
    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toContain(SQL_FICHAS_AUTO);
  });

  test("crearMarcaDesdeLead: guarda el lead de origen", async () => {
    s.respuestas = [{ data: { id: "m1" }, error: null }];
    expect(await crearMarcaDesdeLead({ nombre: "A", slug: "a", leadId: "l1" })).toEqual({ ok: true, marca: { id: "m1" } });
    expect(s.consultas[0].valores).toEqual({ nombre: "A", slug: "a", lead_origen_id: "l1" });
  });

  test("getMarcaPorLeadOrigen: sin la columna (42703) devuelve null", async () => {
    s.respuestas = [{ data: null, error: { code: "42703", message: "no existe" } }];
    expect(await getMarcaPorLeadOrigen("l1")).toBeNull();
  });

  test("getMarcaPorLeadOrigen: otros errores se lanzan", async () => {
    s.respuestas = [{ data: null, error: { code: "08006", message: "red" } }];
    await expect(getMarcaPorLeadOrigen("l1")).rejects.toThrow();
  });

  test("unirMarcaALead solo une si no tenía lead de origen", async () => {
    s.respuestas = [{ data: [{ id: "m1" }], error: null }];
    expect(await unirMarcaALead("m1", "l1")).toEqual({ ok: true });
    expect(s.consultas[0].valores).toEqual({ lead_origen_id: "l1" });
    expect(s.consultas[0].filtros).toContainEqual(["is", "lead_origen_id", null]);
  });

  test("unirMarcaALead: sin filas es que ya tenía lead", async () => {
    s.respuestas = [{ data: [], error: null }];
    expect(await unirMarcaALead("m1", "l1")).toMatchObject({ ok: false });
  });

  test("setNotasFicha guarda quién y cuándo", async () => {
    s.respuestas = [{ error: null }];
    expect(await setNotasFicha("m1", "hola", "u1")).toEqual({ ok: true });
    expect(s.consultas[0].valores).toMatchObject({ notas_ficha: "hola", notas_ficha_editadas_por: "u1" });
    expect(typeof (s.consultas[0].valores as Record<string, unknown>).notas_ficha_editadas_en).toBe("string");
  });

  test("listLeadsClienteSinFicha descarta los que ya tienen ficha", async () => {
    s.respuestas = [
      { data: [{ id: "l1" }, { id: "l2" }], error: null },
      { data: [{ lead_origen_id: "l1" }], error: null },
    ];
    expect(await listLeadsClienteSinFicha("dk")).toEqual([{ id: "l2" }]);
  });

  test("listLeadsClienteSinFicha: sin la columna, todos los clientes", async () => {
    s.respuestas = [
      { data: [{ id: "l1" }], error: null },
      { data: null, error: { code: "42703", message: "no existe" } },
    ];
    expect(await listLeadsClienteSinFicha("dk")).toEqual([{ id: "l1" }]);
  });
});

describe("altas", () => {
  test("guardarEdicionEquipo manda activa:false, editada_por y editada_en", async () => {
    s.respuestas = [{ data: [{ id: "a1" }], error: null }];
    expect(await guardarEdicionEquipo("a1", { nombre: "x" } as never, "u1")).toEqual({ ok: true });
    const v = s.consultas[0].valores as Record<string, unknown>;
    expect(v).toMatchObject({ respuestas: { nombre: "x" }, activa: false, editada_por: "u1" });
    expect(typeof v.editada_en).toBe("string");
  });

  test("guardarEdicionEquipo con rellenada: la da por enviada por el equipo, solo si seguía sin enviar", async () => {
    s.respuestas = [{ data: [{ id: "a1" }], error: null }];
    expect(await guardarEdicionEquipo("a1", { nombre: "x" } as never, "u1", { rellenada: true })).toEqual({ ok: true });
    const v = s.consultas[0].valores as Record<string, unknown>;
    expect(v).toMatchObject({ activa: false, editada_por: "u1", rellenada_por_equipo: true });
    expect(typeof v.enviada_en).toBe("string");
    expect(s.consultas[0].filtros).toContainEqual(["is", "enviada_en", null]);
  });

  test("guardarEdicionEquipo de un alta enviada filtra por la fecha de envío leída", async () => {
    s.respuestas = [{ data: [{ id: "a1" }], error: null }];
    expect(await guardarEdicionEquipo("a1", { nombre: "x" } as never, "u1", { enviadaPrevia: "2026-11-20T10:00:00Z" })).toEqual({ ok: true });
    expect(s.consultas[0].filtros).toContainEqual(["eq", "enviada_en", "2026-11-20T10:00:00Z"]);
  });

  test("guardarEdicionEquipo: si el cliente reenvió (0 filas), pide recargar", async () => {
    s.respuestas = [{ data: [], error: null }];
    const r = await guardarEdicionEquipo("a1", { nombre: "x" } as never, "u1", { enviadaPrevia: "2026-11-20T10:00:00Z" });
    expect(r).toEqual({ ok: false, error: "El cliente acaba de reenviar el alta: recarga la página para ver sus cambios antes de editar." });
  });

  test("crearAlta sin servicios no manda la clave (funciona sin migración)", async () => {
    s.respuestas = [{ data: { id: "a1" }, error: null }];
    await crearAlta({ cliente: "C", token: "t", creadaPor: "u1" });
    const v = s.consultas[0].valores as Record<string, unknown>;
    expect(v).toEqual({ cliente: "C", token: "t", creada_por: "u1" });
    expect("servicios" in v).toBe(false);
  });

  test("crearAlta con servicios y el resto de opcionales los manda", async () => {
    s.respuestas = [{ data: { id: "a1" }, error: null }];
    await crearAlta({ cliente: "C", token: "t", creadaPor: "u1", servicios: ["web"], marcaId: "m1", rellenadaPorEquipo: true, respuestas: { a: "b" } as never, enviadaEn: "2026-11-24T10:00:00Z", activa: false });
    expect(s.consultas[0].valores).toMatchObject({
      servicios: ["web"],
      marca_id: "m1",
      rellenada_por_equipo: true,
      respuestas: { a: "b" },
      enviada_en: "2026-11-24T10:00:00Z",
      activa: false,
    });
  });

  test("crearAlta sin migración cita el SQL nuevo cuando se pidieron servicios", async () => {
    s.respuestas = [{ data: null, error: { code: "42703", message: "no existe" } }];
    const r = await crearAlta({ cliente: "C", token: "t", creadaPor: "u1", servicios: ["web"] });
    expect((r as { error: string }).error).toContain(SQL_FICHAS_AUTO);
  });

  test("setServiciosAlta", async () => {
    s.respuestas = [{ error: null }];
    expect(await setServiciosAlta("a1", ["web"])).toEqual({ ok: true });
    expect(s.consultas[0].valores).toEqual({ servicios: ["web"] });
  });
});

describe("archivos de ficha", () => {
  test("marcarPresupuesto quita el anterior y marca el nuevo", async () => {
    s.respuestas = [{ error: null }, { data: [{ id: "f1" }], error: null }];
    expect(await marcarPresupuesto("f1", "m1")).toEqual({ ok: true });
    expect(s.consultas[0].valores).toEqual({ es_presupuesto: false });
    expect(s.consultas[1].valores).toEqual({ es_presupuesto: true });
  });

  test("marcarPresupuesto: si no se marcó ninguna fila (otra marca o no existe), es un error", async () => {
    s.respuestas = [{ error: null }, { data: [], error: null }];
    expect(await marcarPresupuesto("f-ajeno", "m1")).toMatchObject({ ok: false });
    expect(s.consultas[1].filtros).toEqual([
      ["eq", "id", "f-ajeno"],
      ["eq", "marca_id", "m1"],
    ]);
  });

  test("registrarArchivoFicha devuelve el id de la fila nueva", async () => {
    s.respuestas = [{ data: { id: "f9" }, error: null }];
    const fila = { marca_id: "m1", carpeta: "admin" as const, nombre: "a.pdf", ruta: "r", bytes: 1, tipo_mime: "application/pdf", es_presupuesto: false, subido_por: "u1" };
    expect(await registrarArchivoFicha(fila)).toEqual({ ok: true, id: "f9" });
    expect(s.consultas[0]).toMatchObject({ op: "insert", valores: fila });
  });

  test("registrarArchivoFicha: sin la tabla, avisa del SQL que falta", async () => {
    s.respuestas = [{ data: null, error: { code: "42P01", message: "no existe" } }];
    const r = await registrarArchivoFicha({ marca_id: "m1", carpeta: "admin", nombre: "a", ruta: "r", bytes: 1, tipo_mime: "", es_presupuesto: false, subido_por: null });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining(SQL_FICHAS_AUTO) });
  });

  test("marcarPresupuesto(null) solo quita", async () => {
    s.respuestas = [{ error: null }];
    expect(await marcarPresupuesto(null, "m1")).toEqual({ ok: true });
    expect(s.consultas).toHaveLength(1);
  });

  test("firmarDescargasFicha: por defecto con descarga, con descargar:false sin ella", async () => {
    s.createSignedUrl.mockResolvedValue({ data: { signedUrl: "u" }, error: null });
    await firmarDescargasFicha([{ ruta: "r", nombre: "n.pdf" }]);
    expect(s.createSignedUrl).toHaveBeenLastCalledWith("r", 3600, { download: "n.pdf" });
    const m = await firmarDescargasFicha([{ ruta: "r", nombre: "n.pdf" }], { descargar: false });
    expect(s.createSignedUrl).toHaveBeenLastCalledWith("r", 3600);
    expect(m.get("r")).toBe("u");
  });
});
