import "server-only";
import { getSupabaseAdmin } from "../supabase-admin";
import { ErrorLectura, FALTA_EN_LA_BASE, SQL_FICHAS_AUTO, tolerarMigracionPendiente, type Escritura } from "./db";
import { BUCKET_FICHAS, type CarpetaFicha } from "./archivos-ficha";

/**
 * Archivos de cada cliente: tabla `ficha_archivos` y bucket privado
 * `fichas-clientes`, creados con docs/sql/2026-11-24-fichas-automaticas.sql
 * (lo ejecuta Yael a mano). Sin ello, las lecturas devuelven «falta la
 * migración» y las escrituras lo dicen en vez de tumbar el panel.
 */

const TABLA = "ficha_archivos";

export interface ArchivoFicha {
  id: string;
  marca_id: string;
  carpeta: CarpetaFicha;
  nombre: string;
  ruta: string;
  bytes: number;
  tipo_mime: string;
  es_presupuesto: boolean;
  subido_por: string | null;
  created_at: string;
}

const FALTA = { ok: false, error: `Falta ejecutar en Supabase ${SQL_FICHAS_AUTO}.` } as const;

function sb() {
  const cliente = getSupabaseAdmin();
  if (!cliente) throw new Error("Supabase no está configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  return cliente;
}

function escribir(r: { error: { message: string; code?: string } | null }, contexto: string): Escritura {
  if (!r.error) return { ok: true };
  console.error(`[ventas/archivos-ficha-db] ${contexto}:`, r.error.message);
  if (r.error.code && FALTA_EN_LA_BASE.has(r.error.code)) return FALTA;
  return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
}

export type ListaArchivosFicha = { estado: "ok"; archivos: ArchivoFicha[] } | { estado: "falta_migracion" };

export async function listArchivosFicha(marcaId: string): Promise<ListaArchivosFicha> {
  return tolerarMigracionPendiente<ListaArchivosFicha>(
    async () => {
      const r = await sb().from(TABLA).select("*").eq("marca_id", marcaId).order("created_at", { ascending: false });
      if (r.error) throw new ErrorLectura(`[ventas/archivos-ficha-db] listArchivosFicha: ${r.error.message}`, r.error.code);
      return { estado: "ok", archivos: (r.data as ArchivoFicha[] | null) ?? [] };
    },
    () => ({ estado: "falta_migracion" }),
    "listArchivosFicha",
  );
}

/** Guarda la fila de un archivo ya subido y devuelve su id (para marcarlo como presupuesto). */
export async function registrarArchivoFicha(
  a: Omit<ArchivoFicha, "id" | "created_at">,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const r = await sb().from(TABLA).insert(a).select("id").single();
  const e = escribir(r, "registrarArchivoFicha");
  if (!e.ok) return e;
  const id = (r.data as { id?: string } | null)?.id;
  if (!id) return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
  return { ok: true, id };
}

export async function borrarArchivoFicha(id: string, marcaId: string): Promise<Escritura> {
  return escribir(await sb().from(TABLA).delete().eq("id", id).eq("marca_id", marcaId), "borrarArchivoFicha");
}

/**
 * Marca un archivo como el presupuesto vigente (o ninguno, con `null`). Solo
 * hay uno por cliente: primero se quita el anterior y después se marca el nuevo.
 */
export async function marcarPresupuesto(id: string | null, marcaId: string): Promise<Escritura> {
  const quitar = await sb().from(TABLA).update({ es_presupuesto: false }).eq("marca_id", marcaId).eq("es_presupuesto", true);
  const e = escribir(quitar, "marcarPresupuesto (quitar)");
  if (!e.ok || id === null) return e;
  const marcar = await sb().from(TABLA).update({ es_presupuesto: true }).eq("id", id).eq("marca_id", marcaId).select("id");
  const m = escribir(marcar, "marcarPresupuesto");
  if (!m.ok) return m;
  // Un id de otra marca (o que ya no existe) no marca nada: eso no es «hecho».
  if (!Array.isArray(marcar.data) || marcar.data.length === 0) return { ok: false, error: "Archivo no encontrado." };
  return { ok: true };
}

/* Storage ------------------------------------------------------------------- */

/** URL para que el navegador suba UN archivo a esa ruta (caduca a las 2 h). */
export async function firmarSubidaFicha(ruta: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const r = await sb().storage.from(BUCKET_FICHAS).createSignedUploadUrl(ruta);
  if (r.error || !r.data) {
    console.error("[ventas/archivos-ficha-db] firmarSubidaFicha:", r.error?.message);
    return { ok: false, error: "No se pudo preparar la subida. Vuelve a intentarlo en un momento." };
  }
  return { ok: true, url: r.data.signedUrl };
}

export type InfoArchivoFicha = { estado: "ok"; tamano: number; tipo: string } | { estado: "no_existe" } | { estado: "error" };

/** Tamaño y tipo reales del objeto ya subido; solo un 404 de verdad es «no existe». */
export async function infoArchivoFicha(ruta: string): Promise<InfoArchivoFicha> {
  const r = await sb().storage.from(BUCKET_FICHAS).info(ruta);
  if (r.data) return { estado: "ok", tamano: Number(r.data.size ?? 0), tipo: String(r.data.contentType ?? "") };
  const e = (r.error ?? {}) as { message?: string; status?: number; statusCode?: string | number };
  if (e.status === 404 || String(e.statusCode) === "404" || /not.?found/i.test(e.message ?? "")) return { estado: "no_existe" };
  console.error("[ventas/archivos-ficha-db] infoArchivoFicha:", e.message);
  return { estado: "error" };
}

/** Borra los objetos del bucket (el registro se borra aparte). */
export async function borrarObjetosFicha(rutas: string[]): Promise<void> {
  if (!rutas.length) return;
  const r = await sb().storage.from(BUCKET_FICHAS).remove(rutas);
  if (r.error) console.error("[ventas/archivos-ficha-db] borrarObjetosFicha:", r.error.message);
}

/**
 * Enlaces firmados (caducan en 1 h). Por defecto bajan con el nombre original;
 * con `descargar: false` se firman sin la marca de descarga, para verlos en
 * línea (el PDF del presupuesto en un iframe).
 */
export async function firmarDescargasFicha(
  archivos: Pick<ArchivoFicha, "ruta" | "nombre">[],
  opciones: { descargar?: boolean } = {},
): Promise<Map<string, string>> {
  const descargar = opciones.descargar ?? true;
  const enlaces = new Map<string, string>();
  await Promise.all(
    archivos.map(async (a) => {
      const r = descargar
        ? await sb().storage.from(BUCKET_FICHAS).createSignedUrl(a.ruta, 3600, { download: a.nombre || true })
        : await sb().storage.from(BUCKET_FICHAS).createSignedUrl(a.ruta, 3600);
      if (r.data?.signedUrl) enlaces.set(a.ruta, r.data.signedUrl);
      else console.error("[ventas/archivos-ficha-db] firmarDescargasFicha:", r.error?.message);
    }),
  );
  return enlaces;
}
