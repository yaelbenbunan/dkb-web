import "server-only";
import { BUCKET_REQUISITOS, PREFIJO_REQUISITOS } from "./requisitos-web";
import { getSupabaseAdmin } from "./supabase-admin";

/**
 * Lo que ya se ha subido hoy desde /tu-web-gratis: los archivos de la carpeta
 * del día (`requisitos-web/<día>/`, un solo listado: la carpeta es plana) y lo
 * que pesan. `null` si no se ha podido mirar: quien llama deja pasar, porque
 * perder un lead real es peor que colar unos archivos (ya hay freno por IP).
 */
export async function usoDiaRequisitos(dia: string): Promise<{ archivos: number; bytes: number } | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  try {
    const r = await sb.storage.from(BUCKET_REQUISITOS).list(`${PREFIJO_REQUISITOS}/${dia}`, { limit: 1000 });
    if (r.error) throw new Error(r.error.message);
    let archivos = 0;
    let bytes = 0;
    for (const o of r.data ?? []) {
      if (!o.id) continue; // carpetas
      archivos++;
      bytes += Number((o.metadata as { size?: number } | null)?.size ?? 0);
    }
    return { archivos, bytes };
  } catch (error) {
    console.error("[requisitos-web] no se pudo contar lo subido hoy; se deja pasar.", error);
    return null;
  }
}
