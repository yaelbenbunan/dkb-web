import { codigoVerDeLead } from "@/lib/propuesta-db";
import { urlVer } from "@/lib/propuesta-enlace";
import { accesoMarcaAccion } from "@/lib/ventas/auth";
import { getLead } from "@/lib/ventas/db";
import { claveFlujo, EMBUDO_WEB_GRATIS } from "@/lib/ventas/dominio";
import { leerPresupuestoGuardado } from "@/lib/web-gratis-presupuesto";
import { pdfPresupuesto } from "@/lib/web-gratis-presupuesto-pdf";

/** El PDF del presupuesto guardado de un lead de «Web gratis». Solo el equipo. */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const a = await accesoMarcaAccion(slug, "leads");
  if (!a.ok) return new Response(a.error, { status: 403 });
  if (a.usuaria.rol !== "admin" && a.usuaria.rol !== "comercial") return new Response("No tienes permiso para esto.", { status: 403 });
  const lead = await getLead(id);
  if (!lead || lead.marca_id !== a.marca.id || claveFlujo(a.marca.slug, lead) !== EMBUDO_WEB_GRATIS) return new Response("Lead no encontrado.", { status: 404 });
  const presupuesto = leerPresupuestoGuardado(lead.extra);
  if (!presupuesto) return new Response("Este lead aún no tiene presupuesto.", { status: 404 });

  const codigo = codigoVerDeLead(lead.id);
  const pdf = await pdfPresupuesto({ presupuesto, negocio: lead.negocio, contacto: lead.contacto, enlace: codigo === "sin_secreto" ? null : urlVer(codigo) });
  const nombre = lead.negocio.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 50) || "cliente";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="presupuesto-dinkbit-${nombre}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
