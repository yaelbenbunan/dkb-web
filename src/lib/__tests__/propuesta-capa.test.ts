import { describe, expect, test } from "vitest";
import { CABECERAS_CONTENIDO, conCapaDePines, PAGINA_INACTIVA } from "../propuesta-capa";

describe("conCapaDePines", () => {
  test("mete el script justo antes del último </body>", () => {
    const r = conCapaDePines("<!doctype html><html><body><p>hola</p><script>var a='</body>'</script></BODY></html>");
    expect(r.indexOf("data-capa-pines")).toBeGreaterThan(r.indexOf("<p>hola</p>"));
    expect(r.toLowerCase().lastIndexOf("</body>")).toBeGreaterThan(r.indexOf("data-capa-pines"));
    expect(r.startsWith("<!doctype html>")).toBe(true);
  });
  test("sin </body>, lo añade al final", () => {
    expect(conCapaDePines("<!doctype html><p>x</p>").trimEnd().endsWith("</script>")).toBe(true);
  });
  test("solo habla con la página de fuera y comprueba lo que recibe", () => {
    const r = conCapaDePines("<!doctype html><body></body>");
    expect(r).toContain("e.source !== parent");
    expect(r).toContain("Number.isFinite");
    expect(r).not.toMatch(/localStorage|fetch\(|XMLHttpRequest/);
  });
});

describe("cabeceras del contenido", () => {
  test("aislado: sandbox sin mismo origen, sin indexar y sin caché", () => {
    const csp = CABECERAS_CONTENIDO["Content-Security-Policy"];
    expect(csp).toMatch(/^sandbox allow-scripts;/);
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("connect-src 'none'");
    expect(CABECERAS_CONTENIDO["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(CABECERAS_CONTENIDO["Cache-Control"]).toBe("private, no-store");
    expect(PAGINA_INACTIVA).toContain("Este enlace ya no está activo");
  });
});
