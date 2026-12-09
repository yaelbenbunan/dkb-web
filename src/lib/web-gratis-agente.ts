/**
 * Reglas de las propuestas automáticas de «Hacemos tu web gratis»: qué leads
 * hay que trabajar, cuáles esperan información y qué se le enseña a la tarea
 * programada. Puro (sin base de datos), para probarlo sin red.
 *
 * La tarea programada solo ve lo que devuelve `aPendienteDto`: nunca el email
 * ni el teléfono del lead.
 */

import { leerRequisitosGuardados } from "./requisitos-web";
import type { Fase } from "./ventas/dominio";

export type EstadoPropuesta =
  | { estado: "entregada"; envio: string; entregada_at: string; /** Versión nueva guardada sin avisar (ruta en el bucket). */ archivo?: string }
  | { estado: "falta_info"; envio: string; pedido_at: string; preguntas: string[]; recordado_at?: string };

/** Fases en las que todavía se prepara la propuesta. Más allá, alguien ya lleva el lead. */
export const FASES_TRABAJABLES: readonly Fase[] = ["nuevo", "cita_agendada", "contactado", "volver_a_llamar"];

export type Clasificacion = "trabajar" | "esperando" | "recordar" | "fuera";

const texto = (x: unknown) => (typeof x === "string" ? x : "");

/** Lee `extra.propuesta_web` sin fiarse de su forma. */
export function leerEstadoPropuesta(extra: Record<string, unknown> | null | undefined): EstadoPropuesta | null {
  const v = extra?.propuesta_web;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const p = v as Record<string, unknown>;
  if (p.estado === "entregada" && texto(p.envio)) {
    return { estado: "entregada", envio: texto(p.envio), entregada_at: texto(p.entregada_at), ...(texto(p.archivo) ? { archivo: texto(p.archivo) } : {}) };
  }
  if (p.estado === "falta_info" && texto(p.envio) && texto(p.pedido_at)) {
    return {
      estado: "falta_info",
      envio: texto(p.envio),
      pedido_at: texto(p.pedido_at),
      preguntas: Array.isArray(p.preguntas) ? p.preguntas.filter((x): x is string => typeof x === "string") : [],
      ...(texto(p.recordado_at) ? { recordado_at: texto(p.recordado_at) } : {}),
    };
  }
  return null;
}

const DIA_MADRID = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

/** Fecha `YYYY-MM-DD` tras sumar `dias` laborables (lunes a viernes, sin festivos) al día de Madrid de `desde`. */
export function sumarDiasLaborables(desde: Date, dias: number): string {
  const fecha = new Date(`${DIA_MADRID.format(desde)}T12:00:00Z`);
  let quedan = dias;
  while (quedan > 0) {
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    const d = fecha.getUTCDay();
    if (d !== 0 && d !== 6) quedan--;
  }
  return fecha.toISOString().slice(0, 10);
}

/**
 * Qué toca hacer con un lead en esta revisión.
 * - `fuera`: no es de la landing, es anterior a la activación, ya lo lleva
 *   alguien o la propuesta de su último envío ya está entregada. Un envío
 *   nuevo tras la entrega tampoco vuelve: lo decide el equipo.
 * - `esperando` / `recordar`: se pidió información y nadie ha respondido en
 *   una nota; a los 2 días laborables se recuerda una sola vez.
 * - `trabajar`: hay que hacer la propuesta.
 */
export function clasificar(
  lead: { fase: Fase; archivado?: boolean; excluido: boolean; extra?: Record<string, unknown> | null },
  notasEquipo: { created_at: string }[],
  ahora: Date,
  desde: string,
): Clasificacion {
  if (lead.archivado || lead.excluido || !FASES_TRABAJABLES.includes(lead.fase)) return "fuera";
  const req = leerRequisitosGuardados(lead.extra?.requisitos_web);
  if (!req || req.origen !== "web-gratis" || !req.enviado_en || Date.parse(req.enviado_en) < Date.parse(desde)) return "fuera";
  const estado = leerEstadoPropuesta(lead.extra);
  if (estado?.estado === "entregada") return "fuera";
  if (estado?.estado === "falta_info") {
    if (notasEquipo.some((n) => Date.parse(n.created_at) > Date.parse(estado.pedido_at))) return "trabajar";
    if (estado.recordado_at) return "esperando";
    return DIA_MADRID.format(ahora) >= sumarDiasLaborables(new Date(estado.pedido_at), 2) ? "recordar" : "esperando";
  }
  return "trabajar";
}

export interface PendienteDto {
  id: string;
  negocio: string;
  contacto: string;
  /** `enviado_en` del envío: identifica la propuesta al entregarla. */
  envio: string;
  llegada: string;
  clasificacion: "trabajar" | "recordar";
  requisitos: {
    negocio: string;
    servicios: string;
    detalles: { pregunta: string; respuesta: string }[];
    archivos: { nombre: string; campo: string; url: string | null }[];
  };
  redes: string | null;
  notasEquipo: { texto: string; fecha: string }[];
  preguntasPrevias: string[];
}

/** Lo que ve la tarea programada de un lead: sin email, teléfono ni consentimiento. */
export function aPendienteDto(
  lead: { id: string; negocio: string; contacto: string | null; created_at: string; extra?: Record<string, unknown> | null; email?: string | null; telefono?: string | null },
  notasEquipo: { nota: string | null; created_at: string }[],
  enlaces: Map<string, string>,
  clasificacion: "trabajar" | "recordar",
): PendienteDto {
  const req = leerRequisitosGuardados(lead.extra?.requisitos_web);
  const estado = leerEstadoPropuesta(lead.extra);
  return {
    id: lead.id,
    negocio: lead.negocio,
    contacto: (lead.contacto ?? "").trim().split(/\s+/)[0] ?? "",
    envio: req?.enviado_en ?? "",
    llegada: lead.created_at,
    clasificacion,
    requisitos: {
      negocio: req?.negocio ?? "",
      servicios: req?.servicios ?? "",
      detalles: req?.detalles ?? [],
      archivos: (req?.archivos ?? []).map((a) => ({ nombre: a.nombre, campo: a.campo, url: enlaces.get(a.ruta) ?? null })),
    },
    redes: texto(lead.extra?.redes) || null,
    // Solo las respuestas a lo que se pidió: el resto de notas son del equipo y no le hacen falta.
    notasEquipo:
      estado?.estado === "falta_info"
        ? notasEquipo.filter((n) => n.nota && Date.parse(n.created_at) > Date.parse(estado.pedido_at)).map((n) => ({ texto: n.nota as string, fecha: n.created_at }))
        : [],
    preguntasPrevias: estado?.estado === "falta_info" ? estado.preguntas : [],
  };
}
