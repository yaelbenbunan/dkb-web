import { CABECERAS_CONTENIDO, PAGINA_INACTIVA } from "@/lib/propuesta-capa";
import { leadDesdeCodigoVer, leerPropuestaHtml } from "@/lib/propuesta-db";

/**
 * La web del cliente tal cual, a pantalla completa y sin comentarios: el enlace
 * que va con el presupuesto. Se sirve con la misma política que la propuesta
 * comentable (sandbox, sin salir a internet). Un código malo, o un lead que ya
 * no está en «Presupuesto enviado» ni en «Cliente», da siempre la misma página.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const leadId = await leadDesdeCodigoVer(codigo);
  const propuesta = leadId ? await leerPropuestaHtml(leadId) : null;
  if (!propuesta) return new Response(PAGINA_INACTIVA, { status: 404, headers: CABECERAS_CONTENIDO });
  return new Response(propuesta.html, { status: 200, headers: CABECERAS_CONTENIDO });
}
