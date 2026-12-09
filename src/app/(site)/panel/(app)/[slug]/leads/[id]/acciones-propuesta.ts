"use server";

import { revalidatePath } from "next/cache";
import { EnvioComentarios } from "@/lib/propuesta-comentarios";
import { desactivarEnlaces, guardarTanda, marcarComentario } from "@/lib/propuesta-db";
import { accesoMarcaAccion } from "@/lib/ventas/auth";
import { getLead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

/** Solo el equipo (admin y comercial), en leads de dinkbit de la marca de la URL. */
async function accesoEquipo(slug: string, leadId: string) {
  const acceso = await accesoMarcaAccion(slug, "leads");
  if (!acceso.ok) return acceso;
  if (acceso.marca.slug !== MARCA_DINKBIT_SLUG || (acceso.usuaria.rol !== "admin" && acceso.usuaria.rol !== "comercial")) {
    return { ok: false as const, error: "No tienes permiso para esto." };
  }
  const lead = await getLead(leadId);
  if (!lead || lead.marca_id !== acceso.marca.id) return { ok: false as const, error: "Lead no encontrado." };
  return { ...acceso, lead };
}

const refrescar = (slug: string, leadId: string) => revalidatePath(`/panel/${slug}/leads/${leadId}`, "layout");

/** Comentarios con pines del equipo, desde la vista de la propuesta en el panel. */
export async function enviarComentariosEquipoAction(slug: string, leadId: string, envio: unknown): Promise<ResultadoAccion> {
  const acceso = await accesoEquipo(slug, leadId);
  if (!acceso.ok) return acceso;
  const p = EnvioComentarios.safeParse(envio);
  if (!p.success) return { ok: false, error: "Los comentarios no son válidos." };
  const g = await guardarTanda({ lead_id: leadId, autor: acceso.usuaria.nombre }, p.data, new Date());
  if (!g.ok) return { ok: false, error: "No se han podido guardar. Vuelve a intentarlo." };
  refrescar(slug, leadId);
  return { ok: true, mensaje: `${g.comentarios.length} ${g.comentarios.length === 1 ? "comentario guardado" : "comentarios guardados"}.` };
}

export async function desactivarEnlaceAction(slug: string, leadId: string): Promise<ResultadoAccion> {
  const acceso = await accesoEquipo(slug, leadId);
  if (!acceso.ok) return acceso;
  if (!(await desactivarEnlaces(leadId))) return { ok: false, error: "No se ha podido desactivar. Vuelve a intentarlo." };
  refrescar(slug, leadId);
  return { ok: true, mensaje: "Enlace desactivado. Si el lead sigue en «Revisión del cliente», al volver a abrir la ficha se crea otro." };
}

export async function marcarComentarioAction(slug: string, leadId: string, id: string, hecho: boolean): Promise<ResultadoAccion> {
  const acceso = await accesoEquipo(slug, leadId);
  if (!acceso.ok) return acceso;
  if (!(await marcarComentario(id, leadId, hecho))) return { ok: false, error: "No se ha podido guardar." };
  refrescar(slug, leadId);
  return { ok: true };
}
