import "server-only";
import { codigoEnlace, codigoVer, DIAS_ENLACE, estadoEnlace, idDeCodigo, leadDeCodigoVer } from "./propuesta-enlace";
import { LIMITES, type EnvioComentarios } from "./propuesta-comentarios";
import type { EnvioExterno } from "./revision-externa";
import { getSupabaseAdmin } from "./supabase-admin";
import { BUCKET_FICHAS } from "./ventas/archivos-ficha";
import { FALTA_EN_LA_BASE } from "./ventas/db";
import { leerEstadoPropuesta, type EstadoPropuesta } from "./web-gratis-agente";
import { leerLeadAgente } from "./web-gratis-agente-servidor";

/**
 * Enlaces privados de las propuestas y comentarios con pines del cliente.
 * Las tablas `propuesta_enlaces` y `propuesta_comentarios` las crea a mano Yael
 * (docs/sql/2026-12-09-revision-cliente-y-comentarios.sql): sin ellas, todo
 * responde «falta_migracion» y el panel lo dice, sin romper la ficha.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function db() {
  const sb = getSupabaseAdmin();
  if (!sb) throw new Error("Supabase no está configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  return sb;
}

const secreto = () => process.env.PROPUESTA_ENLACE_SECRETO ?? "";
const faltaTabla = (e: { code?: string } | null) => !!e?.code && FALTA_EN_LA_BASE.has(e.code);

/* Decisiones puras -------------------------------------------------------- */

/** Dónde está la propuesta guardada del lead, o null si no tiene (o el dato apunta a otra carpeta). */
export function rutaPropuesta(leadId: string, estado: EstadoPropuesta | null): string | null {
  if (!UUID.test(leadId) || estado?.estado !== "entregada") return null;
  const carpeta = `propuestas-web-gratis/${leadId}/`;
  if (estado.archivo) return estado.archivo.startsWith(carpeta) && !estado.archivo.includes("..") ? estado.archivo : null;
  return `${carpeta}${estado.envio.replace(/[^0-9A-Za-z.-]/g, "")}.html`;
}

type FilaEnlace = { id: string; caduca_at: string; desactivado_at: string | null; creado_at: string };

/** El enlace activo más reciente, o null. */
export function enlaceVigente<T extends FilaEnlace>(filas: T[], ahora: Date): T | null {
  return [...filas].filter((f) => estadoEnlace(f, ahora) === "activo").sort((a, b) => b.creado_at.localeCompare(a.creado_at))[0] ?? null;
}

/** El cliente solo puede comentar mientras el lead está en «Revisión del cliente», sin archivar ni excluir. */
export function leadAdmiteComentarios(lead: { fase: string; archivado: boolean | null; excluido: boolean | null } | null): boolean {
  return !!lead && lead.fase === "revision_cliente" && !lead.archivado && !lead.excluido;
}

/** El enlace para ver la web (sin comentarios) vale en «Presupuesto enviado» y en «Cliente», sin archivar ni excluir. */
export function leadAdmiteVer(lead: { fase: string; archivado: boolean | null; excluido: boolean | null } | null): boolean {
  return !!lead && (lead.fase === "propuesta" || lead.fase === "cliente") && !lead.archivado && !lead.excluido;
}

/** Si una tanda nueva supera las permitidas en 24 h (repetir una ya enviada no cuenta). */
export function superaLimiteTandas(ultimas: { tanda: string }[], tanda: string): boolean {
  const distintas = new Set(ultimas.map((f) => f.tanda));
  return !distintas.has(tanda) && distintas.size >= LIMITES.tandasDia;
}

export function numerosSiguientes(ultimo: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => ultimo + i + 1);
}

/* Enlaces ------------------------------------------------------------------ */

export type EnlaceAsegurado = { codigo: string; caduca_at: string } | "sin_secreto" | "falta_migracion" | "sin_propuesta" | "error";

/** El enlace activo del lead (lo crea si no hay). Solo leads de dinkbit con propuesta guardada. */
export async function asegurarEnlace(leadId: string, ahora: Date): Promise<EnlaceAsegurado> {
  if (secreto().length < 32) return "sin_secreto";
  const leido = await leerLeadAgente(leadId);
  if (!leido || !rutaPropuesta(leadId, leido.estado)) return "sin_propuesta";
  const r = await db().from("propuesta_enlaces").select("id, caduca_at, desactivado_at, creado_at").eq("lead_id", leadId);
  if (r.error) return faltaTabla(r.error) ? "falta_migracion" : "error";
  const vigente = enlaceVigente((r.data ?? []) as FilaEnlace[], ahora);
  if (vigente) return { codigo: codigoEnlace(vigente.id, secreto()), caduca_at: vigente.caduca_at };
  const caduca_at = new Date(ahora.getTime() + DIAS_ENLACE * 86_400_000).toISOString();
  const nuevo = await db().from("propuesta_enlaces").insert({ lead_id: leadId, caduca_at }).select("id").single();
  if (nuevo.error || !nuevo.data) return faltaTabla(nuevo.error) ? "falta_migracion" : "error";
  return { codigo: codigoEnlace(nuevo.data.id as string, secreto()), caduca_at };
}

