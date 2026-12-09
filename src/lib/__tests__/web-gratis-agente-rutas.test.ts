import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({
  listarPendientes: vi.fn(),
  guardarPropuesta: vi.fn(),
  idRevisora: vi.fn(),
  notasDelEquipo: vi.fn(),
  tareaExiste: vi.fn(),
  moverALandingLista: vi.fn(),
  getLead: vi.fn(),
  registrarActividad: vi.fn(),
  crearTarea: vi.fn(),
  mezclarExtraLead: vi.fn(),
  getMarcaPorSlug: vi.fn(),
  enviar: vi.fn(),
}));
vi.mock("@/lib/web-gratis-agente-db", () => ({
  listarPendientes: m.listarPendientes,
  guardarPropuesta: m.guardarPropuesta,
  idRevisora: m.idRevisora,
  notasDelEquipo: m.notasDelEquipo,
  tareaExiste: m.tareaExiste,
  moverALandingLista: m.moverALandingLista,
}));
vi.mock("@/lib/ventas/db", () => ({ getMarcaPorSlug: m.getMarcaPorSlug, getLead: m.getLead, registrarActividad: m.registrarActividad, crearTarea: m.crearTarea, mezclarExtraLead: m.mezclarExtraLead }));
vi.mock("resend", () => ({ Resend: class { emails = { send: m.enviar }; } }));

import { GET } from "@/app/api/web-gratis/agente/pendientes/route";
import { POST as ENTREGAR } from "@/app/api/web-gratis/agente/entregar/route";
import { POST as FALTA } from "@/app/api/web-gratis/agente/falta-info/route";
import { POST as VERSION } from "@/app/api/web-gratis/agente/version/route";

