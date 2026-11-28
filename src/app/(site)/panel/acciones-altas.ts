"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { crearAlta, getAltaPorId, getAltaPorMarca, guardarEdicionEquipo, listAltas, setAltaActiva, vincularAltaMarca, type AltaCliente } from "@/lib/altas/db";
import { ALTA_SIN_ENVIAR_EQUIPO, conservarFueraDelFormulario } from "@/lib/altas/edicion";
import { leerRespuestasAlta } from "@/lib/altas/preguntas";
import { serviciosDeAlta } from "@/lib/altas/servicios";
import { enlaceAlta, generarTokenAlta } from "@/lib/altas/token";
import { requireUsuaria } from "@/lib/ventas/auth";
import { crearMarca, getMarcaPorId, listMarcas, setServiciosMarca, type Marca } from "@/lib/ventas/db";
import { slugify } from "@/lib/ventas/dominio";
import { limpiarServicios } from "@/lib/ventas/proyectos";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import { slugLibre } from "@/lib/ventas/validacion";
import { anclarAlCrear } from "@/lib/ventas/anclaje";

const RUTA = "/panel/altas";
const MAX_CLIENTE = 120;

const serviciosDe = (v: unknown): string[] => limpiarServicios(Array.isArray(v) ? v : []);

/**
 * Si la ficha aún no tiene servicios, le pasa los del alta. Sin la columna en
 * la ficha (migración pendiente) no se toca. Un fallo aquí no deshace la unión.
 */
async function copiarServiciosAFicha(alta: AltaCliente, marca: Pick<Marca, "id" | "servicios">): Promise<void> {
  const delAlta = serviciosDe(alta.servicios);
  if (!delAlta.length || !Array.isArray(marca.servicios) || serviciosDe(marca.servicios).length) return;
  const r = await setServiciosMarca(marca.id, delAlta);
  if (!r.ok) console.error("[altas] no se pudieron copiar los servicios a la ficha:", r.error);
}

export async function crearAltaAction(_prev: ResultadoAccion | null, fd: FormData): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  const cliente = String(fd.get("cliente") ?? "").replace(/\s+/g, " ").trim();
  if (!cliente) return { ok: false, error: "Escribe el nombre del cliente." };
  if (cliente.length > MAX_CLIENTE) return { ok: false, error: `El nombre del cliente es demasiado largo (máximo ${MAX_CLIENTE} caracteres).` };
  const servicios = serviciosDe(fd.getAll("servicios"));
  // Sin servicios marcados no se manda la columna: así funciona aunque falte la migración.
  const res = await crearAlta({ cliente, token: generarTokenAlta(), creadaPor: usuaria.id, ...(servicios.length ? { servicios } : {}) });
  if (!res.ok) return res;
  revalidatePath(RUTA);
  return { ok: true, mensaje: `Alta creada para ${cliente}. Copia su enlace en la lista y envíaselo.` };
}

export async function setAltaActivaAction(id: string, activa: boolean): Promise<ResultadoAccion> {
  await requireUsuaria("equipo");
  // Las server actions se pueden llamar a mano: no te fíes del tipo.
  if (typeof activa !== "boolean") return { ok: false, error: "Valor no válido." };
  if (!(await getAltaPorId(id))) return { ok: false, error: "Alta no encontrada." };
  const res = await setAltaActiva(id, activa);
  if (!res.ok) return res;
  revalidatePath(RUTA);
  revalidatePath(`${RUTA}/${id}`);
  return { ok: true, mensaje: activa ? "Enlace reactivado." : "Enlace desactivado: el cliente ya no puede abrirlo." };
}

/**
 * «Crear alta» desde la ficha de un cliente que no tiene: nace unida a la
 * ficha, con su nombre y sus servicios, y devuelve el enlace para copiarlo.
 */
