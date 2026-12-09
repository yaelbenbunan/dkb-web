import { CABECERAS_CONTENIDO, conCapaDePines, PAGINA_INACTIVA } from "@/lib/propuesta-capa";
import { leerPropuestaHtml } from "@/lib/propuesta-db";
import { accesoMarcaAccion } from "@/lib/ventas/auth";
import { getLead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";

/** La propuesta con la capa de pines, aislada, para la vista del equipo. */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const acceso = await accesoMarcaAccion(slug, "leads");
  const equipo = acceso.ok && acceso.marca.slug === MARCA_DINKBIT_SLUG && (acceso.usuaria.rol === "admin" || acceso.usuaria.rol === "comercial");
  const lead = equipo ? await getLead(id) : null;
  const propuesta = acceso.ok && lead && lead.marca_id === acceso.marca.id ? await leerPropuestaHtml(id) : null;
  if (!propuesta) return new Response(PAGINA_INACTIVA, { status: 404, headers: CABECERAS_CONTENIDO });
  return new Response(conCapaDePines(propuesta.html), { status: 200, headers: CABECERAS_CONTENIDO });
}
