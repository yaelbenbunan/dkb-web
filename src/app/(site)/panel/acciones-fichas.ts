"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuaria } from "@/lib/ventas/auth";
import { getLead, getMarcaPorId, setNotasFicha, SQL_FICHAS_AUTO, unirMarcaALead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import { asegurarFichaDeLead } from "@/lib/ventas/fichas";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

const NO_ENCONTRADO = { ok: false, error: "Lead no encontrado." } as const;
const NO_CLIENTE = { ok: false, error: "Este lead aún no es cliente." } as const;

/**
 * Lead → «Crear ficha»: la misma creación que hace el paso a Cliente, para
 * reintentarla (falló) o para un cliente de antes. Va a la ficha al terminar.
 */
export async function crearFichaDeLeadAction(leadId: string): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  const lead = await getLead(leadId);
  if (!lead) return NO_ENCONTRADO;
  if (lead.fase !== "cliente") return NO_CLIENTE;
  const ficha = await asegurarFichaDeLead(leadId, usuaria);
  if (ficha.estado === "no_aplica") return { ok: false, error: "Solo los leads de Dinkbit crean ficha de cliente." };
  if (ficha.estado === "falta_migracion") return { ok: false, error: `Falta ejecutar en Supabase ${SQL_FICHAS_AUTO}.` };
  if (ficha.estado === "error") return { ok: false, error: `No se pudo crear la ficha: ${ficha.error}` };
  revalidatePath("/panel", "layout");
  redirect(`/panel/${ficha.marca.slug}/ficha`);
}

/**
 * Ficha → «Unir al lead»: para un cliente que ya tenía ficha antes de que
 * se crearan solas. Solo con un lead de Dinkbit que esté en Cliente.
 */
export async function unirFichaALeadAction(marcaId: string, leadId: string): Promise<ResultadoAccion> {
  await requireUsuaria("equipo");
  const lead = await getLead(leadId);
  if (!lead) return NO_ENCONTRADO;
  const marcaLead = await getMarcaPorId(lead.marca_id);
  if (!marcaLead || marcaLead.slug !== MARCA_DINKBIT_SLUG) return { ok: false, error: "Solo se puede unir a un lead de Dinkbit." };
  if (lead.fase !== "cliente") return NO_CLIENTE;
  const marca = await getMarcaPorId(marcaId);
  if (!marca) return { ok: false, error: "Ficha no encontrada." };
  const res = await unirMarcaALead(marca.id, lead.id);
  if (!res.ok) return res;
  revalidatePath("/panel", "layout");
  return { ok: true, mensaje: `Ficha unida al lead «${lead.negocio}».`, enlace: { href: `/panel/${marcaLead.slug}/leads/${lead.id}`, texto: "Ver lead" } };
}

const MAX_NOTAS_FICHA = 20_000;

/** Ficha → notas libres del equipo. Guarda quién y cuándo las tocó por última vez. */
export async function guardarNotasFichaAction(marcaId: string, _prev: ResultadoAccion | null, fd: FormData): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  // Defensa extra: las notas son solo de admin y comercial.
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return { ok: false, error: "No tienes permiso para esto." };
  const notas = String(fd.get("notas") ?? "");
  if (notas.length > MAX_NOTAS_FICHA) return { ok: false, error: `Las notas son demasiado largas (máximo ${MAX_NOTAS_FICHA.toLocaleString("es-ES")} caracteres).` };
  const marca = await getMarcaPorId(marcaId);
  if (!marca) return { ok: false, error: "Ficha no encontrada." };
  const res = await setNotasFicha(marca.id, notas, usuaria.id);
  if (!res.ok) return res;
  revalidatePath("/panel", "layout");
  return { ok: true, mensaje: "Notas guardadas." };
}
