import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { describe, expect, test } from "vitest";
import { analizarHtmlCampana, decodificarHtml, htmlCampanaVacio, limpiarHtmlCampana, renderHtmlCampana } from "../campaign-html";

const URL_BAJA = "https://www.dinkbit.es/api/unsubscribe?id=1&token=$&x";
const pintar = (html: string, preheader = "") => renderHtmlCampana(html, { preheader, unsubscribeUrl: URL_BAJA });

describe("limpiarHtmlCampana", () => {
  test("no toca un diseño que no tiene nada que quitar", () => {
    const html = "<table><tr><td style='color:red'>Hola</td></tr></table>";
    expect(limpiarHtmlCampana(html)).toBe(html);
  });

  test("quita scripts, marcos, eventos y enlaces javascript", () => {
    const html = limpiarHtmlCampana(
      `<p onclick="x()">Hola</p><script>alert(1)</script><iframe src="https://a.es"></iframe><a href="java\tscript:alert(1)">ver</a><noscript><img src=x onerror=alert(1)></noscript>`,
    );
    expect(html).toContain("Hola");
    expect(html).not.toMatch(/script:|alert|iframe|onclick|onerror/i);
  });

  test("quita el formulario pero deja lo que hay dentro", () => {
    const html = limpiarHtmlCampana(`<form action="https://malo.es"><p>Texto</p><input name="tarjeta"><a href="https://a.es">Ir</a></form>`);
    expect(html).toContain("<p>Texto</p>");
    expect(html).toContain('<a href="https://a.es">Ir</a>');
    expect(html).not.toMatch(/form|input|malo/);
  });

  test.each([
    "<!--[if ><img src=x onerror=alert(1)>]-->",
    "<!--[if ><img src=x>]-->",
    "<!--[if mso]><img src=x onerror=alert(1)><![endif]-->",
  ])("un comentario condicional no cuela etiquetas: %s", (malo) => {
    for (const html of [limpiarHtmlCampana(`<p>a</p>${malo}`), pintar(`<p>a</p>${malo}`).html]) {
      expect(html).not.toMatch(/<img|onerror/);
      expect(new DOMParser().parseFromString(html, "text/html").querySelector("img")).toBeNull();
    }
  });

  const tieneAlgoMalo = (n: DefaultTreeAdapterTypes.ParentNode): boolean =>
    n.childNodes.some(
      (h) =>
        "tagName" in h &&
        (/^(script|iframe|object|embed|form|input|svg|math)$/.test(h.tagName) || h.attrs.some((a) => a.name.startsWith("on") || /^\s*javascript:/i.test(a.value)) || tieneAlgoMalo(h)),
    );

  // Lo que importa es cómo lo lee el navegador DESPUÉS de escribirlo, con
  // scripts apagados (DOMParser) y encendidos (parse5 por defecto).
  const estaLimpio = (html: string) => {
    const malo = (el: Element) =>
      /^(script|iframe|object|embed|form|input|svg|math)$/i.test(el.tagName) || [...el.attributes].some((a) => /^on/i.test(a.name) || /^\s*javascript:/i.test(a.value));
    expect([...new DOMParser().parseFromString(html, "text/html").querySelectorAll("*")].filter(malo)).toEqual([]);
    expect(tieneAlgoMalo(parse(html))).toBe(false);
  };

  test.each([
    `<!--[if mso]> <!--[if x]--><p title="--><img src=x onerror=alert(1)>">a</p>`,
    `<!--[if mso]> <!--[endif]--><p title="--><img src=x onerror=alert(1)>">a</p>`,
    `<p title="<!--[if x]-->">a</p><p title="--><img src=x onerror=alert(1)>">b</p>`,
    `<noscript>&lt;img src=x onerror=alert(1)&gt;</noscript>`,
    `<noscript><p title="</noscript><img src=x onerror=alert(1)>">a</p></noscript>`,
  ])("sigue limpio al volver a leerlo: %s", (malo) => {
    const sucio = `${malo}<script>1</script>`; // obliga a reescribir
    estaLimpio(limpiarHtmlCampana(sucio));
    estaLimpio(pintar(sucio).html);
  });

  test("mezclas al azar de trozos conflictivos salen siempre limpias", () => {
    const trozos = ["<!--", "-->", "--!>", "[if mso]>", "[if x]", "<![if x]>", "<![endif]", "[endif]", "<img src=x onerror=alert(1)>", `<p title="`, `">`, "</p>", "<noscript>", "</noscript>", "<style>", "</style>", "<title>", "</title>", "<svg>", "</svg>", "<table>", "<td>", "<form>", "</form>", "<script>", "</script>", "&lt;", "a", "<a href='javascript:1'>", "<!DOCTYPE x>", "<template>", "<textarea>", "<math><mtext>", "<select>"];
    let semilla = 7;
    const azar = (n: number) => (semilla = (semilla * 48271) % 2147483647) % n;
    for (let i = 0; i < 500; i++) {
      const html = Array.from({ length: 3 + azar(10) }, () => trozos[azar(trozos.length)]).join("");
      const salida = pintar(html).html;
      // Sin DOMParser, que en jsdom es muy lento para tantas vueltas.
      if ([true, false].some((scriptingEnabled) => tieneAlgoMalo(parse(salida, { scriptingEnabled })))) throw new Error(`${html} => ${salida}`);
    }
  });

  test("lo ya limpio se queda igual al limpiarlo otra vez", () => {
    const una = limpiarHtmlCampana(`<!--[if mso]><table><tr><td><![endif]--><script>1</script><p>a</p>`);
    expect(limpiarHtmlCampana(una)).toBe(una);
  });
});

