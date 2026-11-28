import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  getMarcaPorSlug: vi.fn(),
  buscarLeadWeb: vi.fn(),
  crearLeadWeb: vi.fn(),
  crearLeads: vi.fn(),
  mezclarExtraLead: vi.fn(),
  registrarActividad: vi.fn(),
  firmarSubida: vi.fn(),
  infoArchivo: vi.fn(),
  borrarArchivos: vi.fn(),
  avisar: vi.fn(),
  esEnvioDeBot: vi.fn(),
  ip: "1.1.1.1",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ventas/db", () => ({
  getMarcaPorSlug: m.getMarcaPorSlug,
  buscarLeadWeb: m.buscarLeadWeb,
  crearLeadWeb: m.crearLeadWeb,
  crearLeads: m.crearLeads,
  mezclarExtraLead: m.mezclarExtraLead,
  registrarActividad: m.registrarActividad,
}));
vi.mock("@/lib/altas/db", () => ({ firmarSubida: m.firmarSubida, infoArchivo: m.infoArchivo, borrarArchivos: m.borrarArchivos }));
vi.mock("@/lib/whatsapp/aviso-email", () => ({ enviarAvisoRequisitosWeb: m.avisar }));
vi.mock("@/lib/antispam", () => ({ esEnvioDeBot: m.esEnvioDeBot, MENSAJE_BOT: "No hemos podido verificar el envío." }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": m.ip }) }));

import { enviarRequisitosAction, pedirSubidaRequisitosAction } from "../requisitos-web-action";

const ENVIO = "11111111-2222-4333-8444-555555555555";
const UUID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const RUTA_LOGO = `requisitos-web/${ENVIO}/logo/${UUID}-logo.svg`;
const RUTA_FOTO = `requisitos-web/${ENVIO}/fotos/${UUID}-local.jpg`;
const MARCA = { id: "marca-dinkbit", slug: "dinkbit", estado: "activa" };
const LEAD = { id: "lead-1", marca_id: "marca-dinkbit", negocio: "Peluquería Lola", telefono: "+34612398457", extra: { redes: "@lola" } };

function fd(extra: Record<string, string> = {}, archivos: unknown[] = []) {
  const f = new FormData();
  const datos: Record<string, string> = {
    negocio: "Peluquería Lola, en Getafe",
    servicios: "Cortes, mechas, peinados de novia",
    telefono: "612 398 457",
    privacidad: "on",
    website: "",
    formLoadedAt: String(Date.now() - 60_000),
    envioId: ENVIO,
    archivos: JSON.stringify(archivos),
    ...extra,
  };
  Object.entries(datos).forEach(([k, v]) => f.append(k, v));
  return f;
}

let ipN = 0;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.ip = `10.0.0.${++ipN}`; // el limitador vive en memoria del módulo
  m.getMarcaPorSlug.mockReset().mockResolvedValue(MARCA);
  m.buscarLeadWeb.mockReset().mockResolvedValue(null);
  m.crearLeadWeb.mockReset().mockResolvedValue({ ok: true, id: "lead-nuevo" });
  m.crearLeads.mockReset().mockResolvedValue({ ok: true, creados: 1 });
  m.mezclarExtraLead.mockReset().mockResolvedValue({ ok: true });
  m.registrarActividad.mockReset().mockResolvedValue({ ok: true });
  m.firmarSubida.mockReset().mockResolvedValue({ ok: true, url: "https://firmada" });
  m.infoArchivo.mockReset().mockResolvedValue({ estado: "ok", tamano: 1000, tipo: "image/jpeg" });
  m.borrarArchivos.mockReset().mockResolvedValue(undefined);
  m.avisar.mockReset().mockResolvedValue(undefined);
  m.esEnvioDeBot.mockReset().mockResolvedValue(false);
});

