/**
 * Aviso a dinkbit cuando un cliente deja comentarios en su web externa. Todo lo
 * que escribe el cliente se escapa. Puro.
 */

import { dispositivo } from "./propuesta-comentarios";
import { enlaceAPagina, nombrePagina, type WebExterna } from "./revision-externa";
import { boton, esc, marco, type Correo } from "./web-gratis-agente-emails";
import { FICHA_BASE } from "./web-gratis-agente-servidor";

export function correoRevisionExterna(
  web: WebExterna,
  comentarios: { numero: number; texto: string; ancho_vista: number; pagina: string | null }[],
): Correo {
  const n = comentarios.length;
  const subject = `${web.negocio} ha dejado ${n} ${n === 1 ? "comentario" : "comentarios"} en su web`;
  const ficha = FICHA_BASE + web.lead;
  const filas = comentarios
    .map((c) => `<li><b>${c.numero}.</b> ${esc(c.texto)} <span style="color:#64748b">(${esc(nombrePagina(c.pagina))} · ${dispositivo(c.ancho_vista)})</span></li>`)
    .join("");
  const html = marco(
    `<h2 style="margin:0 0 14px">${esc(subject)}</h2>` +
      `<p>Los ha puesto con pines sobre su web. En la ficha puedes marcarlos como hechos.</p>` +
      `<ul>${filas}</ul><p>${boton(enlaceAPagina(web, comentarios[0]?.pagina ?? null), "Verlos en su web", "#057cf6")}${boton(ficha, "Abrir la ficha", "#0f172a")}</p>`,
  );
  const text = `${subject}\n\n${comentarios.map((c) => `${c.numero}. ${c.texto} (${nombrePagina(c.pagina)} · ${dispositivo(c.ancho_vista)})`).join("\n")}\n\nFicha: ${ficha}`;
  return { subject, html, text };
}