describe("renderHtmlCampana", () => {
  test("respeta estilos, media queries y condicionales de Outlook", () => {
    const { html } = pintar(
      `<!DOCTYPE html><html xmlns:v="urn:v"><head><style>@media (max-width:600px){.a>b{width:100%}}</style></head><body bgcolor="#000000"><!--[if mso]><v:rect fill="t"><![endif]--><!--[if !mso]><!--><p class="a">Hola</p><!--<![endif]--><![if !mso]><i>x</i><![endif]></body></html>`,
    );
    expect(html).toContain("@media (max-width:600px){.a>b{width:100%}}");
    expect(html).toContain(`<!--[if mso]><v:rect fill="t"><![endif]-->`);
    expect(html).toContain("<!--[if !mso]><!--><p");
    expect(html).toContain("<!--<![endif]-->");
    expect(html).toContain("<![if !mso]><i>x</i><![endif]>");
    expect(html).toContain('bgcolor="#000000"');
  });

  test("añade el enlace de baja al final si no lo trae", () => {
    const { html, text } = pintar("<p>Hola</p>");
    expect(html.match(/darte de baja/g)).toHaveLength(1);
    expect(html).toContain('href="https://www.dinkbit.es/api/unsubscribe?id=1&amp;token=$&amp;x"');
    expect(text).toContain(URL_BAJA);
    expect(html).not.toContain("baja.invalid");
  });

  test.each(["{{baja}}", "*|UNSUB|*", "http://*|UNSUB|*", "{{ unsubscribe }}", "{{{RESEND_UNSUBSCRIBE_URL}}}"])(
    "usa el enlace de baja del diseño: %s",
    (marca) => {
      const { html, text } = pintar(`<p>Hola</p><a href="${marca}">Baja</a>`);
      expect(html).not.toContain("darte de baja");
      expect(html).toContain('<a href="https://www.dinkbit.es/api/unsubscribe?id=1&amp;token=$&amp;x">Baja</a>');
      expect(text).toContain(`Baja (${URL_BAJA})`);
    },
  );

  test.each([
    `<div style="display: none"><a href="{{baja}}">Baja</a></div>`,
    `<a href="{{baja}}"></a>`,
    `<!--[if mso]><a href="{{baja}}">Baja</a><![endif]-->`,
    `<a href="https://otra.list-manage.com/unsubscribe">Baja</a>`,
  ])("si el enlace de baja no sirve o no se ve, añade el suyo: %s", (trozo) => {
    expect(pintar(`<p>Hola</p>${trozo}`).html).toContain("darte de baja");
  });

  test("cada destinatario lleva su propia baja", () => {
    const a = renderHtmlCampana("<p>Hola</p>", { preheader: "", unsubscribeUrl: "https://a.es/1" });
    const b = renderHtmlCampana("<p>Hola</p>", { preheader: "", unsubscribeUrl: "https://a.es/2" });
    expect(a.html).toContain("https://a.es/1");
    expect(b.html).toContain("https://a.es/2");
    expect(b.html).not.toContain("https://a.es/1");
  });

  test("pone el texto previo al principio y escapado", () => {
    const { html, text } = pintar("<body><h1>Hola</h1></body>", "Oferta <b>");
    expect(html.indexOf("Oferta &lt;b&gt;")).toBeGreaterThan(0);
    expect(html.indexOf("Oferta &lt;b&gt;")).toBeLessThan(html.indexOf("<h1>"));
    expect(text).not.toContain("Oferta");
  });

  test("sale con doctype y en UTF-8 aunque el diseño diga otra cosa", () => {
    const { html } = pintar(`<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"><p>año</p>`);
    expect(html).toMatch(/^<!DOCTYPE html><html><head><meta charset="utf-8">/i);
    expect(html).not.toContain("iso-8859-1");
  });

  test("la versión de texto no arrastra estilos ni lo escondido", () => {
    const { text } = pintar(`<style>.a{}</style><div style="display:none">secreto</div><h1>Título</h1><p>Uno<br>Dos <a href="https://a.es">ver</a></p>`);
    expect(text).toMatch(/^Título\n\nUno\nDos ver \(https:\/\/a\.es\)/);
    expect(text).not.toMatch(/secreto|\.a\{/);
  });
});

describe("analizarHtmlCampana", () => {
  test("avisa de imágenes locales, incrustadas, enlaces vacíos y etiquetas ajenas", () => {
    const { avisos, quitado, tieneBaja } = analizarHtmlCampana(
      `<img src="images/logo.png"><img src="data:image/png;base64,AA"><a href="#">x</a>Hola *|FNAME|*<script>1</script>`,
    );
    expect(avisos).toHaveLength(4);
    expect(avisos.join(" ")).toContain("*|FNAME|*");
    expect(quitado).toEqual(["scripts"]);
    expect(tieneBaja).toBe(false);
  });

  test("un diseño correcto no da avisos", () => {
    expect(analizarHtmlCampana(`<img src="https://a.es/l.png"><a href="https://a.es">x</a><a href="*|UNSUB|*">Baja</a>`)).toEqual({
      quitado: [],
      avisos: [],
      tieneBaja: true,
    });
  });

  test("avisa si Gmail lo va a cortar", () => {
    expect(analizarHtmlCampana(`<p>${"a".repeat(110_000)}</p>`).avisos[0]).toContain("102 KB");
  });
});

test("vacío: sin texto ni imágenes", () => {
  expect(htmlCampanaVacio("")).toBe(true);
  expect(htmlCampanaVacio("<html><body><script>x</script> </body></html>")).toBe(true);
  expect(htmlCampanaVacio(`<img src="https://a.es/l.png">`)).toBe(false);
});

test("lee archivos guardados en UTF-8 y en Windows", () => {
  expect(decodificarHtml(new TextEncoder().encode("año"))).toBe("año");
  expect(decodificarHtml(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe("año");
});