function nadaGuardado() {
  expect(m.crearLeadWeb).not.toHaveBeenCalled();
  expect(m.crearLeads).not.toHaveBeenCalled();
  expect(m.mezclarExtraLead).not.toHaveBeenCalled();
  expect(m.registrarActividad).not.toHaveBeenCalled();
  expect(m.avisar).not.toHaveBeenCalled();
}

describe("enviarRequisitosAction", () => {
  test("lead existente por teléfono: guarda en extra.requisitos_web, apunta nota y no crea otro", async () => {
    m.buscarLeadWeb.mockResolvedValue(LEAD);
    const r = await enviarRequisitosAction(fd({}, [{ campo: "logo", ruta: RUTA_LOGO, nombre: "Logo.svg" }]));
    expect(r).toEqual({ ok: true });
    expect(m.buscarLeadWeb).toHaveBeenCalledWith("marca-dinkbit", { telefono: "612 398 457" });
    expect(m.crearLeadWeb).not.toHaveBeenCalled();
    expect(m.crearLeads).not.toHaveBeenCalled();
    const [leadId, cambios] = m.mezclarExtraLead.mock.calls[0];
    expect(leadId).toBe("lead-1");
    expect(cambios.requisitos_web).toMatchObject({
      negocio: "Peluquería Lola, en Getafe",
      servicios: "Cortes, mechas, peinados de novia",
      telefono: "612 398 457",
      archivos: [{ campo: "logo", ruta: RUTA_LOGO, nombre: "Logo.svg", tamano: 1000 }],
    });
    expect(m.registrarActividad).toHaveBeenCalledTimes(1);
    expect(m.registrarActividad.mock.calls[0][0]).toMatchObject({ leadId: "lead-1", tipo: "nota", usuariaId: null });
    expect(m.registrarActividad.mock.calls[0][0].nota).toContain("Cortes, mechas");
  });

  test("sin lead: crea uno de dinkbit con origen web y origen_detalle «tu-web-gratis»", async () => {
    const r = await enviarRequisitosAction(fd());
    expect(r).toEqual({ ok: true });
    expect(m.crearLeadWeb).toHaveBeenCalledTimes(1);
    const [marcaId, lead] = m.crearLeadWeb.mock.calls[0];
    expect(marcaId).toBe("marca-dinkbit");
    expect(lead).toMatchObject({ negocio: "Peluquería Lola, en Getafe", telefono: "612 398 457", origen: "web", origen_detalle: "tu-web-gratis" });
    expect(lead.extra.requisitos_web).toMatchObject({ servicios: "Cortes, mechas, peinados de novia", archivos: [] });
    expect(m.registrarActividad.mock.calls[0][0]).toMatchObject({ leadId: "lead-nuevo", tipo: "nota" });
  });

  test("avisa a Paula con el lead y la nota", async () => {
    await enviarRequisitosAction(fd());
    expect(m.avisar).toHaveBeenCalledTimes(1);
    const [leadId, nota] = m.avisar.mock.calls[0];
    expect(leadId).toBe("lead-nuevo");
    expect(nota).toContain("Peluquería Lola");
  });

  test("un fallo del aviso no tumba el envío", async () => {
    m.avisar.mockRejectedValue(new Error("resend caído"));
    expect(await enviarRequisitosAction(fd())).toEqual({ ok: true });
  });

  test("sin columna extra: los datos van a la nota y nada rompe", async () => {
    m.buscarLeadWeb.mockResolvedValue(LEAD);
    m.mezclarExtraLead.mockResolvedValue({ ok: false, faltaColumna: true, error: "falta extra" });
    const r = await enviarRequisitosAction(fd({}, [{ campo: "fotos", ruta: RUTA_FOTO, nombre: "local.jpg" }]));
    expect(r).toEqual({ ok: true });
    const nota = m.registrarActividad.mock.calls[0][0].nota as string;
    expect(nota).toContain("Peluquería Lola, en Getafe");
    expect(nota).toContain("Cortes, mechas, peinados de novia");
    expect(nota).toContain(RUTA_FOTO);
    expect(m.avisar).toHaveBeenCalled();
  });

  test("sin la RPC nueva (migración pendiente): crea con la antigua y lo vuelve a buscar", async () => {
    m.crearLeadWeb.mockResolvedValue({ ok: false, error: "no existe", faltaMigracion: true });
    m.buscarLeadWeb.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...LEAD, id: "lead-antiguo" });
    m.mezclarExtraLead.mockResolvedValue({ ok: false, faltaColumna: true, error: "falta extra" });
    expect(await enviarRequisitosAction(fd())).toEqual({ ok: true });
    expect(m.crearLeads).toHaveBeenCalledWith(expect.objectContaining({ marcaId: "marca-dinkbit", origen: "web", origenDetalle: "tu-web-gratis" }));
    expect(m.registrarActividad.mock.calls[0][0]).toMatchObject({ leadId: "lead-antiguo" });
  });

  test("otro envío se adelantó con el mismo teléfono (duplicado): se une a ese lead", async () => {
    m.crearLeadWeb.mockResolvedValue({ ok: false, error: "duplicado" });
    m.buscarLeadWeb.mockResolvedValueOnce(null).mockResolvedValueOnce(LEAD);
    expect(await enviarRequisitosAction(fd())).toEqual({ ok: true });
    expect(m.crearLeadWeb).toHaveBeenCalledTimes(1);
    expect(m.mezclarExtraLead.mock.calls[0][0]).toBe("lead-1");
  });

  test("campo trampa relleno: se descarta sin crear lead", async () => {
    const r = await enviarRequisitosAction(fd({ website: "http://spam" }));
    expect(r.ok).toBe(false);
    nadaGuardado();
    expect(m.buscarLeadWeb).not.toHaveBeenCalled();
  });

  test("envío instantáneo: se descarta sin crear lead", async () => {
    const r = await enviarRequisitosAction(fd({ formLoadedAt: String(Date.now()) }));
    expect(r.ok).toBe(false);
    nadaGuardado();
  });

  test("teléfono con patrón de bot (antispam común): se descarta", async () => {
    m.esEnvioDeBot.mockResolvedValue(true);
    const r = await enviarRequisitosAction(fd());
    expect(r).toEqual({ ok: false, error: "No hemos podido verificar el envío." });
    nadaGuardado();
  });

  test("datos inválidos: error y nada guardado", async () => {
    const r = await enviarRequisitosAction(fd({ servicios: "" }));
    expect(r.ok).toBe(false);
    nadaGuardado();
  });

  test.each([
    ["de otro envío", `requisitos-web/99999999-2222-4333-8444-555555555555/fotos/${UUID}-local.jpg`],
    ["con ..", `requisitos-web/${ENVIO}/fotos/../../otro/${UUID}-local.jpg`],
    ["de un alta de cliente", `${ENVIO}/diseno/${UUID}-local.jpg`],
  ])("ruta de archivo manipulada (%s): rechazada, sin lead", async (_caso, ruta) => {
    const r = await enviarRequisitosAction(fd({}, [{ campo: "fotos", ruta, nombre: "x.jpg" }]));
    expect(r.ok).toBe(false);
    nadaGuardado();
    expect(m.infoArchivo).not.toHaveBeenCalled();
  });

  test("lista de archivos que no es JSON: rechazada", async () => {
    const f = fd();
    f.set("archivos", "{no json");
    expect((await enviarRequisitosAction(f)).ok).toBe(false);
    nadaGuardado();
  });

  test("más de 5 fotos o más de 1 logo: rechazado", async () => {
    const fotos = Array.from({ length: 6 }, (_, i) => ({
      campo: "fotos",
      ruta: `requisitos-web/${ENVIO}/fotos/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee${i}-f.jpg`,
      nombre: `f${i}.jpg`,
    }));
    expect((await enviarRequisitosAction(fd({}, fotos))).ok).toBe(false);
    const logos = [
      { campo: "logo", ruta: RUTA_LOGO, nombre: "a.svg" },
      { campo: "logo", ruta: `requisitos-web/${ENVIO}/logo/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee-b.svg`, nombre: "b.svg" },
    ];
    expect((await enviarRequisitosAction(fd({}, logos))).ok).toBe(false);
    nadaGuardado();
  });

  test("archivo que no se llegó a subir: error claro y sin lead", async () => {
    m.infoArchivo.mockResolvedValue({ estado: "no_existe" });
    const r = await enviarRequisitosAction(fd({}, [{ campo: "fotos", ruta: RUTA_FOTO, nombre: "local.jpg" }]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("local.jpg");
    nadaGuardado();
  });

  test("archivo subido de más de 20 MB: se borra y se rechaza", async () => {
    m.infoArchivo.mockResolvedValue({ estado: "ok", tamano: 21 * 1024 * 1024, tipo: "image/jpeg" });
    const r = await enviarRequisitosAction(fd({}, [{ campo: "fotos", ruta: RUTA_FOTO, nombre: "local.jpg" }]));
    expect(r.ok).toBe(false);
    expect(m.borrarArchivos).toHaveBeenCalledWith([RUTA_FOTO]);
    nadaGuardado();
  });

  test("sin la marca dinkbit: error, sin lead", async () => {
    m.getMarcaPorSlug.mockResolvedValue(null);
    const r = await enviarRequisitosAction(fd());
    expect(r.ok).toBe(false);
    nadaGuardado();
  });
});