const CLAVE = "clave-del-agente-larga-y-aleatoria";
const LEAD = "3f2b8c1e-7a4d-4e6b-9c21-5d8e0a1b2c3d";
const ENVIO = "2026-12-02T13:00:00.000Z";
const req = (ruta: string, cuerpo?: unknown, clave: string | null = CLAVE) =>
  new NextRequest(`https://www.dinkbit.es/api/web-gratis/agente/${ruta}`, {
    method: cuerpo === undefined ? "GET" : "POST",
    headers: { ...(clave ? { authorization: `Bearer ${clave}` } : {}), "content-type": "application/json" },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
const lead = (c: Record<string, unknown> = {}) => ({
  id: LEAD, marca_id: "m1", negocio: "Bar Sol", contacto: "Ana Ruiz", telefono: "600 11 22 33", email: "j@x.es",
  fase: "nuevo", excluido: false, archivado: false, created_at: ENVIO,
  extra: { requisitos_web: { negocio: "Bar Sol", servicios: "Tapas", telefono: "600 11 22 33", archivos: [], enviado_en: ENVIO, origen: "web-gratis" } },
  ...c,
});
const jpg = Buffer.from("jpg").toString("base64");
const entrega = (c: Record<string, unknown> = {}) => ({
  leadId: LEAD, envio: ENVIO, html: "<!doctype html><html><body>hola</body></html>", capturas: { escritorio: jpg, movil: jpg },
  resumen: "Una barra que se llena.", porConfirmar: ["Horario"], fotos: ["Unsplash · Ana"], ...c,
});

beforeEach(() => {
  vi.stubEnv("WEB_GRATIS_AGENTE_TOKEN", CLAVE);
  vi.stubEnv("WEB_GRATIS_AGENTE_DESDE", "2026-12-02T12:00:00Z");
  vi.stubEnv("AVISO_LEADS_WHATSAPP", "paula.garcia@dinkbit.com,yael@dinkbit.com");
  vi.stubEnv("RESEND_API_KEY", "re_x");
  vi.stubEnv("CONTACT_EMAIL_FROM", "dinkbit <hola@dinkbit.es>");
  vi.stubEnv("WEB_GRATIS_AGENTE_PRUEBA_LEAD", LEAD);
  m.getMarcaPorSlug.mockResolvedValue({ id: "m1", slug: "dinkbit" });
  m.getLead.mockResolvedValue(lead());
  m.notasDelEquipo.mockResolvedValue(new Map());
  m.guardarPropuesta.mockResolvedValue({ ok: true, ruta: "propuestas-web-gratis/x.html" });
  m.idRevisora.mockResolvedValue("paula-id");
  m.tareaExiste.mockResolvedValue(false);
  m.moverALandingLista.mockResolvedValue(true);
  m.registrarActividad.mockResolvedValue({ ok: true });
  m.crearTarea.mockResolvedValue({ ok: true });
  m.mezclarExtraLead.mockResolvedValue({ ok: true });
  m.enviar.mockResolvedValue({ data: { id: "e1" }, error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  Object.values(m).forEach((f) => f.mockReset());
});

describe("acceso", () => {
  test("sin clave configurada, 503 en las tres rutas; con una clave mala, 401", async () => {
    vi.stubEnv("WEB_GRATIS_AGENTE_TOKEN", "");
    expect((await GET(req("pendientes"))).status).toBe(503);
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(503);
    expect((await FALTA(req("falta-info", { leadId: LEAD, envio: ENVIO, preguntas: ["x"] }))).status).toBe(503);
    vi.stubEnv("WEB_GRATIS_AGENTE_TOKEN", CLAVE);
    expect((await GET(req("pendientes", undefined, "otra"))).status).toBe(401);
    expect((await ENTREGAR(req("entregar", entrega(), null))).status).toBe(401);
    expect(m.enviar).not.toHaveBeenCalled();
  });
});

describe("modo prueba y marca", () => {
  test("el modo prueba solo vale para el lead autorizado en el servidor", async () => {
    vi.stubEnv("WEB_GRATIS_AGENTE_PRUEBA_LEAD", "");
    m.listarPendientes.mockResolvedValue([]);
    await GET(req(`pendientes?lead=${LEAD}&prueba=1`));
    expect(m.listarPendientes.mock.calls[0][2]).toBeUndefined();
    expect((await ENTREGAR(req("entregar", entrega({ prueba: true })))).status).toBe(403);
    expect((await FALTA(req("falta-info", { leadId: LEAD, envio: ENVIO, preguntas: ["x"], prueba: true }))).status).toBe(403);
    vi.stubEnv("WEB_GRATIS_AGENTE_PRUEBA_LEAD", "11111111-1111-4111-8111-111111111111");
    expect((await ENTREGAR(req("entregar", entrega({ prueba: true })))).status).toBe(403);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  test("un lead de otra marca da 409, también en prueba", async () => {
    m.getLead.mockResolvedValue(lead({ marca_id: "hydrup" }));
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(409);
    expect((await ENTREGAR(req("entregar", entrega({ prueba: true })))).status).toBe(409);
    expect((await FALTA(req("falta-info", { leadId: LEAD, envio: ENVIO, preguntas: ["x"] }))).status).toBe(409);
    expect(m.enviar).not.toHaveBeenCalled();
  });
});

describe("pendientes", () => {
  test("devuelve los pendientes y solo usa ?lead en modo prueba", async () => {
    m.listarPendientes.mockResolvedValue([{ id: LEAD }]);
    const r = await GET(req(`pendientes?lead=${LEAD}`));
    expect(await r.json()).toEqual({ ok: true, pendientes: [{ id: LEAD }] });
    expect(m.listarPendientes.mock.calls[0][2]).toBeUndefined();
    await GET(req(`pendientes?lead=${LEAD}&prueba=1`));
    expect(m.listarPendientes.mock.calls[1][2]).toBe(LEAD);
  });
});

describe("entregar", () => {
  test("rechaza html grande o que no es html", async () => {
    expect((await ENTREGAR(req("entregar", entrega({ html: "hola" })))).status).toBe(400);
    expect((await ENTREGAR(req("entregar", entrega({ html: "<!doctype html>" + "x".repeat(3_000_001) })))).status).toBe(413);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  test("un lead que no toca da 409: descartado o con otro envío", async () => {
    m.getLead.mockResolvedValue(lead({ fase: "perdido" }));
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(409);
    m.getLead.mockResolvedValue(lead({ archivado: true }));
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(409);
    m.getLead.mockResolvedValue(lead());
    expect((await ENTREGAR(req("entregar", entrega({ envio: "2026-12-01T00:00:00Z" })))).status).toBe(409);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  test("camino feliz: guarda, envía con adjuntos, mueve a Landing lista, crea la tarea y guarda el estado", async () => {
    const r = await ENTREGAR(req("entregar", entrega()));
    expect(r.status).toBe(200);
    expect(m.guardarPropuesta).toHaveBeenCalledWith(LEAD, ENVIO, expect.stringContaining("<!doctype html>"));
    const [correo, opciones] = m.enviar.mock.calls[0];
    expect(correo.to).toEqual(["paula.garcia@dinkbit.com", "yael@dinkbit.com"]);
    expect(correo.subject).toBe("Landing lista para revisar: Bar Sol");
    expect(correo.attachments.map((a: { filename: string }) => a.filename)).toEqual(["bar-sol.html", "captura-escritorio.jpg", "captura-movil.jpg"]);
    expect(correo.html).toContain("web.whatsapp.com/send?phone=34600112233");
    expect(opciones).toEqual({ idempotencyKey: `propuesta-${LEAD}-${ENVIO}` });
    expect(m.moverALandingLista).toHaveBeenCalledWith(LEAD, expect.stringContaining("Aún no se ha avisado al cliente"));
    expect(m.crearTarea).toHaveBeenCalledWith(expect.objectContaining({ leadId: LEAD, asignadaA: "paula-id", titulo: "Revisar landing y pedir cita por WhatsApp", vence: "2026-12-04" }));
    expect(m.mezclarExtraLead.mock.calls[0][1]).toEqual({ propuesta_web: expect.objectContaining({ estado: "entregada", envio: ENVIO }) });
  });

  test("una segunda llamada con el mismo envío no repite email ni tarea", async () => {
    m.getLead.mockResolvedValue(lead({ extra: { ...lead().extra, propuesta_web: { estado: "entregada", envio: ENVIO, entregada_at: "x" } } }));
    const r = await ENTREGAR(req("entregar", entrega()));
    expect(await r.json()).toEqual({ ok: true, yaEntregada: true });
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.crearTarea).not.toHaveBeenCalled();
  });

  test("si la tarea ya existe no se crea otra", async () => {
    m.tareaExiste.mockResolvedValue(true);
    await ENTREGAR(req("entregar", entrega()));
    expect(m.crearTarea).not.toHaveBeenCalled();
  });

  test("si el email falla no se toca el lead", async () => {
    m.enviar.mockResolvedValue({ data: null, error: { message: "caído" } });
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(502);
    expect(m.moverALandingLista).not.toHaveBeenCalled();
    expect(m.crearTarea).not.toHaveBeenCalled();
    expect(m.mezclarExtraLead).not.toHaveBeenCalled();
  });

  test("no retrocede la fase de un lead ya avanzado, pero se lo entrega", async () => {
    m.getLead.mockResolvedValue(lead({ fase: "interesado" }));
    const r = await ENTREGAR(req("entregar", entrega()));
    expect(r.status).toBe(200);
    expect(m.enviar).toHaveBeenCalledTimes(1);
    expect(m.moverALandingLista).not.toHaveBeenCalled();
    expect(m.crearTarea).toHaveBeenCalled();
    expect(m.mezclarExtraLead.mock.calls[0][1]).toEqual({ propuesta_web: expect.objectContaining({ estado: "entregada" }) });
  });

  test("la fase se cambia con una escritura condicional, no con la del panel", async () => {
    await ENTREGAR(req("entregar", entrega()));
    expect(m.moverALandingLista).toHaveBeenCalledWith(LEAD, expect.any(String));
    expect(m.registrarActividad).not.toHaveBeenCalled();
  });

  test("el html entregado lleva una política que impide conexiones y envíos, justo tras el doctype", async () => {
    await ENTREGAR(req("entregar", entrega({ html: "<!doctype html><!-- <head> --><html><head><title>x</title></head><body><form></form></body></html>" })));
    const adjunto = Buffer.from(m.enviar.mock.calls[0][0].attachments[0].content, "base64").toString();
    expect(adjunto.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy" content="')).toBe(true);
    const politica = /content="([^"]*)"/.exec(adjunto)![1];
    for (const regla of ["default-src 'none'", "form-action 'none'", "connect-src 'none'", "base-uri 'none'"]) expect(politica).toContain(regla);
    expect(m.guardarPropuesta.mock.calls[0][2]).toContain("Content-Security-Policy");
  });

  test("rechaza enlaces a webs externas, redirecciones y doctypes incompletos", async () => {
    const malos = [
      '<!doctype html><html><body><a href="https://malo.example/login">Ver</a></body></html>',
      "<!doctype html><html><body><form action=//malo.example></form></body></html>",
      '<!doctype html><html><head><meta http-equiv="refresh" content="0;url=data:text/html,x"></head></html>',
      "<!doctype html<html><body>x</body></html>",
      '<!doctype html><html><body><a href="&#104;ttps&#x3a;&sol;&sol;malo.example">Ver</a></body></html>',
      '<!doctype html><html><body><a href="&#x2f;&#x2f;malo.example">Ver</a></body></html>',
      '<!doctype html><html><body><a href="javascript:location=1">Ver</a></body></html>',
      '<!doctype html><html><body><svg><a xlink:href="//malo.example"></a></svg></body></html>',
      '<!doctype html><html><body><a href="java&#9;script:alert(1)">Ver</a></body></html>',
      "<!doctype html><html><body><a href=\" jav\tascript:x\">Ver</a></body></html>",
      '<!doctype html><html><body><img src="ftp:malo.example/x.png"></body></html>',
      '<!doctype html><html><body><table background="//malo.example/f.png"></table><a ping="/x" href="#a">a</a></body></html>',
    ];
    const bien = '<!doctype html><html><body><a href="#contacto">a</a><img src="data:image/webp;base64,AAAA"><a href="otra.html">b</a></body></html>';
    expect((await ENTREGAR(req("entregar", entrega({ html: bien })))).status).toBe(200);
    m.enviar.mockClear();
    for (const html of malos) expect((await ENTREGAR(req("entregar", entrega({ html })))).status, html).toBe(400);
    expect(m.enviar).not.toHaveBeenCalled();
    const svg = '<!doctype html><html><body><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"></svg></body></html>';
    expect((await ENTREGAR(req("entregar", entrega({ html: svg })))).status).toBe(200);
  });

  test("las destinatarias se limitan a Paula García y Yael aunque cambie la configuración", async () => {
    vi.stubEnv("AVISO_LEADS_WHATSAPP", "paula.garcia@dinkbit.com,otra@dinkbit.com,yael@dinkbit.com");
    await ENTREGAR(req("entregar", entrega()));
    expect(m.enviar.mock.calls[0][0].to).toEqual(["paula.garcia@dinkbit.com", "yael@dinkbit.com"]);
    m.enviar.mockClear();
    vi.stubEnv("AVISO_LEADS_WHATSAPP", "otra@dinkbit.com");
    m.getLead.mockResolvedValue(lead({ id: LEAD }));
    expect((await ENTREGAR(req("entregar", entrega()))).status).toBe(502);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  test("las destinatarias son siempre las del servidor", async () => {
    await ENTREGAR(req("entregar", entrega({ to: ["otro@malo.com"], destinatarias: "otro@malo.com" })));
    expect(m.enviar.mock.calls[0][0].to).toEqual(["paula.garcia@dinkbit.com", "yael@dinkbit.com"]);
  });

  test("en prueba solo envía a Yael, con [Prueba], y no toca el CRM", async () => {
    await ENTREGAR(req("entregar", entrega({ prueba: true })));
    const [correo, opciones] = m.enviar.mock.calls[0];
    expect(correo.to).toEqual(["yael@dinkbit.com"]);
    expect(correo.subject).toMatch(/^\[Prueba\] /);
    expect(opciones).toBeUndefined();
    for (const f of [m.guardarPropuesta, m.registrarActividad, m.crearTarea, m.mezclarExtraLead]) expect(f).not.toHaveBeenCalled();
  });
});

describe("falta-info", () => {
  const cuerpo = { leadId: LEAD, envio: ENVIO, preguntas: ["¿Qué ofrece?"] };

  test("pide una vez y guarda el estado", async () => {
    const r = await FALTA(req("falta-info", cuerpo));
    expect(r.status).toBe(200);
    expect(m.enviar.mock.calls[0][0].subject).toBe("Falta información para la propuesta de Bar Sol");
    expect(m.mezclarExtraLead.mock.calls[0][1]).toEqual({ propuesta_web: expect.objectContaining({ estado: "falta_info", envio: ENVIO, preguntas: ["¿Qué ofrece?"] }) });
  });

  test("ya pedido y sin respuesta: no repite", async () => {
    m.getLead.mockResolvedValue(lead({ extra: { ...lead().extra, propuesta_web: { estado: "falta_info", envio: ENVIO, pedido_at: new Date().toISOString(), preguntas: ["x"] } } }));
    expect(await (await FALTA(req("falta-info", cuerpo))).json()).toEqual({ ok: true, yaPedido: true });
    expect(m.enviar).not.toHaveBeenCalled();
  });

  test("toca recordar: envía el recordatorio y lo apunta", async () => {
    const pedido = { estado: "falta_info", envio: ENVIO, pedido_at: "2026-12-02T15:00:00Z", preguntas: ["x"] };
    m.getLead.mockResolvedValue(lead({ extra: { ...lead().extra, propuesta_web: pedido } }));
    vi.useFakeTimers({ now: new Date("2026-12-07T09:00:00Z"), toFake: ["Date"] });
    await FALTA(req("falta-info", cuerpo));
    vi.useRealTimers();
    expect(m.enviar.mock.calls[0][0].subject).toMatch(/^Recordatorio: /);
    expect(m.mezclarExtraLead.mock.calls[0][1].propuesta_web).toEqual(expect.objectContaining({ recordado_at: expect.any(String), pedido_at: pedido.pedido_at }));
  });
});

describe("version (guardar una versión nueva sin avisar)", () => {
  const entregada = (c: Record<string, unknown> = {}) =>
    lead({ fase: "landing_lista", extra: { ...lead().extra, propuesta_web: { estado: "entregada", envio: ENVIO, entregada_at: ENVIO } }, ...c });
  const cuerpo = { leadId: LEAD, html: "<!doctype html><html><body>v2</body></html>" };

  test("guarda con sufijo -v, apunta el archivo y no avisa ni mueve nada", async () => {
    m.getLead.mockResolvedValue(entregada());
    m.guardarPropuesta.mockResolvedValue({ ok: true, ruta: `propuestas-web-gratis/${LEAD}/v.html` });
    const r = await VERSION(req("version", cuerpo));
    expect(r.status).toBe(200);
    const [id, nombre, html] = m.guardarPropuesta.mock.calls[0];
    expect(id).toBe(LEAD);
    expect(nombre).toMatch(new RegExp(`^${ENVIO.replace(/[.]/g, "\\.")}-v\\d+$`));
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(m.mezclarExtraLead).toHaveBeenCalled();
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.moverALandingLista).not.toHaveBeenCalled();
    expect(m.crearTarea).not.toHaveBeenCalled();
  });
  test("sin propuesta entregada antes: 409", async () => {
    m.getLead.mockResolvedValue(lead({ fase: "landing_lista" }));
    expect((await VERSION(req("version", cuerpo))).status).toBe(409);
    expect(m.guardarPropuesta).not.toHaveBeenCalled();
  });
  test("lead descartado o cliente: 409", async () => {
    for (const fase of ["perdido", "cliente"]) {
      m.getLead.mockResolvedValue(entregada({ fase }));
      expect((await VERSION(req("version", cuerpo))).status).toBe(409);
    }
  });
  test("HTML con enlace externo: 400; sin clave: 401", async () => {
    m.getLead.mockResolvedValue(entregada());
    expect((await VERSION(req("version", { ...cuerpo, html: '<!doctype html><a href="https://x.com">x</a>' }))).status).toBe(400);
    expect((await VERSION(req("version", cuerpo, null))).status).toBe(401);
  });
});
