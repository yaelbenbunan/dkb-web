import type { AvisoWhatsApp } from "./ventas/whatsapp-manual";

/**
 * Emails internos de las propuestas automáticas de «Web gratis», para Paula y
 * Yael. Siguen los enviados a mano el 2026-12-02. Todo lo que viene del lead o
 * de la tarea programada se escapa: aquí no entra HTML de nadie.
 */

export type Correo = { subject: string; html: string; text: string };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lista = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
export const boton = (url: string, texto: string, color: string) =>
  `<a href="${esc(url)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;font-weight:bold;padding:13px 20px;border-radius:6px;margin:0 8px 10px 0">${esc(texto)}</a>`;
export const marco = (html: string) => `<div style="font:16px/1.55 Helvetica,Arial,sans-serif;color:#0f172a;max-width:620px">${html}</div>`;
const fecha = (iso: string) => iso.split("-").reverse().join("/");

export function correoPropuestaLista(i: {
  negocio: string;
  contacto: string;
  resumen: string;
  porConfirmar: string[];
  fotos: string[];
  mensaje: string;
  aviso: AvisoWhatsApp | null;
  fichaUrl: string;
  vence: string;
  archivo: string;
}): Correo {
  const quien = i.contacto ? ` (${i.contacto})` : "";
  const whatsapp = i.aviso
    ? `<p><b>2. Si está bien, pídele cita para enseñársela</b>, como tarde el ${fecha(i.vence)}. Enséñasela en la cita y no le mandes el archivo. El botón abre WhatsApp Web con el mensaje escrito: usa el WhatsApp de Dinkbit (657), revísalo y envíalo tú.</p>
<blockquote style="border-left:4px solid #057cf6;margin:0 0 18px;padding:6px 14px;background:#f1f5f9">${esc(i.mensaje)}</blockquote>
<p>${boton(i.aviso.web, "Escribir por WhatsApp", "#12723c")}${boton(i.fichaUrl, "Abrir la ficha", "#0f172a")}</p>
${i.aviso.fijo ? "<p><b>Ojo:</b> su número es un fijo. Si no tiene WhatsApp, llámale.</p>" : ""}`
    : `<p><b>2. Si está bien, pídele cita para enseñársela</b>, como tarde el ${fecha(i.vence)}. Su teléfono no tiene un móvil válido: llámale o escríbele por email.</p>
<p>${boton(i.fichaUrl, "Abrir la ficha", "#0f172a")}</p>`;
  const html = marco(`<h2 style="margin:0 0 14px">La landing de ${esc(i.negocio)} está lista para revisar</h2>
<p>Lead${esc(quien)}. Descarga <b>${esc(i.archivo)}</b> y ábrela en el navegador del ordenador. También van capturas de escritorio y móvil. <b>Al cliente no se le ha avisado.</b></p>
<p><b>La idea:</b> ${esc(i.resumen)}</p>
<p><b>1. Revísala.</b> Paula, si quieres cambios, díselo a Yael antes de escribir al cliente.${i.porConfirmar.length ? " Hay que confirmar con el cliente:" : ""}</p>
${i.porConfirmar.length ? lista(i.porConfirmar) : ""}
${i.fotos.length ? `<p><b>Fotos:</b></p>${lista(i.fotos)}` : ""}
${whatsapp}
<p>El lead está en «Landing lista» y tienes la tarea «Revisar landing y pedir cita por WhatsApp» para el ${fecha(i.vence)}. Márcala como hecha cuando le hayas pedido la cita.</p>
<p style="color:#64748b;font-size:13px">Propuesta preparada de forma automática. El formulario de la landing es una muestra y no envía datos.</p>`);
  const text = [
    `La landing de ${i.negocio} está lista para revisar. Al cliente no se le ha avisado.`,
    `La idea: ${i.resumen}`,
    `1. Descarga ${i.archivo} y ábrela en el navegador. Si quieres cambios, díselo a Yael.`,
    ...(i.porConfirmar.length ? ["Hay que confirmar con el cliente:", ...i.porConfirmar.map((x) => `- ${x}`)] : []),
    ...(i.fotos.length ? ["Fotos:", ...i.fotos.map((x) => `- ${x}`)] : []),
    `2. Si está bien, pídele cita como tarde el ${fecha(i.vence)}, desde el WhatsApp de Dinkbit (657). Enséñasela en la cita y no le mandes el archivo.`,
    ...(i.aviso ? [`Mensaje: ${i.mensaje}`, `WhatsApp: ${i.aviso.web}`] : ["Su teléfono no tiene un móvil válido: llámale o escríbele por email."]),
    `Ficha: ${i.fichaUrl}`,
  ].join("\n\n");
  return { subject: `Landing lista para revisar: ${i.negocio}`, html, text };
}

export function correoFaltaInfo(i: { negocio: string; contacto: string; preguntas: string[]; fichaUrl: string; recordatorio: boolean }): Correo {
  const asunto = `Falta información para la propuesta de ${i.negocio}`;
  const quien = i.contacto ? ` (${i.contacto})` : "";
  const html = marco(`<h2 style="margin:0 0 14px">${i.recordatorio ? "Recordatorio: " : ""}necesito más información de ${esc(i.negocio)}</h2>
<p>Para preparar la propuesta de este lead${esc(quien)} me falta:</p>
${lista(i.preguntas)}
<p><b>Escribe la respuesta en una nota del lead</b>, en su ficha del panel. En la siguiente revisión (dos al día, de lunes a viernes) la leo y preparo la propuesta. Si solo tiene Instagram, describe qué ofrece, en qué zona trabaja y su estilo.</p>
<p>${boton(i.fichaUrl, "Abrir la ficha", "#0f172a")}</p>
<p><b>Al cliente no se le ha escrito.</b></p>`);
  const text = [
    `${i.recordatorio ? "Recordatorio: " : ""}necesito más información de ${i.negocio}${quien} para preparar su propuesta:`,
    ...i.preguntas.map((x) => `- ${x}`),
    "Escribe la respuesta en una nota del lead, en su ficha del panel. En la siguiente revisión (dos al día, de lunes a viernes) la leo y sigo.",
    `Ficha: ${i.fichaUrl}`,
    "Al cliente no se le ha escrito.",
  ].join("\n\n");
  return { subject: `${i.recordatorio ? "Recordatorio: " : ""}${asunto}`, html, text };
}
