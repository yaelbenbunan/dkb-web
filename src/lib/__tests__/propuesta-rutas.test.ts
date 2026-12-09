import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({ enlace: vi.fn(), html: vi.fn(), tanda: vi.fn(), enviar: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/propuesta-db", () => ({ enlaceDesdeCodigo: m.enlace, leerPropuestaHtml: m.html, guardarTanda: m.tanda }));
vi.mock("@/lib/web-gratis-agente-servidor", () => ({ enviarInterno: m.enviar, FICHA_BASE: "https://www.dinkbit.es/panel/dinkbit/leads/" }));

import { GET } from "@/app/(propuesta)/propuesta/[codigo]/contenido/route";

const params = (codigo: string) => ({ params: Promise.resolve({ codigo }) });
const ENLACE = { id: "e1", lead_id: "11111111-1111-4111-8111-111111111111" };

beforeEach(() => Object.values(m).forEach((f) => f.mockReset()));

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
