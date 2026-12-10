"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import { accesoMarcaAccion } from "@/lib/ventas/auth";
import { getLead, mezclarExtraLead } from "@/lib/ventas/db";
import { claveFlujo, EMBUDO_WEB_GRATIS } from "@/lib/ventas/dominio";
import { resultadoConFicha, type ResultadoAccion } from "@/lib/ventas/resultado";
import { cambiarFaseManual } from "@/lib/ventas/servicios";
import { desactivarEnlaces, rutaPropuesta } from "@/lib/propuesta-db";
import { leerEstadoPropuesta } from "@/lib/web-gratis-agente";
import { hoyMadrid, importe, leerPresupuesto, numeroPresupuesto } from "@/lib/web-gratis-presupuesto";
import { correoFacturacion, DESTINATARIAS_FACTURACION, leerFacturacion, leerRechazo, textoMotivo } from "@/lib/web-gratis-cierre";

/** Solo el equipo (admin y comercial), en leads del embudo «Web gratis» de la marca de la URL. */
async function accesoCierre(slug: string, leadId: string) {
  const acceso = await accesoMarcaAccion(slug, "leads");
  if (!acceso.ok) return acceso;
  if (acceso.usuaria.rol !== "admin" && acceso.usuaria.rol !== "comercial") return { ok: false as const, error: "No tienes permiso para esto." };
  const lead = await getLead(leadId);
  if (!lead || lead.marca_id !== acceso.marca.id) return { ok: false as const, error: "Lead no encontrado." };
  if (claveFlujo(acceso.marca.slug, lead) !== EMBUDO_WEB_GRATIS) return { ok: false as const, error: "Este lead no es del embudo «Web gratis»." };
  return { ...acceso, lead };
}

function refrescar(slug: string) {
  revalidatePath(`/panel/${slug}`, "layout");
  revalidatePath("/panel/hoy");
}

/** «Rechazado» con su motivo (en extra.rechazo y en el historial). */
export async function rechazarAction(slug: string, leadId: string, _prev: ResultadoAccion | null, fd: FormData): Promise<ResultadoAccion> {
  const acceso = await accesoCierre(slug, leadId);
  if (!acceso.ok) return acceso;
  const leido = leerRechazo(fd);
  if (!leido.ok) return leido;
  const { motivo, nota } = leido.datos;
  const s = await mezclarExtraLead(leadId, { rechazo: { motivo, nota, at: new Date().toISOString(), por: acceso.usuaria.nombre } });
  if (!s.ok) return { ok: false, error: "No se ha podido guardar el motivo. Vuelve a intentarlo." };
  const res = await cambiarFaseManual({ usuaria: acceso.usuaria, leadId, cambio: { fase: "rechazado", nota: `Motivo: ${textoMotivo(motivo)}${nota ? `. ${nota}` : ""}` } });
  if (!res.ok) return res;
  refrescar(slug);
  return { ok: true, mensaje: "Rechazado. Motivo guardado." };
}

/** Email a quien factura. Una sola vez por lead aunque se pulse dos veces. */
async function enviarFacturacion(correo: { subject: string; html: string; text: string }, clave: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_EMAIL_FROM;
  if (!apiKey || !from) return false;
  try {
    const { error } = await new Resend(apiKey).emails.send({ from, to: DESTINATARIAS_FACTURACION, ...correo }, { idempotencyKey: clave });
    if (error) console.error("[web-gratis] email de facturación rechazado:", error.message);
    return !error;
  } catch (e) {
    console.error("[web-gratis] email de facturación:", e);
    return false;
  }
}

/** «Cliente»: guarda los datos de facturación, cambia la fase (y crea la ficha) y avisa a Alicia y Yael. */
export async function pasarAClienteAction(slug: string, leadId: string, _prev: ResultadoAccion | null, fd: FormData): Promise<ResultadoAccion> {
  const acceso = await accesoCierre(slug, leadId);
  if (!acceso.ok) return acceso;
  const leido = leerFacturacion(fd);
  if (!leido.ok) return leido;
  const datos = leido.datos;
  const s = await mezclarExtraLead(leadId, { facturacion: { ...datos, at: new Date().toISOString(), por: acceso.usuaria.nombre } });
  if (!s.ok) return { ok: false, error: "No se han podido guardar los datos. Vuelve a intentarlo." };
  const res = await cambiarFaseManual({
    usuaria: acceso.usuaria,
    leadId,
    cambio: { fase: "cliente", nota: `Facturación: ${datos.concepto} · ${datos.precio} € sin IVA (${datos.pago === "unico" ? "pago único" : "mensual"})` },
  });
  if (!res.ok) return res;
  const enviado = await enviarFacturacion(correoFacturacion({ negocio: acceso.lead.negocio, leadId, quien: acceso.usuaria.nombre, datos }), `facturacion-${leadId}`);
  refrescar(slug);
  return resultadoConFicha(res, enviado ? "Ya es cliente. Email enviado a Alicia y Yael para la factura." : "Ya es cliente, pero el email a Alicia y Yael no ha salido: avísalas tú.");
}

/**
 * «Generar presupuesto»: guarda los datos (extra.presupuesto_web) y, si venía de
 * «Presentación hecha», pasa a «Presupuesto enviado» y apaga el enlace de
 * comentarios. En «Presupuesto enviado» solo corrige los datos. El PDF se
 * descarga después desde la ficha.
 */
export async function generarPresupuestoAction(slug: string, leadId: string, _prev: ResultadoAccion | null, fd: FormData): Promise<ResultadoAccion> {
  const acceso = await accesoCierre(slug, leadId);
  if (!acceso.ok) return acceso;
  const { lead } = acceso;
  if (lead.fase !== "revision_cliente" && lead.fase !== "propuesta") return { ok: false, error: "El presupuesto se hace después de la presentación." };
  if (!rutaPropuesta(leadId, leerEstadoPropuesta(lead.extra))) return { ok: false, error: "Este lead no tiene la web guardada en el sistema: sin ella no hay enlace que mandarle." };
  const ahora = new Date();
  const leido = leerPresupuesto(fd, ahora);
  if (!leido.ok) return leido;
  const datos = leido.datos;
  const fecha = hoyMadrid(ahora);
  const s = await mezclarExtraLead(leadId, {
    presupuesto_web: { ...datos, numero: numeroPresupuesto(lead.codigo_cliente, ahora), fecha, at: ahora.toISOString(), por: acceso.usuaria.nombre },
  });
  if (!s.ok) return { ok: false, error: "No se ha podido guardar el presupuesto. Vuelve a intentarlo." };
  if (lead.fase === "revision_cliente") {
    const res = await cambiarFaseManual({ usuaria: acceso.usuaria, leadId, cambio: { fase: "propuesta", nota: `Presupuesto: ${datos.concepto} · ${importe(datos.precio)} + IVA` } });
    if (!res.ok) return res;
    // Ya no comenta: el enlace con pines deja de valer (también lo comprueba la fase).
    await desactivarEnlaces(leadId);
  }
  refrescar(slug);
  return { ok: true, mensaje: "Presupuesto listo. Descarga el PDF y envíalo por WhatsApp." };
}
