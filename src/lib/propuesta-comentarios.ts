/**
 * Comentarios con pines que deja el cliente en su propuesta: qué se acepta y
 * el aviso que reciben Paula y Yael. Todo lo que escribe el cliente se escapa.
 * Puro.
 */

import { z } from "zod";
import { boton, esc, marco, type Correo } from "./web-gratis-agente-emails";
import { FICHA_BASE } from "./web-gratis-agente-servidor";

export const LIMITES = { texto: 1000, porTanda: 30, tandasDia: 10 } as const;

const Comentario = z.object({
  x_pct: z.number().finite().min(0).max(100),
  y_px: z.number().int().min(0).max(100_000),
  ancho_vista: z.number().int().min(200).max(4000),
  texto: z.string().trim().min(1).max(LIMITES.texto),
});

export const EnvioComentarios = z.object({
  tanda: z.uuid(),
  comentarios: z.array(Comentario).min(1).max(LIMITES.porTanda),
});
export type EnvioComentarios = z.infer<typeof EnvioComentarios>;

export function dispositivo(ancho_vista: number): "móvil" | "ordenador" {
  return ancho_vista < 768 ? "móvil" : "ordenador";
}

export function correoComentarios(
  negocio: string,
  leadId: string,
  comentarios: { numero: number; texto: string; ancho_vista: number }[],
): Correo {
  const nombre = negocio.replace(/\s+/g, " ").trim();
  const n = comentarios.length;
  const subject = `${nombre} ha dejado ${n} ${n === 1 ? "comentario" : "comentarios"} en su propuesta`;
  const ficha = FICHA_BASE + leadId;
  const filas = comentarios.map((c) => `<li><b>${c.numero}.</b> ${esc(c.texto)} <span style="color:#64748b">(${dispositivo(c.ancho_vista)})</span></li>`).join("");
  const html = marco(
    `<h2 style="margin:0 0 14px">${esc(subject)}</h2>` +
      `<p>Los ha puesto con pines sobre su web. En la ficha puedes verlos en su sitio con «Ver en la web» y marcarlos como hechos.</p>` +
      `<ul>${filas}</ul><p>${boton(ficha, "Abrir la ficha", "#0f172a")}</p>`,
  );
  const text = `${subject}\n\n${comentarios.map((c) => `${c.numero}. ${c.texto} (${dispositivo(c.ancho_vista)})`).join("\n")}\n\nFicha: ${ficha}`;
  return { subject, html, text };
}
