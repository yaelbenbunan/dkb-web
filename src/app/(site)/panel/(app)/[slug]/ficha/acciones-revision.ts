"use server";

import { revalidatePath } from "next/cache";
import { marcarComentario } from "@/lib/propuesta-db";
import { webDeMarca, websExternas } from "@/lib/revision-externa";
import { accesoMarcaAccion } from "@/lib/ventas/auth";

/** Marca como hecho (o no) un comentario de la revisión de la web del cliente. Solo el equipo. */
export async function marcarComentarioWebAction(marcaSlug: string, id: string, hecho: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const acceso = await accesoMarcaAccion(marcaSlug, "ficha");
  if (!acceso.ok) return acceso;
  if (acceso.usuaria.rol !== "admin" && acceso.usuaria.rol !== "comercial") return { ok: false, error: "No tienes permiso para esto." };
  const leadId = acceso.marca.lead_origen_id;
  if (!leadId || !webDeMarca(websExternas(process.env.REVISIONES_EXTERNAS), acceso.marca.slug)) return { ok: false, error: "Esta ficha no tiene revisión de web." };
  if (!(await marcarComentario(id, leadId, hecho))) return { ok: false, error: "No se ha podido guardar." };
  revalidatePath(`/panel/${acceso.marca.slug}/ficha`);
  return { ok: true };
}
