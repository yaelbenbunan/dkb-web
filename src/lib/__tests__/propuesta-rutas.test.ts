import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({ enlace: vi.fn(), html: vi.fn(), tanda: vi.fn(), enviar: vi.fn(), negocio: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/propuesta-db", () => ({ enlaceDesdeCodigo: m.enlace, leerPropuestaHtml: m.html, guardarTanda: m.tanda, negocioDeLead: m.negocio }));
vi.mock("@/lib/web-gratis-agente-servidor", () => ({ enviarInterno: m.enviar, FICHA_BASE: "https://www.dinkbit.es/panel/dinkbit/leads/" }));

import { GET } from "@/app/(propuesta)/propuesta/[codigo]/contenido/route";

const params = (codigo: string) => ({ params: Promise.resolve({ codigo }) });
const ENLACE = { id: "e1", lead_id: "11111111-1111-4111-8111-111111111111" };

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  // Por defecto el lead tiene propuesta guardada.
  m.negocio.mockResolvedValue("Bar");
});

describe("GET /propuesta/<código>/contenido", () => {
  test("código que no vale: página genérica, 404 y aislada", async () => {
    m.enlace.mockResolvedValue(null);
    const r = await GET(new Request("http://x"), params("malo"));
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("Este enlace ya no está activo");
    expect(r.headers.get("content-security-policy")).toMatch(/^sandbox allow-scripts;/);
    expect(m.html).not.toHaveBeenCalled();
  });
  test("enlace bueno sin propuesta guardada: la misma página genérica", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.html.mockResolvedValue(null);
    expect((await GET(new Request("http://x"), params("c"))).status).toBe(404);
  });
  test("enlace bueno: la propuesta con la capa, aislada y sin caché", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.html.mockResolvedValue({ html: "<!doctype html><body><h1>Hola</h1></body>", negocio: "Bar" });
    const r = await GET(new Request("http://x"), params("c"));
    expect(r.status).toBe(200);
    const t = await r.text();
    expect(t).toContain("<h1>Hola</h1>");
    expect(t).toContain("data-capa-pines");
    expect(r.headers.get("content-security-policy")).not.toContain("allow-same-origin");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
  });
});

import { POST } from "@/app/api/propuesta/[codigo]/comentarios/route";

const TANDA = "0b6f6a7e-2c1d-4f3e-9a8b-7c6d5e4f3a2b";
const cuerpo = { tanda: TANDA, comentarios: [{ x_pct: 40, y_px: 300, ancho_vista: 1440, texto: "Más grande el logo" }] };
const pedir = (b: unknown) => new Request("http://x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const guardados = [{ id: "c1", tanda: TANDA, numero: 1, x_pct: 40, y_px: 300, ancho_vista: 1440, texto: "Más grande el logo", creado_at: "x", resuelto_at: null }];

describe("POST /api/propuesta/<código>/comentarios", () => {
  test("enlace que no vale: 404 sin mirar el cuerpo", async () => {
    m.enlace.mockResolvedValue(null);
    const r = await POST(pedir(cuerpo), params("malo"));
    expect(r.status).toBe(404);
    expect(m.tanda).not.toHaveBeenCalled();
  });
  test("cuerpo malo: 400", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    expect((await POST(pedir({ tanda: TANDA, comentarios: [] }), params("c"))).status).toBe(400);
    expect((await POST(new Request("http://x", { method: "POST", body: "{no" }), params("c"))).status).toBe(400);
  });
  test("demasiadas tandas: 429", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.tanda.mockResolvedValue({ ok: false, error: "limite" });
    expect((await POST(pedir(cuerpo), params("c"))).status).toBe(429);
  });
  test("normal: 200 y un aviso por tanda", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.tanda.mockResolvedValue({ ok: true, comentarios: guardados, repetida: false });
    m.negocio.mockResolvedValue("Bar Pepe");
    m.enviar.mockResolvedValue({ ok: true });
    const r = await POST(pedir(cuerpo), params("c"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, n: 1 });
    expect(m.enviar).toHaveBeenCalledWith(expect.objectContaining({ subject: "Bar Pepe ha dejado 1 comentario en su propuesta" }), { prueba: false, clave: `comentarios-${TANDA}` });
  });
  test("tanda repetida: 200 sin volver a avisar", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.tanda.mockResolvedValue({ ok: true, comentarios: guardados, repetida: true });
    expect((await POST(pedir(cuerpo), params("c"))).status).toBe(200);
    expect(m.enviar).not.toHaveBeenCalled();
  });
  test("si el email falla, los comentarios siguen guardados: 200", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.tanda.mockResolvedValue({ ok: true, comentarios: guardados, repetida: false });
    m.negocio.mockResolvedValue("Bar");
    m.enviar.mockResolvedValue({ ok: false, error: "email_fallido" });
    expect((await POST(pedir(cuerpo), params("c"))).status).toBe(200);
  });
});

describe("enlace válido pero sin propuesta guardada", () => {
  test("POST: 404 y no guarda nada", async () => {
    m.enlace.mockResolvedValue(ENLACE);
    m.negocio.mockResolvedValue(null);
    const r = await POST(pedir(cuerpo), params("c"));
    expect(r.status).toBe(404);
    expect(m.tanda).not.toHaveBeenCalled();
  });
});