export async function desactivarEnlaces(leadId: string): Promise<boolean> {
  const r = await db().from("propuesta_enlaces").update({ desactivado_at: new Date().toISOString() }).eq("lead_id", leadId).is("desactivado_at", null);
  if (r.error) console.error("[propuesta-db] desactivarEnlaces:", r.error.message);
  return !r.error;
}

/** El enlace si el código es auténtico y está activo; si no, null (nunca dice por qué). */
export async function enlaceDesdeCodigo(codigo: string, ahora: Date): Promise<{ id: string; lead_id: string } | null> {
  const id = idDeCodigo(codigo, secreto());
  if (!id) return null;
  const r = await db().from("propuesta_enlaces").select("id, lead_id, caduca_at, desactivado_at").eq("id", id).maybeSingle();
  if (r.error || !r.data) return null;
  const e = r.data as { id: string; lead_id: string; caduca_at: string; desactivado_at: string | null };
  if (estadoEnlace(e, ahora) !== "activo") return null;
  // Si el lead ya no está en «Revisión del cliente» (rechazado, cliente, archivado…), el enlace deja de valer.
  const l = await db().from("ventas_leads").select("fase, archivado, excluido").eq("id", e.lead_id).maybeSingle();
  if (l.error || !leadAdmiteComentarios(l.data as { fase: string; archivado: boolean | null; excluido: boolean | null } | null)) return null;
  return { id: e.id, lead_id: e.lead_id };
}

/* Enlace para ver la web, sin comentarios -------------------------------- */

/** El código del enlace para ver la web, o "sin_secreto" si falta configurarlo. */
export function codigoVerDeLead(leadId: string): string | "sin_secreto" {
  const s = secreto();
  return s.length >= 32 ? codigoVer(leadId, s) : "sin_secreto";
}

/** El lead del código si es auténtico y el lead está en una fase en la que vale; si no, null. */
export async function leadDesdeCodigoVer(codigo: string): Promise<string | null> {
  const id = leadDeCodigoVer(codigo, secreto());
  if (!id) return null;
  const l = await db().from("ventas_leads").select("fase, archivado, excluido").eq("id", id).maybeSingle();
  if (l.error || !leadAdmiteVer(l.data as { fase: string; archivado: boolean | null; excluido: boolean | null } | null)) return null;
  return id;
}

/** Nombre del negocio del lead (solo dinkbit) si tiene propuesta guardada; si no, null. */
export async function negocioDeLead(leadId: string): Promise<string | null> {
  const leido = await leerLeadAgente(leadId);
  return leido && rutaPropuesta(leadId, leido.estado) ? leido.lead.negocio : null;
}

/** El HTML guardado de la propuesta del lead (solo dinkbit), o null. */
export async function leerPropuestaHtml(leadId: string): Promise<{ html: string; negocio: string } | null> {
  const leido = await leerLeadAgente(leadId);
  const ruta = leido ? rutaPropuesta(leadId, leerEstadoPropuesta(leido.lead.extra)) : null;
  if (!leido || !ruta) return null;
  const r = await db().storage.from(BUCKET_FICHAS).download(ruta);
  if (r.error || !r.data) {
    console.error("[propuesta-db] leerPropuestaHtml:", r.error?.message);
    return null;
  }
  return { html: await r.data.text(), negocio: leido.lead.negocio };
}

/* Comentarios -------------------------------------------------------------- */

export type Comentario = {
  id: string;
  /** null: el cliente; si no, quien lo escribió en el panel. */
  autor: string | null;
  tanda: string;
  numero: number;
  x_pct: number;
  y_px: number;
  ancho_vista: number;
  texto: string;
  creado_at: string;
  resuelto_at: string | null;
};

const COLUMNAS = "id, autor, tanda, numero, x_pct, y_px, ancho_vista, texto, creado_at, resuelto_at";

/**
 * Guarda una tanda. `origen`: el enlace del cliente (con límite de tandas al día)
 * o alguien del equipo desde el panel (`autor`, sin límite).
 */
