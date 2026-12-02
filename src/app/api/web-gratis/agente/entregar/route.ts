import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { crearTarea, mezclarExtraLead } from "@/lib/ventas/db";
import { esFaseDescarte } from "@/lib/ventas/dominio";
import { avisoLandingLista } from "@/lib/ventas/whatsapp-manual";
import { FASES_TRABAJABLES, clasificar, sumarDiasLaborables } from "@/lib/web-gratis-agente";
import { autorizarAgente, desdeActivacion, pruebaPermitida } from "@/lib/web-gratis-agente-auth";
import { guardarPropuesta, idRevisora, moverALandingLista, tareaExiste } from "@/lib/web-gratis-agente-db";
import { correoPropuestaLista } from "@/lib/web-gratis-agente-emails";
import { FICHA_BASE, enviarInterno, leerLeadAgente, slugArchivo } from "@/lib/web-gratis-agente-servidor";

// La tarea programada entrega aquí la propuesta de un lead. El servidor decide
// destinatarias, fase, tarea y textos; la petición solo aporta la landing.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const TITULO_TAREA = "Revisar landing y pedir cita por WhatsApp";
const MAX_HTML = 3_000_000;
const MAX_CAPTURA = 600_000;
/**
 * Política que se inserta justo detrás del doctype: el navegador la trata como
 * el primer elemento del <head>, haya lo que haya después (no se busca el <head>
 * en un HTML que no es de fiar). La propuesta no puede conectarse a nada ni
 * enviar formularios, aunque alguien colara instrucciones en el cuestionario.
 * Las políticas se suman: otra meta del documento no puede relajarla. Los
 * scripts siguen permitidos porque las animaciones los necesitan.
 */
export const POLITICA_SEGURA =
  "default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

const DOCTYPE = /^\s*<!doctype html\s*>/i;

export function conPoliticaSegura(html: string): string {
  const doctype = DOCTYPE.exec(html);
  if (!doctype) throw new Error("conPoliticaSegura: el html no empieza por <!doctype html>");
  return `${doctype[0]}<meta http-equiv="Content-Security-Policy" content="${POLITICA_SEGURA}">${html.slice(doctype[0].length)}`;
}

/**
 * La propuesta no puede llevar a ninguna web: ni enlaces ni direcciones
 * externas (solo los espacios de nombres de SVG), ni redirecciones. La
 * política de seguridad no frena la navegación, así que se rechaza aquí.
 */
const ENTIDADES: Record<string, string> = { colon: ":", sol: "/", period: ".", tab: "\t", newline: "\n", lpar: "(", rpar: ")", quot: '"', apos: "'", amp: "&" };

/** Deshace las entidades HTML (`&#104;`, `&#x3a;`, `&sol;`…) para que no escondan direcciones. */
function sinEntidades(html: string): string {
  return html
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16) % 0x110000))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d) % 0x110000))
    .replace(/&([a-z]+);/gi, (e, n: string) => ENTIDADES[n.toLowerCase()] ?? e);
}

/** Atributos que pueden llevar una dirección. */
const ATRIBUTO_URL = /\b(?:href|src|srcset|action|formaction|poster|data|ping|background|xlink:href|cite|manifest|longdesc)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

/**
 * Lista de lo permitido: un valor solo vale si, tras quitar espacios y
 * caracteres de control (como hace el navegador), es un ancla (#…), una imagen
 * incrustada (data:/blob:) o una ruta local sin protocolo ni «//».
 */
function valorPermitido(valor: string): boolean {
  const v = valor.replace(/[\u0000- \u007f]+/g, "").toLowerCase();
  if (v === "" || v.startsWith("#") || v.startsWith("data:") || v.startsWith("blob:")) return true;
  if (v.startsWith("//") || v.startsWith("\\") || v.startsWith("/\\")) return false;
  return !/^[a-z][a-z0-9+.-]*:/.test(v);
}

