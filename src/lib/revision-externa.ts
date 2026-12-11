/**
 * Webs de clientes (no propuestas de «Web gratis») que mandan aquí los
 * comentarios con pines de su enlace de revisión, para verlos en la ficha del
 * cliente (/panel/<marca>/ficha). Cada web se configura en la variable
 * REVISIONES_EXTERNAS (JSON):
 *
 *   [{ "marca": "nubosoft", "negocio": "Nubosoft",
 *      "secreto": "<compartido con esa web>", "enlace": "https://…/revision/<código>" }]
 *
 * Los comentarios se guardan con el lead de dinkbit al que está unida la ficha
 * (`ventas_marcas.lead_origen_id`): sin esa unión no se pueden guardar.
 *
 * La web llama a POST /api/revision-externa con `Authorization: Bearer <secreto>`.
 * Puro.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { LIMITES } from "./propuesta-comentarios";

const Web = z.object({
  marca: z.string().regex(/^[a-z0-9-]{2,60}$/),
  negocio: z.string().min(1).max(80),
  secreto: z.string().min(24),
  enlace: z.url().refine((u) => u.startsWith("https://")),
});
export type WebExterna = z.infer<typeof Web>;

/** Las webs configuradas. Una configuración mal escrita no deja entrar a nadie. */
export function websExternas(json: string | undefined): WebExterna[] {
  if (!json) return [];
  try {
    const r = z.array(Web).safeParse(JSON.parse(json));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

const huella = (s: string) => createHash("sha256").update(s).digest();

/** La web cuyo secreto viene en la cabecera Authorization, comparado en tiempo constante. */
export function webDeAutorizacion(webs: WebExterna[], autorizacion: string | null): WebExterna | null {
  const m = /^Bearer (.+)$/.exec(autorizacion ?? "");
  if (!m) return null;
  const dado = huella(m[1]);
  let encontrada: WebExterna | null = null;
  for (const w of webs) if (timingSafeEqual(dado, huella(w.secreto))) encontrada = w;
  return encontrada;
}

export const webDeMarca = (webs: WebExterna[], marcaSlug: string) => webs.find((w) => w.marca === marcaSlug) ?? null;

/** Solo rutas de la propia web: «/algo», nunca «//otro-sitio». */
export const esRutaInterna = (p: string) => p.length <= 200 && /^\/(?!\/)[\w\-/]*$/.test(p);

export const EnvioExterno = z.object({
  tanda: z.uuid(),
  comentarios: z
    .array(
      z.object({
        pagina: z.string().refine(esRutaInterna),
        x_pct: z.number().finite().min(0).max(100),
        y_px: z.number().int().min(0).max(100_000),
        ancho_vista: z.number().int().min(200).max(4000),
        texto: z.string().trim().min(1).max(LIMITES.texto),
      }),
    )
    .min(1)
    .max(LIMITES.porTanda),
});
export type EnvioExterno = z.infer<typeof EnvioExterno>;

/** Enlace para ver un comentario en su sitio: la revisión, abierta en su página. */
export function enlaceAPagina(web: WebExterna, pagina: string | null): string {
  if (!pagina || pagina === "/" || !esRutaInterna(pagina)) return web.enlace;
  return `${web.enlace}${web.enlace.includes("?") ? "&" : "?"}pagina=${encodeURIComponent(pagina)}`;
}

export const nombrePagina = (p: string | null) =>
  !p || p === "/" ? "Inicio" : p.replace(/^\//, "").replace(/\//g, " › ").replace(/-/g, " ");