export async function guardarTanda(
  origen: { lead_id: string } & ({ enlace_id: string; autor?: undefined } | { enlace_id?: undefined; autor: string }),
  envio: EnvioComentarios,
  ahora: Date,
): Promise<{ ok: true; comentarios: Comentario[]; repetida: boolean } | { ok: false; error: "limite" | "db" }> {
  const repetida = await db().from("propuesta_comentarios").select(COLUMNAS).eq("lead_id", origen.lead_id).eq("tanda", envio.tanda).order("numero");
  if (repetida.error) return { ok: false, error: "db" };
  if (repetida.data?.length) return { ok: true, comentarios: repetida.data as Comentario[], repetida: true };

  if (origen.enlace_id) {
    const desde = new Date(ahora.getTime() - 86_400_000).toISOString();
    const recientes = await db().from("propuesta_comentarios").select("tanda").eq("enlace_id", origen.enlace_id).gte("creado_at", desde);
    if (recientes.error) return { ok: false, error: "db" };
    if (superaLimiteTandas((recientes.data ?? []) as { tanda: string }[], envio.tanda)) return { ok: false, error: "limite" };
  }

  const ultimo = await db().from("propuesta_comentarios").select("numero").eq("lead_id", origen.lead_id).order("numero", { ascending: false }).limit(1);
  if (ultimo.error) return { ok: false, error: "db" };
  const numeros = numerosSiguientes((ultimo.data?.[0]?.numero as number | undefined) ?? 0, envio.comentarios.length);
  const filas = envio.comentarios.map((c, i) => ({
    lead_id: origen.lead_id,
    enlace_id: origen.enlace_id ?? null,
    autor: origen.autor ?? null,
    tanda: envio.tanda,
    numero: numeros[i],
    x_pct: c.x_pct,
    y_px: c.y_px,
    ancho_vista: c.ancho_vista,
    texto: c.texto,
  }));
  const r = await db().from("propuesta_comentarios").insert(filas).select(COLUMNAS);
  if (r.error) {
    console.error("[propuesta-db] guardarTanda:", r.error.message);
    return { ok: false, error: "db" };
  }
  return { ok: true, comentarios: (r.data ?? []) as Comentario[], repetida: false };
}

export async function listarComentarios(leadId: string): Promise<Comentario[] | "falta_migracion"> {
  const r = await db().from("propuesta_comentarios").select(COLUMNAS).eq("lead_id", leadId).order("numero");
  if (r.error) {
    if (faltaTabla(r.error)) return "falta_migracion";
    console.error("[propuesta-db] listarComentarios:", r.error.message);
    return [];
  }
  return (r.data ?? []) as Comentario[];
}

export async function marcarComentario(id: string, leadId: string, hecho: boolean): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const r = await db().from("propuesta_comentarios").update({ resuelto_at: hecho ? new Date().toISOString() : null }).eq("id", id).eq("lead_id", leadId);
  return !r.error;
}

/* Webs externas (ver src/lib/revision-externa.ts) --------------------------- */

export type ComentarioExterno = Comentario & { pagina: string | null };

/**
 * Guarda una tanda que manda la web de un cliente. Sin enlace ni autor: es el
 * cliente. Con la misma tanda dos veces, no la duplica. Las funciones de arriba
 * no leen `pagina`, así que las propuestas de «Web gratis» siguen igual aunque
 * falte la columna.
 */
export async function guardarTandaExterna(
  leadId: string,
  envio: EnvioExterno,
): Promise<{ ok: true; comentarios: ComentarioExterno[]; repetida: boolean } | { ok: false; error: "db" | "falta_migracion" }> {
  const repetida = await db().from("propuesta_comentarios").select(`${COLUMNAS}, pagina`).eq("lead_id", leadId).eq("tanda", envio.tanda).order("numero");
  if (repetida.error) return { ok: false, error: faltaTabla(repetida.error) ? "falta_migracion" : "db" };
  if (repetida.data?.length) return { ok: true, comentarios: repetida.data as ComentarioExterno[], repetida: true };

  const ultimo = await db().from("propuesta_comentarios").select("numero").eq("lead_id", leadId).order("numero", { ascending: false }).limit(1);
  if (ultimo.error) return { ok: false, error: "db" };
  const numeros = numerosSiguientes((ultimo.data?.[0]?.numero as number | undefined) ?? 0, envio.comentarios.length);
  const filas = envio.comentarios.map((c, i) => ({
    lead_id: leadId,
    enlace_id: null,
    autor: null,
    tanda: envio.tanda,
    numero: numeros[i],
    pagina: c.pagina,
    x_pct: c.x_pct,
    y_px: c.y_px,
    ancho_vista: c.ancho_vista,
    texto: c.texto,
  }));
  const r = await db().from("propuesta_comentarios").insert(filas).select(`${COLUMNAS}, pagina`);
  if (r.error) {
    console.error("[propuesta-db] guardarTandaExterna:", r.error.message);
    return { ok: false, error: faltaTabla(r.error) ? "falta_migracion" : "db" };
  }
  return { ok: true, comentarios: (r.data ?? []) as ComentarioExterno[], repetida: false };
}

export async function listarComentariosExternos(leadId: string): Promise<ComentarioExterno[] | "falta_migracion"> {
  const r = await db().from("propuesta_comentarios").select(`${COLUMNAS}, pagina`).eq("lead_id", leadId).order("numero");
  if (r.error) {
    if (faltaTabla(r.error)) return "falta_migracion";
    console.error("[propuesta-db] listarComentariosExternos:", r.error.message);
    return [];
  }
  return (r.data ?? []) as ComentarioExterno[];
}
