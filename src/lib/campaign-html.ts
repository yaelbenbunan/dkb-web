import { defaultTreeAdapter as arbol, parse, parseFragment, serialize, type DefaultTreeAdapterTypes as T } from "parse5";
import { renderPreheaderHtml } from "./email-preheader";

// Correos de campaña con HTML propio: el diseño entero viene de fuera (un
// archivo .html o código pegado) en vez de montarse con bloques.
//
// A diferencia de `rich-text.ts`, aquí no vale una lista corta de etiquetas: un
// correo maquetado necesita tablas, <style> con @media y los comentarios
// condicionales de Outlook. Así que se quita lo que un correo no debe llevar
// (scripts, formularios, marcos, eventos) y se respeta todo lo demás. El HTML
// se lee con un parser de verdad y no con expresiones regulares, y el resultado
// se escribe siempre a partir del árbol.
//
// Vale en el navegador (vista previa) y en el servidor (guardado y envío).

/** Tope de caracteres. Un correo normal ronda los 30-100 KB; por encima de esto
 *  casi siempre son imágenes incrustadas, que Gmail ni siquiera enseña. */
export const MAX_HTML_CAMPANA = 400_000;

/** Gmail corta los correos a partir de unos 102 KB y esconde el final. */
const LIMITE_GMAIL = 102 * 1024;

/** Lo que se escribe en el enlace para poner la baja donde uno quiera. */
export const MARCA_BAJA = "{{baja}}";

/** La marca propia y las de otras plataformas, para que un diseño exportado de
 *  Mailchimp o Brevo funcione tal cual. Algunos editores le ponen http:// delante. */
const MARCAS_BAJA =
  /(?:https?:\/\/)?(?:\*\|UNSUB(?:SCRIBE)?\|\*|\{\{\{?\s*(?:baja|(?:resend_)?unsubscribe(?:_url|_link)?)\s*\}?\}\}|\{%-?\s*unsubscribe(?:_url|_link)?\s*-?%\}|%unsubscribe_url%|\[unsubscribe\])/gi;

/** Etiquetas de otras plataformas que aquí nadie rellena y saldrían tal cual. */
const ETIQUETAS_SIN_RELLENAR = /\*\|[^|<>]{1,80}\|\*|\{\{[^{}<>]{1,80}\}\}|\{%[^%<>]{1,80}%\}/g;

/** Hueco interno de la URL de baja. Se cambia por la de cada persona al final,
 *  para no volver a leer el HTML entero en cada destinatario. */
const HUECO_BAJA = "https://baja.invalid/enlace";

const QUITAR_ENTERO: Record<string, string> = {
  script: "scripts",
  iframe: "marcos (iframe)",
  frame: "marcos (iframe)",
  frameset: "marcos (iframe)",
  object: "contenido incrustado",
  embed: "contenido incrustado",
  applet: "contenido incrustado",
  portal: "contenido incrustado",
  svg: "dibujos SVG",
  math: "fórmulas",
  input: "campos de formulario",
  textarea: "campos de formulario",
  select: "campos de formulario",
  template: "plantillas ocultas",
  noembed: "contenido incrustado",
  noframes: "contenido incrustado",
  xmp: "contenido incrustado",
  plaintext: "contenido incrustado",
  base: "la dirección base de los enlaces",
};
/** Se quita la etiqueta, pero lo de dentro se queda. */
const DESENVOLVER: Record<string, string> = { form: "formularios", button: "botones de formulario", noscript: "etiquetas noscript" };

const ATRIBUTOS_URL = new Set(["href", "src", "background", "poster", "action", "formaction", "xlink:href", "srcset", "data"]);
const ATRIBUTOS_FUERA = new Set(["srcdoc", "action", "formaction", "ping"]);

function urlPeligrosa(valor: string): boolean {
  const v = valor.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return /^(?:javascript|vbscript):/.test(v) || (v.startsWith("data:") && !/^data:image\/(?:png|jpe?g|gif|webp)[;,]/.test(v));
}

const atributo = (el: T.Element, nombre: string) => el.attrs.find((a) => a.name === nombre)?.value;

