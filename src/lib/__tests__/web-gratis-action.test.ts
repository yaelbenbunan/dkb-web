import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  buscarLeadWeb: vi.fn(),
  crearLeadWeb: vi.fn(),
  mezclarExtraLead: vi.fn(),
  actualizarLeadWeb: vi.fn(),
  registrarActividad: vi.fn(),
  infoArchivo: vi.fn(),
  avisar: vi.fn(),
  acuse: vi.fn(),
  meta: vi.fn(),
  bot: vi.fn(),
  ip: "",
  extra: {} as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ventas/db", () => ({
  getMarcaPorSlug: async () => ({ id: "marca-dinkbit", slug: "dinkbit" }),
  buscarLeadWeb: m.buscarLeadWeb,
  crearLeadWeb: m.crearLeadWeb,
  crearLeads: vi.fn(),
  mezclarExtraLead: m.mezclarExtraLead,
  actualizarLeadWeb: m.actualizarLeadWeb,
  registrarActividad: m.registrarActividad,
}));
vi.mock("@/lib/altas/db", () => ({ infoArchivo: m.infoArchivo, borrarArchivos: vi.fn() }));
vi.mock("@/lib/whatsapp/aviso-email", () => ({ enviarAvisoRequisitosWeb: m.avisar }));
vi.mock("@/lib/lead-autoresponder", () => ({ sendLeadAutoresponder: m.acuse }));
vi.mock("@/lib/meta-capi", () => ({ sendMetaLead: m.meta }));
vi.mock("@/lib/antispam", () => ({ esEnvioDeBot: m.bot, MENSAJE_BOT: "bot" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": m.ip, "user-agent": "UA" }),
  cookies: async () => ({ get: (k: string) => (k === "_fbc" ? { value: "fbc1" } : undefined) }),
}));

import { RESPUESTAS_VACIAS } from "../web-gratis";
import { enviarWebGratisAction } from "../web-gratis-action";

const ENVIO = "11111111-2222-4333-8444-555555555555";
const RUTA = `requisitos-web/2026-12-01/${ENVIO}_logo_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee-logo.png`;
const WEB = { ...RESPUESTAS_VACIAS, para_que: "negocio", tiene_web: "si", url_web: "lola.es", objetivos: ["reservas"], cuando: "ya", coste: "si" };
const REDES = { ...WEB, tiene_web: "no", redes_al_dia: "si", instagram: "@lola" };
const NADA = { ...WEB, tiene_web: "no", redes_al_dia: "no", que_haces: "Peluquería en Getafe", servicios: "Cortes", estilo: "moderno" };
const LEAD = { id: "lead-1", negocio: "Lola", contacto: "Lola P.", telefono: "612398457", email: null, web: null, consentimiento: false, archivado: true };

function fd(respuestas: unknown = WEB, extra: Record<string, string> = {}) {
  const f = new FormData();
  Object.entries({
    nombre: "Lola Pérez",
    empresa: "Peluquería Lola",
    telefono: "612 398 457",
    email: "lola@lola.es",
    acepta: "on",
    website: "",
    formLoadedAt: String(Date.now() - 60_000),
    envioId: ENVIO,
    eventId: "ev1",
    pageUrl: "https://www.dinkbit.es/web-gratis",
    respuestas: JSON.stringify(respuestas),
    ...extra,
  }).forEach(([k, v]) => f.append(k, v));
  return f;
}

let n = 0;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.ip = `10.1.0.${++n}`;
  m.extra = {};
  m.buscarLeadWeb.mockReset().mockResolvedValue(null);
  m.crearLeadWeb.mockReset().mockResolvedValue({ ok: true, id: "nuevo" });
  m.mezclarExtraLead.mockReset().mockImplementation(async (_id: string, c: (e: Record<string, unknown>) => Record<string, unknown>) => {
    m.extra = { ...m.extra, ...c(m.extra) };
    return { ok: true };
  });
  m.actualizarLeadWeb.mockReset().mockResolvedValue({ ok: true });
  m.registrarActividad.mockReset().mockResolvedValue({ ok: true });
  m.infoArchivo.mockReset().mockResolvedValue({ estado: "ok", tamano: 10, tipo: "image/png" });
  for (const f of [m.avisar, m.acuse, m.meta]) f.mockReset().mockResolvedValue({ ok: true });
  m.bot.mockReset().mockResolvedValue(false);
});

const sinLeadNiConversion = () => {
  for (const f of [m.crearLeadWeb, m.mezclarExtraLead, m.meta, m.acuse, m.avisar]) expect(f).not.toHaveBeenCalled();
};

