"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuaria } from "@/lib/ventas/auth";
import { getLead, getMarcaPorId, setNotasFicha, SQL_FICHAS_AUTO, unirMarcaALead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import { asegurarFichaDeLead } from "@/lib/ventas/fichas";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import {
  construirRutaFicha,
  esCarpetaFicha,
  esPdf,
  MAX_BYTES_FICHA,
  rutaEsDeFicha,
  validarArchivoFicha,
} from "@/lib/ventas/archivos-ficha";
import {
  borrarArchivoFicha,
  borrarObjetosFicha,
  firmarSubidaFicha,
  infoArchivoFicha,
  listArchivosFicha,
  marcarPresupuesto,
  registrarArchivoFicha,
  type ArchivoFicha,
} from "@/lib/ventas/archivos-ficha-db";
import type { Marca, Usuaria } from "@/lib/ventas/db";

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
  if (marca.slug === MARCA_DINKBIT_SLUG) return { ok: false, error: "La marca Dinkbit no es una ficha de cliente: no se puede unir a un lead." };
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

/* Archivos de la ficha ------------------------------------------------------ */

const SIN_PERMISO = { ok: false, error: "No tienes permiso para esto." } as const;
const CARPETA_MAL = { ok: false, error: "Esa carpeta no existe." } as const;
const ARCHIVO_NO_ENCONTRADO = { ok: false, error: "Archivo no encontrado." } as const;
const LARGO_MAX_NOMBRE = 200;

/**
 * Lo común a las acciones de Archivos: equipo (admin y comercial) y una ficha
 * que existe. El rol cliente ya lo corta `requireUsuaria("equipo")`; el
 * segundo control es defensa extra, como en las notas.
 */
async function equipoYFicha(marcaId: unknown): Promise<{ ok: true; usuaria: Usuaria; marca: Marca } | { ok: false; error: string }> {
  const usuaria = await requireUsuaria("equipo");
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") return SIN_PERMISO;
  if (typeof marcaId !== "string" || !marcaId) return { ok: false, error: "Ficha no encontrada." };
  const marca = await getMarcaPorId(marcaId);
  if (!marca) return { ok: false, error: "Ficha no encontrada." };
  return { ok: true, usuaria, marca };
}

/** El archivo, solo si es de esta ficha. Así un id de otra marca no se toca. */
async function archivoDeLaFicha(marcaId: string, id: unknown): Promise<ArchivoFicha | { error: string }> {
  if (typeof id !== "string" || !id) return ARCHIVO_NO_ENCONTRADO;
  const lista = await listArchivosFicha(marcaId);
  if (lista.estado === "falta_migracion") return { error: `Falta ejecutar en Supabase ${SQL_FICHAS_AUTO}.` };
  return lista.archivos.find((a) => a.id === id && a.marca_id === marcaId) ?? ARCHIVO_NO_ENCONTRADO;
}

function revalidarArchivos(slug: string) {
  revalidatePath(`/panel/${slug}/archivos`);
  revalidatePath(`/panel/${slug}/ficha`);
}

export type SubidaFichaFirmada = { ok: true; ruta: string; url: string } | { ok: false; error: string };

/**
 * Archivos → subir: el navegador pide permiso por cada archivo y el servidor
 * le da una ruta (hecha aquí, nunca en el navegador) y una URL firmada para
 * subirlo directamente al bucket privado.
 */
export async function pedirSubidaFichaAction(
  marcaId: string,
  a: { carpeta: string; nombre: string; tamano: number; tipo: string; presupuesto: boolean },
): Promise<SubidaFichaFirmada> {
  const acceso = await equipoYFicha(marcaId);
  if (!acceso.ok) return acceso;
  if (!a || typeof a !== "object") return { ok: false, error: "Archivo no válido." };
  if (!esCarpetaFicha(a.carpeta)) return CARPETA_MAL;
  const v = validarArchivoFicha(a.nombre, a.tamano, a.tipo, { presupuesto: a.presupuesto === true });
  if (!v.ok) return v;
  const ruta = construirRutaFicha(acceso.marca.id, a.carpeta, a.nombre, crypto.randomUUID());
  const firmada = await firmarSubidaFicha(ruta);
  return firmada.ok ? { ok: true, ruta, url: firmada.url } : firmada;
}

/**
 * Archivos → tras subir: comprueba que la ruta es de esta ficha y carpeta y
 * que el objeto está de verdad en el bucket (y no pasa de 50 MB), guarda la
 * fila y, si se pidió, lo marca como el presupuesto.
 */
export async function confirmarArchivoFichaAction(
  marcaId: string,
  a: { carpeta: string; ruta: string; nombre: string; presupuesto: boolean },
): Promise<ResultadoAccion> {
  const acceso = await equipoYFicha(marcaId);
  if (!acceso.ok) return acceso;
  const { usuaria, marca } = acceso;
  if (!a || typeof a !== "object") return { ok: false, error: "Archivo no válido." };
  if (!esCarpetaFicha(a.carpeta)) return CARPETA_MAL;
  if (!rutaEsDeFicha(a.ruta, marca.id, a.carpeta)) return { ok: false, error: "Ese archivo no es de esta ficha." };
  const presupuesto = a.presupuesto === true;
  const nombre = (typeof a.nombre === "string" ? a.nombre.trim() : "").slice(0, LARGO_MAX_NOMBRE) || a.ruta.split("/").pop()!;
  // La ruta conserva la extensión saneada: manda ella, no el nombre que diga el navegador.
  if (presupuesto && !esPdf(a.ruta)) return { ok: false, error: "El presupuesto tiene que ser un PDF." };

  const info = await infoArchivoFicha(a.ruta);
  if (info.estado === "no_existe") return { ok: false, error: "El archivo no se llegó a subir. Vuelve a intentarlo." };
  if (info.estado === "error") return { ok: false, error: "No se pudo comprobar el archivo. Vuelve a intentarlo en un momento." };
  if (info.tamano > MAX_BYTES_FICHA) {
    await borrarObjetosFicha([a.ruta]);
    return { ok: false, error: "El archivo pesa más de 50 MB." };
  }

  const fila = await registrarArchivoFicha({
    marca_id: marca.id,
    carpeta: a.carpeta,
    nombre,
    ruta: a.ruta,
    bytes: info.tamano,
    tipo_mime: info.tipo,
    es_presupuesto: false,
    subido_por: usuaria.id,
  });
  if (!fila.ok) return fila;
  revalidarArchivos(marca.slug);
  if (presupuesto) {
    const marcado = await marcarPresupuesto(fila.id, marca.id);
    if (!marcado.ok) return { ok: false, error: `Archivo subido, pero no se pudo marcar como presupuesto: ${marcado.error}` };
    return { ok: true, mensaje: `«${nombre}» subido y marcado como el presupuesto.` };
  }
  return { ok: true, mensaje: `«${nombre}» subido.` };
}

/** Archivos → borrar: primero la fila (solo si es de esta ficha) y después el objeto. */
export async function borrarArchivoFichaAction(marcaId: string, id: string): Promise<ResultadoAccion> {
  const acceso = await equipoYFicha(marcaId);
  if (!acceso.ok) return acceso;
  const archivo = await archivoDeLaFicha(acceso.marca.id, id);
  if ("error" in archivo) return { ok: false, error: archivo.error };
  const res = await borrarArchivoFicha(archivo.id, acceso.marca.id);
  if (!res.ok) return res;
  await borrarObjetosFicha([archivo.ruta]);
  revalidarArchivos(acceso.marca.slug);
  return { ok: true, mensaje: `«${archivo.nombre}» borrado.` };
}

/** Archivos → «Es el presupuesto» (un PDF de esta ficha) o quitar la marca (`null`). */
export async function marcarPresupuestoAction(marcaId: string, id: string | null): Promise<ResultadoAccion> {
  const acceso = await equipoYFicha(marcaId);
  if (!acceso.ok) return acceso;
  if (id !== null) {
    const archivo = await archivoDeLaFicha(acceso.marca.id, id);
    if ("error" in archivo) return { ok: false, error: archivo.error };
    if (!esPdf(archivo.ruta)) return { ok: false, error: "El presupuesto tiene que ser un PDF." };
  }
  const res = await marcarPresupuesto(id, acceso.marca.id);
  if (!res.ok) return res;
  revalidarArchivos(acceso.marca.slug);
  return { ok: true, mensaje: id ? "Marcado como el presupuesto." : "Ya no hay presupuesto marcado." };
}
