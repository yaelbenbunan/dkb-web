/**
 * Botón «Pedir cita por WhatsApp» de los leads en «Landing lista». No envía
 * nada ni usa la API: abre el chat con el mensaje escrito, en el WhatsApp que
 * tenga abierto quien lo pulsa, y esa persona lo revisa y lo envía. Puro.
 */

import { CONTACT_INFO } from "../contact-info";
import { importe } from "../web-gratis-presupuesto";
import { MARCA_DINKBIT_SLUG, type Fase, type Rol } from "./dominio";

/**
 * Teléfono como lo pide WhatsApp: con prefijo de país y solo cifras. Sin
 * prefijo solo se aceptan números españoles: adivinar el país podría abrir el
 * chat de otra persona. `fijo`: puede no tener WhatsApp.
 */
export function numeroWhatsApp(raw: string | null | undefined): { numero: string; fijo: boolean } | null {
  const limpio = (raw ?? "").trim();
  const internacional = /^(\+|00)/.test(limpio);
  const cifras = limpio.replace(/\D/g, "").replace(/^00/, "");
  const nacional = /^(?:34)?([6-9]\d{8})$/.exec(cifras)?.[1];
  if (nacional && (!internacional || cifras.startsWith("34"))) return { numero: `34${nacional}`, fijo: /^[89]/.test(nacional) };
  if (!internacional || cifras.startsWith("34") || !/^[1-9]\d{7,14}$/.test(cifras)) return null;
  return { numero: cifras, fijo: false };
}

export interface AvisoWhatsApp {
  /** WhatsApp Web, para el ordenador. */
  web: string;
  /** Abre la app, para el móvil. */
  app: string;
  fijo: boolean;
}

interface LeadAviso {
  fase: Fase;
  negocio: string;
  contacto: string | null;
  telefono: string | null;
  excluido: boolean;
  archivado?: boolean;
}

const nombreDePila = (nombre: string | null) => (nombre ?? "").trim().split(/\s+/)[0];

/** Los enlaces del botón, o null si a este lead o a esta persona no le toca. */
export function avisoLandingLista(slug: string, lead: LeadAviso, usuaria: { nombre: string; rol: Rol }): AvisoWhatsApp | null {
  if (slug !== MARCA_DINKBIT_SLUG || lead.fase !== "landing_lista" || lead.excluido || lead.archivado) return null;
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return null;
  const tel = numeroWhatsApp(lead.telefono);
  if (!tel) return null;
  const cliente = nombreDePila(lead.contacto);
  const texto = encodeURIComponent(
    `Hola${cliente ? `, ${cliente}` : ""}. Soy ${nombreDePila(usuaria.nombre)}, de dinkbit. Ya tenemos lista la propuesta para la web de ${lead.negocio.trim()} 🎉 ` +
      `¿Cuándo te viene bien que te la enseñemos? Puedes elegir hueco aquí: ${CONTACT_INFO.calendly}`,
  );
  return {
    web: `https://web.whatsapp.com/send?phone=${tel.numero}&text=${texto}`,
    app: `https://wa.me/${tel.numero}?text=${texto}`,
    fijo: tel.fijo,
  };
}

/**
 * Botón «Enviar por WhatsApp» de los leads en «Revisión del cliente»: le manda
 * el enlace para que comente su propuesta con pines. Mismas condiciones que
 * `avisoLandingLista`.
 */
export function avisoRevisionCliente(slug: string, lead: LeadAviso, usuaria: { nombre: string; rol: Rol }, enlace: string): AvisoWhatsApp | null {
  if (slug !== MARCA_DINKBIT_SLUG || lead.fase !== "revision_cliente" || lead.excluido || lead.archivado) return null;
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return null;
  const tel = numeroWhatsApp(lead.telefono);
  if (!tel) return null;
  const cliente = nombreDePila(lead.contacto);
  const texto = encodeURIComponent(
    `Hola${cliente ? `, ${cliente}` : ""}. Aquí tienes tu propuesta para que nos digas qué cambiarías: toca «Comentar» y pulsa donde quieras un cambio. ${enlace}`,
  );
  return {
    web: `https://web.whatsapp.com/send?phone=${tel.numero}&text=${texto}`,
    app: `https://wa.me/${tel.numero}?text=${texto}`,
    fijo: tel.fijo,
  };
}

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Botón «Pedir cita por WhatsApp» del embudo «Web gratis»: en «Nuevo», pasadas
 * 24 h desde que llegó el lead. Mismas condiciones de marca, rol y teléfono que
 * los demás. `web` es la que dejó en el formulario, si la dejó.
 */
export function avisoPedirCita(
  slug: string,
  lead: LeadAviso & { created_at: string; web?: string | null },
  usuaria: { nombre: string; rol: Rol },
  ahora: Date,
): AvisoWhatsApp | null {
  if (slug !== MARCA_DINKBIT_SLUG || lead.fase !== "nuevo" || lead.excluido || lead.archivado) return null;
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return null;
  const llegada = Date.parse(lead.created_at);
  if (!Number.isFinite(llegada) || ahora.getTime() - llegada < DIA_MS) return null;
  const tel = numeroWhatsApp(lead.telefono);
  if (!tel) return null;
  const cliente = nombreDePila(lead.contacto);
  const web = (lead.web ?? "").trim();
  const texto = encodeURIComponent(
    `Hola${cliente ? `, ${cliente}` : ""}. Soy ${nombreDePila(usuaria.nombre)}, de dinkbit. Hemos recibido tu solicitud para la web de ${lead.negocio.trim()}${web ? ` (${web})` : ""} 🙌 ` +
      `¿Cuándo te viene bien que hablemos para preparártela? Puedes elegir hueco aquí: ${CONTACT_INFO.calendly}`,
  );
  return {
    web: `https://web.whatsapp.com/send?phone=${tel.numero}&text=${texto}`,
    app: `https://wa.me/${tel.numero}?text=${texto}`,
    fijo: tel.fijo,
  };
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Botón «Enviar el presupuesto por WhatsApp» de «Presupuesto enviado» (embudo
 * «Web gratis»): el enlace para ver la web, sin comentarios, y el resumen del
 * presupuesto. El PDF lo adjunta a mano quien lo envía. Mismas condiciones que
 * `avisoLandingLista`.
 */
export function avisoPresupuesto(
  slug: string,
  lead: LeadAviso,
  usuaria: { nombre: string; rol: Rol },
  enlace: string,
  p: { precio: number; confirmar_antes: string },
): AvisoWhatsApp | null {
  if (slug !== MARCA_DINKBIT_SLUG || lead.fase !== "propuesta" || lead.excluido || lead.archivado) return null;
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return null;
  const tel = numeroWhatsApp(lead.telefono);
  if (!tel) return null;
  const cliente = nombreDePila(lead.contacto);
  const fecha = FECHA_CORTA.format(new Date(`${p.confirmar_antes}T12:00:00Z`));
  const texto = encodeURIComponent(
    `Hola${cliente ? `, ${cliente}` : ""}. Aquí tienes tu web para que la veas con calma: ${enlace}\n\n` +
      `Te adjunto el presupuesto: ${importe(p.precio)} + IVA, con el hosting del primer año incluido si confirmas antes del ${fecha}. Cualquier duda, me dices.`,
  );
  return {
    web: `https://web.whatsapp.com/send?phone=${tel.numero}&text=${texto}`,
    app: `https://wa.me/${tel.numero}?text=${texto}`,
    fijo: tel.fijo,
  };
}