describe("enviarWebGratisAction", () => {
  test("lead nuevo: se guarda con su anuncio y cuenta una conversión con el mismo eventId", async () => {
    const utms = { utm_source: "meta", utm_campaign: "Web gratis dic", utm_term: "Conjunto 1", utm_content: "Anuncio azul" };
    expect(await enviarWebGratisAction(fd(WEB, utms))).toEqual({ ok: true });
    expect(m.crearLeadWeb.mock.calls[0][1]).toMatchObject({
      negocio: "Peluquería Lola",
      contacto: "Lola Pérez",
      email: "lola@lola.es",
      web: "https://lola.es/",
      origen: "web",
      origen_detalle: "web-gratis",
      canal: "Meta",
      campana: "Web gratis dic",
      consentimiento: false,
      extra: { adset_name: "Conjunto 1", ad_name: "Anuncio azul", requisitos_web: { detalles: expect.any(Array) } },
    });
    expect(m.meta).toHaveBeenCalledTimes(1);
    expect(m.meta.mock.calls[0][0]).toMatchObject({ eventId: "ev1", email: "lola@lola.es", fbc: "fbc1" });
    expect(m.registrarActividad.mock.calls[0][0].nota).toContain("Reservas o citas");
    expect(m.avisar).toHaveBeenCalledTimes(1);
    expect(m.acuse).toHaveBeenCalledTimes(1);
  });

  test("los dos filtros no crean lead ni conversión", async () => {
    expect((await enviarWebGratisAction(fd({ ...WEB, cuando: "mirando" }))).ok).toBe(false);
    expect((await enviarWebGratisAction(fd({ ...WEB, coste: "no" }))).ok).toBe(false);
    sinLeadNiConversion();
  });

  test("trampa o bot: no guarda nada", async () => {
    expect((await enviarWebGratisAction(fd(WEB, { website: "x" }))).ok).toBe(false);
    m.bot.mockResolvedValue(true);
    expect(await enviarWebGratisAction(fd())).toEqual({ ok: false, error: "bot" });
    sinLeadNiConversion();
  });

  test("si no se guarda el lead, no hay conversión ni correos", async () => {
    m.crearLeadWeb.mockResolvedValue({ ok: false, error: "caída" });
    expect((await enviarWebGratisAction(fd())).ok).toBe(false);
    for (const f of [m.meta, m.acuse, m.avisar]) expect(f).not.toHaveBeenCalled();
  });

  test("lead que ya estaba (mismo teléfono): solo sale del archivo; contacto, web, redes y consentimiento no se tocan", async () => {
    m.buscarLeadWeb.mockResolvedValue({ ...LEAD, contacto: null });
    expect(await enviarWebGratisAction(fd(REDES, { consent: "on" }))).toEqual({ ok: true });
    expect(await enviarWebGratisAction(fd(WEB, { consent: "on" }))).toEqual({ ok: true });
    expect(m.crearLeadWeb).not.toHaveBeenCalled();
    for (const llamada of m.actualizarLeadWeb.mock.calls) expect(llamada).toEqual(["lead-1", { archivado: false }]);
    expect(m.extra.redes).toBeUndefined();
    expect(m.extra.requisitos_web).toBeTruthy();
    const nota = m.registrarActividad.mock.calls[0][0].nota as string;
    expect(nota).toContain("Datos sin verificar");
    expect(nota).toContain("lola@lola.es");
    expect(nota).toContain("comerciales en ese email: sí");
  });

  test("encontrado por email: no se le pone el teléfono enviado, que queda en la nota", async () => {
    m.buscarLeadWeb.mockImplementation(async (_id: string, c: { email?: string }) =>
      c.email ? { ...LEAD, archivado: false, telefono: null, email: "lola@lola.es" } : null,
    );
    expect(await enviarWebGratisAction(fd())).toEqual({ ok: true });
    expect(m.crearLeadWeb).not.toHaveBeenCalled();
    expect(m.actualizarLeadWeb).not.toHaveBeenCalled();
    expect(m.registrarActividad.mock.calls[0][0].nota).toContain("612 398 457");
  });

  test("el acuse a un email distinto no se apunta en la ficha que ya estaba", async () => {
    m.buscarLeadWeb.mockResolvedValue({ ...LEAD, email: "la-de-verdad@lola.es" });
    await enviarWebGratisAction(fd());
    expect(m.acuse.mock.calls[0][0]).toMatchObject({ leadId: null, to: "lola@lola.es" });
    m.buscarLeadWeb.mockResolvedValue({ ...LEAD, email: "Lola@lola.es" });
    await enviarWebGratisAction(fd());
    expect(m.acuse.mock.calls[1][0]).toMatchObject({ leadId: "lead-1" });
  });

  test("la respuesta es la misma exista o no el lead", async () => {
    const nuevo = await enviarWebGratisAction(fd());
    m.buscarLeadWeb.mockResolvedValue(LEAD);
    expect(await enviarWebGratisAction(fd())).toEqual(nuevo);
  });

  test("los archivos solo cuentan en la rama que los pide, y las rutas ajenas se rechazan", async () => {
    const archivos = JSON.stringify([{ campo: "logo", ruta: RUTA, nombre: "logo.png" }]);
    await enviarWebGratisAction(fd(WEB, { archivos }));
    expect(m.crearLeadWeb.mock.calls[0][1].extra.requisitos_web.archivos).toEqual([]);
    await enviarWebGratisAction(fd(NADA, { archivos }));
    expect(m.crearLeadWeb.mock.calls[1][1].extra.requisitos_web.archivos).toHaveLength(1);
    const ajena = JSON.stringify([{ campo: "logo", ruta: "otro/../secreto.png", nombre: "x" }]);
    expect(await enviarWebGratisAction(fd(NADA, { archivos: ajena }))).toMatchObject({ ok: false, paso: "imagen" });
  });

  test("que fallen la nota, los correos o Meta no tumba el envío", async () => {
    for (const f of [m.registrarActividad, m.avisar, m.acuse, m.meta]) f.mockRejectedValue(new Error("caído"));
    expect(await enviarWebGratisAction(fd())).toEqual({ ok: true });
  });
});
