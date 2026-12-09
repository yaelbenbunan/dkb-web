import { CABECERAS_CONTENIDO, conCapaDePines, PAGINA_INACTIVA } from "@/lib/propuesta-capa";
import { enlaceDesdeCodigo, leerPropuestaHtml } from "@/lib/propuesta-db";

/**
 * La propuesta tal cual, con la capa de pines, para el iframe aislado de
 * /propuesta/<código>. Un código malo, caducado o desactivado da siempre la
 * misma página, sin decir por qué.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const enlace = await enlaceDesdeCodigo(codigo, new Date());
  const propuesta = enlace ? await leerPropuestaHtml(enlace.lead_id) : null;
  if (!propuesta) return new Response(PAGINA_INACTIVA, { status: 404, headers: CABECERAS_CONTENIDO });
  return new Response(conCapaDePines(propuesta.html), { status: 200, headers: CABECERAS_CONTENIDO });
}