export function apuntaFuera(html: string): boolean {
  return [html, sinEntidades(html)].some(
    (t) =>
      /https?:\/\/(?!www\.w3\.org\/)/i.test(t) ||
      [...t.matchAll(ATRIBUTO_URL)].some((m) => !valorPermitido(sinEntidades(m[1] ?? m[2] ?? m[3] ?? ""))) ||
      /url\(\s*["']?\s*\/\//i.test(t) ||
      /<meta[^>]+http-equiv\s*=\s*["']?\s*refresh/i.test(t),
  );
}

const b64 = z.string().max(MAX_CAPTURA).regex(/^[A-Za-z0-9+/=\s]+$/);
const esquema = z.object({
  leadId: z.uuid(),
  envio: z.string().min(1).max(40),
  html: z
    .string()
    .max(MAX_HTML)
    .refine((h) => DOCTYPE.test(h), "no es html")
    .refine((h) => !apuntaFuera(h), "apunta fuera"),
  capturas: z.object({ escritorio: b64, movil: b64 }),
  resumen: z.string().trim().min(1).max(1500),
  porConfirmar: z.array(z.string().trim().min(1).max(300)).max(12),
  fotos: z.array(z.string().trim().min(1).max(300)).max(30),
  prueba: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const denegado = autorizarAgente(req);
  if (denegado) return denegado;
  const crudo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const caps = (crudo?.capturas ?? {}) as Record<string, unknown>;
  if (typeof crudo?.html === "string" && crudo.html.length > MAX_HTML) return NextResponse.json({ ok: false, error: "demasiado_grande" }, { status: 413 });
  if ([caps.escritorio, caps.movil].some((c) => typeof c === "string" && c.length > MAX_CAPTURA)) return NextResponse.json({ ok: false, error: "demasiado_grande" }, { status: 413 });
  const p = esquema.safeParse(crudo);
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });
  const d = p.data;
  const prueba = d.prueba === true;
  if (prueba && !pruebaPermitida(d.leadId)) return NextResponse.json({ ok: false, error: "prueba_no_permitida" }, { status: 403 });

  const leido = await leerLeadAgente(d.leadId);
  if (!leido || !leido.req || leido.req.enviado_en !== d.envio) return NextResponse.json({ ok: false, error: "envio_distinto" }, { status: 409 });
  const { lead, notas, estado } = leido;
  if (!prueba && estado?.estado === "entregada" && estado.envio === d.envio) return NextResponse.json({ ok: true, yaEntregada: true });
  // Si alguien ya ha avanzado el lead a mano, la propuesta se entrega igual (sin tocar su fase).
  // Descartado o ya cliente, no.
  const fuera = esFaseDescarte(lead.fase) || lead.fase === "cliente";
  const comoInicial = { ...lead, fase: FASES_TRABAJABLES.includes(lead.fase) ? lead.fase : ("nuevo" as const) };
  if (!prueba && (fuera || clasificar(comoInicial, notas, new Date(), desdeActivacion()) !== "trabajar")) {
    return NextResponse.json({ ok: false, error: "no_pendiente" }, { status: 409 });
  }
  const html = conPoliticaSegura(d.html);

  const aviso = avisoLandingLista("dinkbit", { ...lead, fase: "landing_lista" }, { nombre: "Paula Garcia", rol: "comercial" });
  const mensaje = aviso ? (new URL(aviso.web).searchParams.get("text") ?? "") : "";
  const ultimaNota = estado?.estado === "falta_info" ? notas.filter((n) => Date.parse(n.created_at) > Date.parse(estado.pedido_at)).at(-1)?.created_at : undefined;
  const vence = sumarDiasLaborables(new Date(ultimaNota ?? d.envio), 2);
  const archivo = `${slugArchivo(lead.negocio)}.html`;

  if (!prueba) {
    const g = await guardarPropuesta(lead.id, d.envio, html);
    if (!g.ok) return NextResponse.json({ ok: false, error: "no_guardada" }, { status: 500 });
  }
  const correo = correoPropuestaLista({
    negocio: lead.negocio, contacto: (lead.contacto ?? "").trim().split(/\s+/)[0] ?? "", resumen: d.resumen, porConfirmar: d.porConfirmar, fotos: d.fotos,
    mensaje, aviso, fichaUrl: FICHA_BASE + lead.id, vence, archivo,
  });
  const envio = await enviarInterno(correo, {
    prueba,
    clave: `propuesta-${lead.id}-${d.envio}`,
    adjuntos: [
      { filename: archivo, content: Buffer.from(html).toString("base64"), content_type: "text/html" },
      { filename: "captura-escritorio.jpg", content: d.capturas.escritorio.replace(/\s/g, ""), content_type: "image/jpeg" },
      { filename: "captura-movil.jpg", content: d.capturas.movil.replace(/\s/g, ""), content_type: "image/jpeg" },
    ],
  });
  if (!envio.ok) return NextResponse.json({ ok: false, error: envio.error }, { status: 502 });
  if (prueba) return NextResponse.json({ ok: true, prueba: true });

  // El email ya ha salido: lo demás no lo deshace. Lo que falle se avisa y queda en el log.
  const avisos: string[] = [];
  if (FASES_TRABAJABLES.includes(lead.fase)) {
    try {
      await moverALandingLista(lead.id, "Propuesta de landing preparada de forma automática y enviada a Paula y Yael. Aún no se ha avisado al cliente.");
    } catch (e) {
      console.error("[web-gratis/agente/entregar] fase", e);
      avisos.push("fase");
    }
  }
  try {
    if (!(await tareaExiste(lead.id, TITULO_TAREA))) {
      const t = await crearTarea({ marcaId: lead.marca_id, leadId: lead.id, titulo: TITULO_TAREA, vence, venceHora: null, asignadaA: await idRevisora(), creadaPor: null, notas: `La landing va adjunta en el email «${correo.subject}». Si está bien, pide cita desde el WhatsApp de Dinkbit (657) con el botón de la ficha.` });
      if (!t.ok) avisos.push("tarea");
    }
  } catch (e) {
    console.error("[web-gratis/agente/entregar] tarea", e);
    avisos.push("tarea");
  }
  const s = await mezclarExtraLead(lead.id, { propuesta_web: { estado: "entregada", envio: d.envio, entregada_at: new Date().toISOString() } });
  if (!s.ok) avisos.push("estado");
  if (avisos.length) console.error("[web-gratis/agente/entregar] entregada con avisos", lead.id, avisos);
  return NextResponse.json({ ok: true, ...(avisos.length ? { avisos } : {}) });
}