export async function crearAltaDesdeFichaAction(marcaId: string): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  const marca = typeof marcaId === "string" ? await getMarcaPorId(marcaId) : null;
  if (!marca) return { ok: false, error: "Cliente no encontrado." };
  if (await getAltaPorMarca(marca.id)) return { ok: false, error: "Este cliente ya tiene alta." };
  const servicios = serviciosDe(marca.servicios);
  const token = generarTokenAlta();
  const res = await crearAlta({
    cliente: marca.nombre.slice(0, MAX_CLIENTE),
    token,
    creadaPor: usuaria.id,
    marcaId: marca.id,
    ...(servicios.length ? { servicios } : {}),
  });
  if (!res.ok) return res;
  revalidatePath(`/panel/${marca.slug}/ficha`);
  revalidatePath(RUTA);
  return { ok: true, mensaje: `Alta creada. Copia el enlace y envíaselo a ${marca.nombre}.`, enlace: { href: enlaceAlta(token), texto: "Abrir el alta" } };
}

/** Nombres parecidos: el slug de uno contiene al del otro (y no es un trozo de nada). */
function nombresParecidos(a: string, b: string): boolean {
  const x = slugify(a);
  const y = slugify(b);
  if (x.length < 3 || y.length < 3) return x === y && x !== "";
  return x.includes(y) || y.includes(x);
}

/**
 * «Crear ficha de cliente» desde un alta enviada: crea el cliente con el
 * nombre del alta, le pasa sus servicios, los une y abre su ficha, donde ya
 * sale todo lo que rellenó. Si ya hay fichas sin alta con un nombre parecido,
 * antes las devuelve (`parecidas`) para unir a una de ellas; con `forzar`,
 * crea otra igualmente.
 */
export async function crearFichaDesdeAltaAction(altaId: string, opciones?: { forzar?: boolean }): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  const alta = await getAltaPorId(altaId);
  if (!alta) return { ok: false, error: "Alta no encontrada." };
  if (!alta.enviada_en) return { ok: false, error: "El cliente aún no ha enviado el formulario." };
  // Sin la columna, la fila no trae `marca_id`: mejor avisar antes de crear un cliente que no se podría unir.
  if (!("marca_id" in alta)) return { ok: false, error: "Falta ejecutar en Supabase docs/sql/2026-11-18-panel-fichas-clientes.sql." };
  if (alta.marca_id) return { ok: false, error: "Esta alta ya tiene ficha de cliente." };

  const marcas = await listMarcas();
  if (opciones?.forzar !== true) {
    const lista = await listAltas();
    const conAlta = new Set(lista.estado === "ok" ? lista.altas.map((a) => a.marca_id).filter(Boolean) : []);
    const parecidas = marcas
      .filter((m) => !conAlta.has(m.id) && nombresParecidos(m.nombre ?? m.slug, alta.cliente))
      .map((m) => ({ id: m.id, nombre: m.nombre }));
    if (parecidas.length) {
      return { ok: false, error: "Ya hay fichas sin alta con un nombre parecido. ¿Es alguna de estas?", parecidas };
    }
  }

  const nombre = alta.cliente.slice(0, 80);
  const slug = slugLibre(nombre, marcas.map((m) => m.slug));
  const creada = await crearMarca({ nombre, slug });
  if (!creada.ok) return creada;
  const unida = await vincularAltaMarca(alta.id, creada.marca.id);
  if (!unida.ok) return { ok: false, error: `Se creó el cliente «${nombre}», pero no se pudo unir al alta: ${unida.error}` };
  // La ficha recién creada no tiene servicios: pasan los del alta.
  await copiarServiciosAFicha(alta, { id: creada.marca.id, servicios: [] });
  await anclarAlCrear(usuaria, creada.marca.id);
  revalidatePath("/panel", "layout");
  redirect(`/panel/${creada.marca.slug}/ficha`);
}

