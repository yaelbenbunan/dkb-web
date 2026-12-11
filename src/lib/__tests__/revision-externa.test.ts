import { describe, expect, it } from "vitest";
import { correoRevisionExterna } from "../revision-externa-correo";
import { enlaceAPagina, EnvioExterno, esRutaInterna, nombrePagina, webDeAutorizacion, webDeLead, websExternas } from "../revision-externa";

const web = { id: "nubosoft", negocio: "Nubosoft", lead: "11111111-2222-3333-4444-555555555555", secreto: "s".repeat(32), enlace: "https://nubosoft-web.vercel.app/revision/abc" };
const json = JSON.stringify([web]);

describe("websExternas", () => {
  it("lee la configuración válida", () => expect(websExternas(json)).toEqual([web]));
  it("sin variable o mal escrita, ninguna", () => {
    expect(websExternas(undefined)).toEqual([]);
    expect(websExternas("{no es json")).toEqual([]);
    expect(websExternas(JSON.stringify([{ ...web, secreto: "corto" }]))).toEqual([]);
    expect(websExternas(JSON.stringify([{ ...web, enlace: "http://inseguro.com" }]))).toEqual([]);
  });
});

describe("webDeAutorizacion", () => {
  const webs = websExternas(json);
  it("acepta el secreto correcto", () => expect(webDeAutorizacion(webs, `Bearer ${web.secreto}`)?.id).toBe("nubosoft"));
  it("rechaza otro secreto, sin Bearer o sin cabecera", () => {
    expect(webDeAutorizacion(webs, "Bearer otro")).toBeNull();
    expect(webDeAutorizacion(webs, web.secreto)).toBeNull();
    expect(webDeAutorizacion(webs, null)).toBeNull();
  });
  it("encuentra la web de un lead", () => {
    expect(webDeLead(webs, web.lead)?.id).toBe("nubosoft");
    expect(webDeLead(webs, "otro")).toBeNull();
  });
});

describe("rutas y enlaces", () => {
  it("solo rutas internas", () => {
    expect(esRutaInterna("/")).toBe(true);
    expect(esRutaInterna("/servicios/gemini")).toBe(true);
    expect(esRutaInterna("//evil.com")).toBe(false);
    expect(esRutaInterna("https://evil.com")).toBe(false);
    expect(esRutaInterna("/a?b=1")).toBe(false);
  });
  it("enlace a la página del comentario", () => {
    expect(enlaceAPagina(web, null)).toBe(web.enlace);
    expect(enlaceAPagina(web, "/")).toBe(web.enlace);
    expect(enlaceAPagina(web, "/servicios/gemini")).toBe(`${web.enlace}?pagina=%2Fservicios%2Fgemini`);
    expect(enlaceAPagina(web, "//evil.com")).toBe(web.enlace);
  });
  it("nombre legible de la página", () => {
    expect(nombrePagina("/")).toBe("Inicio");
    expect(nombrePagina("/servicios/google-workspace")).toBe("servicios › google workspace");
  });
});

describe("EnvioExterno", () => {
  const c = { pagina: "/", x_pct: 10, y_px: 20, ancho_vista: 1400, texto: "Hola" };
  it("acepta una tanda válida", () => expect(EnvioExterno.safeParse({ tanda: crypto.randomUUID(), comentarios: [c] }).success).toBe(true));
  it("rechaza páginas de otro sitio y textos vacíos", () => {
    expect(EnvioExterno.safeParse({ tanda: crypto.randomUUID(), comentarios: [{ ...c, pagina: "//evil.com" }] }).success).toBe(false);
    expect(EnvioExterno.safeParse({ tanda: crypto.randomUUID(), comentarios: [{ ...c, texto: "  " }] }).success).toBe(false);
  });
});

describe("correoRevisionExterna", () => {
  it("escapa lo que escribe el cliente y enlaza ficha y web", () => {
    const m = correoRevisionExterna(web, [{ numero: 1, texto: "<script>x</script>", ancho_vista: 390, pagina: "/blog" }]);
    expect(m.subject).toBe("Nubosoft ha dejado 1 comentario en su web");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("móvil");
    expect(m.html).toContain(`leads/${web.lead}`);
    expect(m.html).toContain("pagina=%2Fblog");
  });
});
