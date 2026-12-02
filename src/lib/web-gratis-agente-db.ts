import "server-only";
import { firmarDescargas } from "./altas/db";
import { leerRequisitosGuardados } from "./requisitos-web";
import { getSupabaseAdmin } from "./supabase-admin";
import { BUCKET_FICHAS } from "./ventas/archivos-ficha";
import { getMarcaPorSlug, listUsuarias, type Lead } from "./ventas/db";
import { MARCA_DINKBIT_SLUG } from "./ventas/dominio";
import { FASES_TRABAJABLES, aPendienteDto, clasificar, type PendienteDto } from "./web-gratis-agente";

/** Leads como mucho por revisión: un aluvión de envíos no dispara el gasto. */
export const MAX_PENDIENTES = 5;

/**
 * Lecturas y escrituras de las propuestas automáticas (ver web-gratis-agente.ts).
 * Solo las usan las rutas /api/web-gratis/agente/*.
 */

const UUID_LEAD = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Email de quien revisa las propuestas y recibe la tarea. */
export const EMAIL_REVISORA = "paula.garcia@dinkbit.com";

function db() {
  const sb = getSupabaseAdmin();
  if (!sb) throw new Error("Supabase no está configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  return sb;
}

/** Notas escritas por alguien del equipo (no por el sistema), de la más antigua a la más nueva. */
export async function notasDelEquipo(leadIds: string[]): Promise<Map<string, { nota: string | null; created_at: string }[]>> {
  const porLead = new Map<string, { nota: string | null; created_at: string }[]>();
  if (!leadIds.length) return porLead;
  const r = await db()
    .from("ventas_actividad")
    .select("lead_id,nota,created_at")
    .in("lead_id", leadIds)
    .eq("tipo", "nota")
    .not("usuaria_id", "is", null)
    .order("created_at");
  if (r.error) throw new Error(`[web-gratis-agente] notasDelEquipo: ${r.error.message}`);
  for (const n of (r.data ?? []) as { lead_id: string; nota: string | null; created_at: string }[]) {
    porLead.set(n.lead_id, [...(porLead.get(n.lead_id) ?? []), { nota: n.nota, created_at: n.created_at }]);
  }
  return porLead;
}

/**
 * Leads de dinkbit que la tarea tiene que trabajar o recordar. Con `soloLead`
 * (modo prueba) devuelve ese lead aunque no le toque, para probar de punta a
 * punta sin esperar a un lead nuevo.
 */
export async function listarPendientes(ahora: Date, desde: string, soloLead?: string): Promise<PendienteDto[]> {
  const marca = await getMarcaPorSlug(MARCA_DINKBIT_SLUG);
  if (!marca) throw new Error("[web-gratis-agente] no existe la marca dinkbit");
  let q = db().from("ventas_leads").select("*").eq("marca_id", marca.id).not("extra->requisitos_web", "is", null);
  q = soloLead
    ? q.eq("id", soloLead)
    : q.in("fase", [...FASES_TRABAJABLES]).eq("archivado", false).eq("excluido", false).eq("extra->requisitos_web->>origen", "web-gratis").gte("extra->requisitos_web->>enviado_en", desde);
  const r = await q.order("created_at", { ascending: false }).limit(50);
  if (r.error) throw new Error(`[web-gratis-agente] listarPendientes: ${r.error.message}`);
  const leads = (r.data ?? []) as Lead[];
  const notas = await notasDelEquipo(leads.map((l) => l.id));
  const pendientes: PendienteDto[] = [];
  for (const lead of leads) {
    const suyas = notas.get(lead.id) ?? [];
    const c = soloLead ? "trabajar" : clasificar(lead, suyas, ahora, desde);
    if (c !== "trabajar" && c !== "recordar") continue;
    const archivos = leerRequisitosGuardados(lead.extra?.requisitos_web)?.archivos ?? [];
    const enlaces = archivos.length ? await firmarDescargas(archivos) : new Map<string, string>();
    pendientes.push(aPendienteDto(lead, suyas, enlaces, c));
    if (pendientes.length >= MAX_PENDIENTES) break;
  }
  return pendientes;
}

/** Guarda la propuesta en el bucket privado de las fichas (no queda en ninguna URL pública). */
export async function guardarPropuesta(leadId: string, envio: string, html: string): Promise<{ ok: true; ruta: string } | { ok: false; error: string }> {
  if (!UUID_LEAD.test(leadId)) return { ok: false, error: "lead_no_valido" };
  const ruta = `propuestas-web-gratis/${leadId}/${envio.replace(/[^0-9A-Za-z.-]/g, "")}.html`;
  const r = await db().storage.from(BUCKET_FICHAS).upload(ruta, new Blob([html], { type: "text/html" }), { upsert: true, contentType: "text/html" });
  if (r.error) {
    console.error("[web-gratis-agente] guardarPropuesta:", r.error.message);
    return { ok: false, error: r.error.message };
  }
  return { ok: true, ruta };
}

/** La usuaria activa que revisa las propuestas, o null si no existe. */
export async function idRevisora(): Promise<string | null> {
  const u = (await listUsuarias()).find((x) => x.activa && x.email.trim().toLowerCase() === EMAIL_REVISORA);
  return u?.id ?? null;
}

/**
 * Pasa el lead a «Landing lista» solo si sigue en una fase inicial, en la misma
 * escritura: si alguien lo avanza mientras sale el email, no se le hace
 * retroceder. Devuelve si se ha cambiado.
 */
export async function moverALandingLista(leadId: string, nota: string): Promise<boolean> {
  const r = await db()
    .from("ventas_leads")
    .update({ fase: "landing_lista", updated_at: new Date().toISOString() })
    .eq("id", leadId)
    .in("fase", [...FASES_TRABAJABLES])
    .select("id,marca_id");
  if (r.error) throw new Error(`[web-gratis-agente] moverALandingLista: ${r.error.message}`);
  const fila = (r.data ?? [])[0] as { id: string; marca_id: string } | undefined;
  if (!fila) return false;
  const a = await db().from("ventas_actividad").insert({ lead_id: leadId, marca_id: fila.marca_id, usuaria_id: null, tipo: "cambio_fase", nota, datos: { fase_nueva: "landing_lista" } });
  if (a.error) console.error("[web-gratis-agente] no se apuntó el cambio de fase", leadId, a.error.message);
  return true;
}

/** ¿El lead ya tiene una tarea pendiente con ese título? Evita duplicarla si dos entregas coinciden. */
export async function tareaExiste(leadId: string, titulo: string): Promise<boolean> {
  const r = await db().from("ventas_tareas").select("id").eq("lead_id", leadId).eq("titulo", titulo).is("hecha_at", null).limit(1);
  if (r.error) throw new Error(`[web-gratis-agente] tareaExiste: ${r.error.message}`);
  return (r.data ?? []).length > 0;
}