function limpiarArbol(padre: T.ParentNode, quitado: Set<string>) {
  for (const nodo of [...padre.childNodes]) {
    if (arbol.isCommentNode(nodo)) {
      // Solo se conservan los condicionales de Outlook; los demás son notas de
      // quien maquetó, que no pintan nada en el correo de un cliente.
      const condicional = /^\s*(?:\[if|<!\[endif|\[endif)/i.test(nodo.data);
      // Una condición con < o > dentro no es de Outlook: es un intento de cerrar
      // el comentario antes de tiempo y colar lo que venga detrás.
      const sucio =
        /<\s*(?:script|iframe|object|embed|form)\b|javascript:|[\s"'/]on[a-z]+\s*=/i.test(nodo.data) ||
        /^\s*\[if[^\]]*[<>]/i.test(nodo.data) ||
        /<!--\s*\[/.test(nodo.data); // un condicional dentro de otro
      if (!condicional || sucio) arbol.detachNode(nodo);
      if (condicional && sucio) quitado.add("scripts");
      continue;
    }
    if (!arbol.isElementNode(nodo)) continue;

    const tag = nodo.tagName.toLowerCase();
    if (QUITAR_ENTERO[tag]) {
      quitado.add(QUITAR_ENTERO[tag]);
      arbol.detachNode(nodo);
      continue;
    }
    const equiv = tag === "meta" ? (atributo(nodo, "http-equiv") ?? "").trim().toLowerCase() : "";
    if (equiv === "refresh") {
      quitado.add("redirecciones automáticas");
      arbol.detachNode(nodo);
      continue;
    }
    // De los <link> solo sirven las hojas de estilo (tipografías).
    if (tag === "link" && !/\bstylesheet\b/i.test(atributo(nodo, "rel") ?? "")) {
      arbol.detachNode(nodo);
      continue;
    }

    nodo.attrs = nodo.attrs.filter(({ name, value }) => {
      const n = name.toLowerCase();
      if (n.startsWith("on")) {
        quitado.add("acciones con JavaScript");
        return false;
      }
      if (ATRIBUTOS_FUERA.has(n)) return false;
      if ((ATRIBUTOS_URL.has(n) && urlPeligrosa(value)) || (n === "style" && /javascript:|expression\s*\(/i.test(value))) {
        quitado.add("enlaces peligrosos");
        return false;
      }
      return true;
    });

    limpiarArbol(nodo, quitado);

    if (DESENVOLVER[tag]) {
      quitado.add(DESENVOLVER[tag]);
      for (const hijo of [...nodo.childNodes]) {
        arbol.detachNode(hijo);
        arbol.insertBefore(padre, hijo, nodo);
      }
      arbol.detachNode(nodo);
    }
  }
}

function leer(html: string): { doc: T.Document; quitado: string[] } {
  // Con los scripts apagados, lo de dentro de <noscript> se lee como HTML
  // normal y pasa por la misma limpieza que el resto.
  const doc = parse(html, { scriptingEnabled: false });
  const quitado = new Set<string>();
  limpiarArbol(doc, quitado);
  return { doc, quitado: [...quitado] };
}

function escribir(doc: T.Document): string {
  // `<![if !mso]>` y `<![endif]>` sueltos: el parser los lee como comentarios y
  // los escribiría con guiones, que Outlook ya no reconoce. Se decide nodo a
  // nodo y no buscando en el texto final: un trozo parecido dentro de otro
  // comentario o de un atributo dejaría comentarios sin cerrar.
  const clave = crypto.randomUUID();
  const sueltos: string[] = [];
  const marcar = (padre: T.ParentNode) => {
    for (const nodo of padre.childNodes) {
      if (arbol.isElementNode(nodo)) marcar(nodo);
      else if (arbol.isCommentNode(nodo) && /^\[(?:if [^\]<>]*|endif)\]$/i.test(nodo.data)) {
        sueltos.push(nodo.data);
        nodo.data = `${clave}:${sueltos.length - 1}`;
      }
    }
  };
  marcar(doc);
  return serialize(doc, { scriptingEnabled: false }).replace(new RegExp(`<!--${clave}:(\\d+)-->`, "g"), (_, n) => `<!${sueltos[Number(n)]}>`);
}

function buscar(nodo: T.ParentNode, tag: string): T.Element | null {
  for (const hijo of nodo.childNodes) {
    if (!arbol.isElementNode(hijo)) continue;
    if (hijo.tagName === tag) return hijo;
    const dentro = buscar(hijo, tag);
    if (dentro) return dentro;
  }
  return null;
}

function oculto(el: T.Element): boolean {
  if (atributo(el, "hidden") !== undefined) return true;
  const css = (atributo(el, "style") ?? "").toLowerCase().replace(/\s+/g, "");
  return /(?:^|;)(?:display:none|visibility:hidden|(?:font-size|opacity|max-height):0(?:\.0+)?(?:px|em|%)?(?:!important)?(?:;|$))/.test(css);
}

const SIN_TEXTO = new Set(["head", "style", "title"]);
const DE_BLOQUE = new Set(["p", "div", "tr", "table", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "hr", "center", "section"]);

/** Texto visible, para la versión text/plain del correo. */
function aTexto(nodo: T.ParentNode): string {
  let out = "";
  for (const hijo of nodo.childNodes) {
    if (arbol.isTextNode(hijo)) out += hijo.value.replace(/\s+/g, " ");
    else if (arbol.isElementNode(hijo)) {
      const tag = hijo.tagName;
      if (SIN_TEXTO.has(tag) || oculto(hijo)) continue;
      if (tag === "br") out += "\n";
      else if (tag === "img") out += atributo(hijo, "alt") ?? "";
      else if (tag === "a") {
        const texto = aTexto(hijo).trim();
        const href = (atributo(hijo, "href") ?? "").trim();
        out += /^(?:https?|mailto|tel):/i.test(href) && href !== texto ? `${texto} (${href})` : texto;
      } else if (tag === "td" || tag === "th") out += `${aTexto(hijo)} `;
      else if (DE_BLOQUE.has(tag)) out += `\n${aTexto(hijo)}\n`;
      else out += aTexto(hijo);
    }
  }
  return out;
}

function ordenarTexto(texto: string): string {
  return texto
    .replace(/[\u00ad\u034f\u200b-\u200d\ufeff]/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** ¿Hay un enlace de baja que se vea y se pueda pulsar? */
function tieneEnlaceBaja(nodo: T.ParentNode): boolean {
  return nodo.childNodes.some((hijo) => {
    if (!arbol.isElementNode(hijo) || oculto(hijo)) return false;
    if (hijo.tagName === "a" && (atributo(hijo, "href") ?? "").trim() === HUECO_BAJA) {
      return ordenarTexto(aTexto(hijo).replaceAll(`(${HUECO_BAJA})`, "")) !== "" || buscar(hijo, "img") !== null;
    }
    return tieneEnlaceBaja(hijo);
  });
}

function fragmento(html: string): T.ChildNode[] {
  return parseFragment(html).childNodes;
}

const PIE_BAJA = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:20px 24px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#64748b;background:#ffffff;">Si no quieres recibir más correos como este, puedes <a href="${HUECO_BAJA}" style="color:#64748b;text-decoration:underline;">darte de baja</a>.</td></tr></table>`;

type Preparado = { html: string; text: string; teniaBaja: boolean };

function preparar(origen: string, preheader: string): Preparado {
  const { doc } = leer(origen.replace(MARCAS_BAJA, HUECO_BAJA));

  if (!doc.childNodes.some((n) => arbol.isDocumentTypeNode(n))) {
    // Sin doctype los clientes pintan en modo antiguo y bailan los tamaños.
    const [html] = doc.childNodes.filter((n) => arbol.isElementNode(n));
    const suelto = parse("<!doctype html>").childNodes[0];
    arbol.detachNode(suelto);
    arbol.insertBefore(doc, suelto, html);
  }

  // El correo sale siempre en UTF-8: un charset viejo rompería los acentos.
  const head = buscar(doc, "head");
  if (head) {
    for (const n of [...head.childNodes]) {
      if (!arbol.isElementNode(n) || n.tagName !== "meta") continue;
      const esCharset = atributo(n, "charset") !== undefined || /^\s*content-type\s*$/i.test(atributo(n, "http-equiv") ?? "");
      if (esCharset) arbol.detachNode(n);
    }
    const [meta] = fragmento(`<meta charset="utf-8">`);
    if (head.childNodes[0]) arbol.insertBefore(head, meta, head.childNodes[0]);
    else arbol.appendChild(head, meta);
  }

  const body = buscar(doc, "body") ?? doc;
  const teniaBaja = tieneEnlaceBaja(body);
  if (!teniaBaja) for (const n of fragmento(PIE_BAJA)) arbol.appendChild(body, n);
  const text = ordenarTexto(aTexto(body));
  if (preheader) {
    const [n] = fragmento(renderPreheaderHtml(preheader));
    if (n && body.childNodes[0]) arbol.insertBefore(body, n, body.childNodes[0]);
    else if (n) arbol.appendChild(body, n);
  }
  return { html: escribir(doc), text, teniaBaja };
}

// En un envío se pinta el mismo correo cientos de veces: se guarda el último.
let ultimo: { origen: string; preheader: string; preparado: Preparado } | null = null;

/** El correo listo para mandar: limpio, con su texto previo y con un enlace de
 *  baja que se ve, traiga uno el diseño o no. */
export function renderHtmlCampana(origen: string, ctx: { preheader: string; unsubscribeUrl: string }): { html: string; text: string } {
  if (!ultimo || ultimo.origen !== origen || ultimo.preheader !== ctx.preheader) {
    ultimo = { origen, preheader: ctx.preheader, preparado: preparar(origen, ctx.preheader) };
  }
  const { html, text } = ultimo.preparado;
  const enAtributo = ctx.unsubscribeUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return { html: html.replaceAll(HUECO_BAJA, () => enAtributo), text: text.replaceAll(HUECO_BAJA, () => ctx.unsubscribeUrl) };
}

/** Lo que se guarda. Si no hay nada que quitar, se queda tal como lo escribió
 *  quien maquetó, sin reordenarle el código. */
export function limpiarHtmlCampana(html: string): string {
  const { doc, quitado } = leer(html);
  return quitado.length === 0 ? html : escribir(doc);
}

/** ¿No hay nada que enseñar? Ni texto ni imágenes. */
export function htmlCampanaVacio(html: string): boolean {
  if (!html.trim()) return true;
  const body = buscar(leer(html).doc, "body");
  return !body || (ordenarTexto(aTexto(body)) === "" && buscar(body, "img") === null);
}

function recorrer(nodo: T.ParentNode, ver: (el: T.Element) => void) {
  for (const hijo of nodo.childNodes) {
    if (!arbol.isElementNode(hijo)) continue;
    ver(hijo);
    recorrer(hijo, ver);
  }
}

export interface AnalisisHtml {
  /** Lo que se ha quitado por seguridad, en palabras. */
  quitado: string[];
  /** Cosas que conviene arreglar antes de enviar. */
  avisos: string[];
  /** El diseño ya trae su enlace de baja; si no, se añade al final. */
  tieneBaja: boolean;
}

/** Repaso del diseño para el panel: qué se quita y qué se vería mal. */
export function analizarHtmlCampana(html: string): AnalisisHtml {
  if (!html.trim()) return { quitado: [], avisos: [], tieneBaja: false };
  const { doc, quitado } = leer(html.replace(MARCAS_BAJA, HUECO_BAJA));
  const avisos: string[] = [];

  let imagenesRotas = 0;
  let imagenesIncrustadas = 0;
  let enlacesRotos = 0;
  const verImagen = (src: string) => {
    if (/^\s*data:/i.test(src)) imagenesIncrustadas++;
    else if (!/^\s*https?:\/\/[^/]/i.test(src)) imagenesRotas++;
  };
  recorrer(doc, (el) => {
    if (el.tagName === "img") verImagen(atributo(el, "src") ?? "");
    const fondo = atributo(el, "background");
    if (fondo) verImagen(fondo);
    for (const m of (atributo(el, "style") ?? "").matchAll(/url\(\s*["']?([^"')]+)/gi)) verImagen(m[1]);
    if (el.tagName === "a") {
      const href = atributo(el, "href");
      if (href !== undefined && !/^\s*(?:https?:\/\/[^/]|mailto:|tel:|sms:|#.)/i.test(href)) enlacesRotos++;
    }
  });

  const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : `${n} ${varios}`);
  if (imagenesRotas > 0) {
    avisos.push(
      `${plural(imagenesRotas, "Una imagen no se verá", "imágenes no se verán")}: tienen que estar en internet, con la dirección completa (https://…).`,
    );
  }
  if (imagenesIncrustadas > 0) {
    avisos.push(`${plural(imagenesIncrustadas, "Una imagen va incrustada", "imágenes van incrustadas")} en el código y Gmail no las enseña. Usa su dirección de internet.`);
  }
  if (enlacesRotos > 0) {
    avisos.push(`${plural(enlacesRotos, "Un enlace no lleva", "enlaces no llevan")} a ninguna parte: falta la dirección completa (https://…).`);
  }
  const sueltas = [...new Set(html.replace(MARCAS_BAJA, "").match(ETIQUETAS_SIN_RELLENAR) ?? [])];
  if (sueltas.length > 0) {
    avisos.push(`Hay etiquetas de otra plataforma que saldrán escritas tal cual: ${sueltas.slice(0, 3).join(", ")}${sueltas.length > 3 ? "…" : ""}`);
  }
  if (new TextEncoder().encode(escribir(doc)).length > LIMITE_GMAIL) {
    avisos.push("Pesa más de 102 KB: Gmail cortará el final del correo, incluido el enlace de baja.");
  }
  return { quitado, avisos, tieneBaja: tieneEnlaceBaja(doc) };
}

/** Una imagen metida en el propio código (`data:image/…;base64,…`), entre
 *  comillas o dentro de un `url(…)`. */
const INCRUSTADA = /(?:["'(]|&quot;|&#39;)\s*(data:image\/[a-z0-9.+-]+(?:;[a-z0-9=_-]+)*;base64,[^"'()&<>]+)/gi;

/** Las imágenes incrustadas del diseño, sin repetir y tal como están escritas. */
export function imagenesIncrustadas(html: string): string[] {
  return [...new Set([...html.matchAll(INCRUSTADA)].map((m) => m[1]))];
}

/** El archivo que hay dentro de un `data:image/…;base64,…`, o null si está roto. */
export function archivoDeIncrustada(data: string, nombre: string): File | null {
  const coma = data.indexOf(",");
  const tipo = data.slice(5, data.indexOf(";")).toLowerCase().replace("image/jpg", "image/jpeg");
  try {
    const binario = atob(data.slice(coma + 1).replace(/\s+/g, ""));
    if (!binario) return null;
    return new File([Uint8Array.from(binario, (c) => c.charCodeAt(0))], nombre, { type: tipo });
  } catch {
    return null;
  }
}

function nombreDeArchivo(ruta: string): string {
  const limpio = ruta.trim().split(/[?#]/)[0].split(/[\\/]/).pop() ?? "";
  try {
    return decodeURIComponent(limpio).normalize("NFC").toLowerCase();
  } catch {
    return limpio.normalize("NFC").toLowerCase();
  }
}

/** Direcciones de imagen que apuntan a un archivo del ordenador de quien
 *  maquetó (`images/logo.png`), en `src`, `background` y `url(…)`. */
const RUTA_IMAGEN = /(\b(?:src|background)\s*=\s*)(["'])([^"']+)\2|(url\(\s*(?:["']|&quot;)?)([^"')&]+)/gi;
const ES_DE_INTERNET = /^\s*(?:https?:|data:|\/\/|\{\{|\*\|)/i;

/** Los nombres de archivo de las imágenes que faltan por subir. */
export function imagenesLocales(html: string): string[] {
  const rutas = [...html.matchAll(RUTA_IMAGEN)].map((m) => m[3] ?? m[5]);
  return [...new Set(rutas.filter((r) => r.trim() && !ES_DE_INTERNET.test(r)).map(nombreDeArchivo))].filter((n) => /\.\w+$/.test(n));
}

/** Cambia las imágenes locales por su dirección de internet, por nombre de archivo. */
export function ponerImagenesLocales(html: string, urls: ReadonlyMap<string, string>): string {
  return html.replace(RUTA_IMAGEN, (todo, atributoSrc, comilla, ruta, abreUrl, rutaUrl) => {
    const original: string = ruta ?? rutaUrl;
    const url = ES_DE_INTERNET.test(original) ? undefined : urls.get(nombreDeArchivo(original));
    if (!url) return todo;
    return ruta !== undefined ? `${atributoSrc}${comilla}${url}${comilla}` : `${abreUrl}${url}`;
  });
}

/** Lee un archivo respetando los acentos: UTF-8 y, si no lo es, el de Windows. */
export function decodificarHtml(datos: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(datos);
  } catch {
    return new TextDecoder("windows-1252").decode(datos);
  }
}
