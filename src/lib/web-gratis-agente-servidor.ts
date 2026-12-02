import "server-only";
import { Resend } from "resend";
import { leerRequisitosGuardados } from "./requisitos-web";
import { destinatariasAviso } from "./whatsapp/aviso-email";
import { getLead, getMarcaPorSlug, type Lead } from "./ventas/db";
import { MARCA_DINKBIT_SLUG } from "./ventas/dominio";
import { leerEstadoPropuesta } from "./web-gratis-agente";
import { notasDelEquipo } from "./web-gratis-agente-db";

/** Lo común de `entregar` y `falta-info`: leer el lead y mandar los emails internos. */

export const FICHA_BASE = `https://www.dinkbit.es/panel/${MARCA_DINKBIT_SLUG}/leads/`;
export const EMAIL_PRUEBA = "yael@dinkbit.com";
/** Las únicas que pueden recibir estos emails, aunque cambie AVISO_LEADS_WHATSAPP. */
export const DESTINATARIAS_PERMITIDAS = ["paula.garcia@dinkbit.com", "yael@dinkbit.com"];

export async function leerLeadAgente(id: string) {
  const [lead, marca] = await Promise.all([getLead(id), getMarcaPorSlug(MARCA_DINKBIT_SLUG)]);
  // Solo leads de dinkbit: la clave no sirve para otras marcas.
  if (!lead || !marca || lead.marca_id !== marca.id) return null;
  const notas = (await notasDelEquipo([id])).get(id) ?? [];
  return { lead, notas, req: leerRequisitosGuardados(lead.extra?.requisitos_web), estado: leerEstadoPropuesta(lead.extra) };
}

export type Adjunto = { filename: string; content: string; content_type: string };

/** Envía a las destinatarias del servidor (o solo a Yael en prueba). Nunca a quien diga la petición. */
export async function enviarInterno(
  correo: { subject: string; html: string; text: string },
  opciones: { prueba: boolean; clave?: string; adjuntos?: Adjunto[] },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_EMAIL_FROM;
  const to = opciones.prueba
    ? [EMAIL_PRUEBA]
    : destinatariasAviso(process.env.AVISO_LEADS_WHATSAPP).filter((e) => DESTINATARIAS_PERMITIDAS.includes(e.trim().toLowerCase()));
  if (!apiKey || !from || to.length === 0) return { ok: false, error: "email_no_configurado" };
  const { error } = await new Resend(apiKey).emails.send(
    { from, to, subject: opciones.prueba ? `[Prueba] ${correo.subject}` : correo.subject, html: correo.html, text: correo.text, ...(opciones.adjuntos ? { attachments: opciones.adjuntos } : {}) },
    ...((opciones.clave && !opciones.prueba ? [{ idempotencyKey: opciones.clave }] : []) as [{ idempotencyKey: string }] | []),
  );
  if (error) {
    console.error("[web-gratis-agente] Resend rechazó el email", error.message);
    return { ok: false, error: "email_fallido" };
  }
  return { ok: true };
}

export function slugArchivo(negocio: string): string {
  const s = negocio.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (s || "propuesta").slice(0, 60);
}

export type LeadLeido = NonNullable<Awaited<ReturnType<typeof leerLeadAgente>>>;
export type { Lead };