describe("pedirSubidaRequisitosAction", () => {
  test("firma la subida bajo requisitos-web/<envío>/<campo>/", async () => {
    const r = await pedirSubidaRequisitosAction(ENVIO, { campo: "fotos", nombre: "Mi Local.JPG", tamano: 5000, tipo: "image/jpeg" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ruta).toMatch(new RegExp(`^requisitos-web/${ENVIO}/fotos/[0-9a-f-]{36}-mi-local\\.jpg$`));
      expect(r.url).toBe("https://firmada");
    }
    expect(m.firmarSubida).toHaveBeenCalledWith(r.ok ? r.ruta : "");
  });

  test("envío que no es un uuid: no firma", async () => {
    const r = await pedirSubidaRequisitosAction("../../altas", { campo: "fotos", nombre: "a.jpg", tamano: 5000, tipo: "image/jpeg" });
    expect(r.ok).toBe(false);
    expect(m.firmarSubida).not.toHaveBeenCalled();
  });

  test("tipo o tamaño no permitidos: no firma", async () => {
    expect((await pedirSubidaRequisitosAction(ENVIO, { campo: "fotos", nombre: "a.exe", tamano: 5000, tipo: "" })).ok).toBe(false);
    expect((await pedirSubidaRequisitosAction(ENVIO, { campo: "logo", nombre: "a.svg", tamano: 25 * 1024 * 1024, tipo: "image/svg+xml" })).ok).toBe(false);
    expect((await pedirSubidaRequisitosAction(ENVIO, { campo: "manual", nombre: "a.pdf", tamano: 5000, tipo: "application/pdf" })).ok).toBe(false);
    expect(m.firmarSubida).not.toHaveBeenCalled();
  });

  test("ráfaga desde la misma IP: a partir de cierto número deja de firmar", async () => {
    let firmadas = 0;
    for (let i = 0; i < 40; i++) {
      const r = await pedirSubidaRequisitosAction(ENVIO, { campo: "fotos", nombre: "a.jpg", tamano: 5000, tipo: "image/jpeg" });
      if (r.ok) firmadas++;
    }
    expect(firmadas).toBeGreaterThan(0);
    expect(firmadas).toBeLessThan(40);
  });
});