/** Une un alta ya enviada a un cliente que existía antes (sin pasar por «Crear ficha»). */
export async function vincularAltaAction(marcaId: string, altaId: string): Promise<ResultadoAccion> {
  await requireUsuaria("equipo");
  const [alta, marca] = await Promise.all([getAltaPorId(altaId), typeof marcaId === "string" ? getMarcaPorId(marcaId) : null]);
  if (!alta || !marca) return { ok: false, error: "Alta o cliente no encontrado." };
  if (!alta.enviada_en) return { ok: false, error: "El cliente aún no ha enviado ese formulario." };
  const res = await vincularAltaMarca(alta.id, marca.id);
  if (!res.ok) return res;
  await copiarServiciosAFicha(alta, marca);
  revalidatePath(`/panel/${marca.slug}/ficha`);
  revalidatePath(RUTA);
  revalidatePath(`${RUTA}/${alta.id}`);
  return { ok: true, mensaje: "Alta unida a la ficha.", enlace: { href: `/panel/${marca.slug}/ficha`, texto: "Ver ficha" } };
}

/**
 * El equipo guarda el alta desde la ficha, con los mismos campos y la misma
 * validación que el formulario del cliente (los archivos van por Archivos).
 * - Sin alta («Rellenar nosotros»): la crea unida a la ficha, ya enviada, sin
 *   enlace activo y marcada como rellenada por el equipo.
 * - Con alta sin enviar y enlace activo: no se toca (el cliente aún puede
 *   estar rellenándola). Con el enlace ya desactivado, el equipo la rellena.
 * - Con alta enviada: guarda la edición, deja quién y cuándo, y apaga el
 *   enlace público para que un reenvío del cliente no la sustituya.
 */
export async function guardarAltaEquipoAction(marcaId: string, respuestas: unknown): Promise<ResultadoAccion> {
  const usuaria = await requireUsuaria("equipo");
  const marca = typeof marcaId === "string" ? await getMarcaPorId(marcaId) : null;
  if (!marca) return { ok: false, error: "Cliente no encontrado." };
  const alta = await getAltaPorMarca(marca.id);
  const ficha = `/panel/${marca.slug}/ficha`;
  const volver = { href: ficha, texto: "Volver a la ficha" };

  if (!alta) {
    const servicios = serviciosDe(marca.servicios);
    const leidas = leerRespuestasAlta(respuestas, servicios);
    if (!leidas.ok) return { ok: false, error: leidas.error };
    const res = await crearAlta({
      cliente: marca.nombre.slice(0, MAX_CLIENTE),
      token: generarTokenAlta(),
      creadaPor: usuaria.id,
      marcaId: marca.id,
      rellenadaPorEquipo: true,
      activa: false,
      enviadaEn: new Date().toISOString(),
      respuestas: leidas.datos,
      ...(servicios.length ? { servicios } : {}),
    });
    if (!res.ok) return res;
    revalidatePath(ficha);
    revalidatePath(RUTA);
    return { ok: true, mensaje: "Guardado. El alta queda rellenada por el equipo.", enlace: volver };
  }

  const rellenada = !alta.enviada_en;
  if (rellenada && alta.activa) return { ok: false, error: ALTA_SIN_ENVIAR_EQUIPO };
  const servicios = await serviciosDeAlta(alta);
  const leidas = leerRespuestasAlta(respuestas, servicios);
  if (!leidas.ok) return { ok: false, error: leidas.error };
  const datos = conservarFueraDelFormulario(alta.respuestas, leidas.datos, servicios);
  const res = rellenada ? await guardarEdicionEquipo(alta.id, datos, usuaria.id, { rellenada: true }) : await guardarEdicionEquipo(alta.id, datos, usuaria.id, { enviadaPrevia: alta.enviada_en });
  if (!res.ok) return res;
  revalidatePath(ficha);
  revalidatePath(RUTA);
  revalidatePath(`${RUTA}/${alta.id}`);
  if (rellenada) return { ok: true, mensaje: "Guardado. El alta queda rellenada por el equipo.", enlace: volver };
  return { ok: true, mensaje: "Guardado. El enlace del cliente queda desactivado para que no sustituya estos cambios.", enlace: volver };
}
