import { notFound } from "next/navigation";
import { Comentar } from "@/components/propuesta/Comentar";
import { listarComentarios, rutaPropuesta } from "@/lib/propuesta-db";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { getLead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import { leerEstadoPropuesta } from "@/lib/web-gratis-agente";
import { enviarComentariosEquipoAction } from "../acciones-propuesta";

export const dynamic = "force-dynamic";

/** La propuesta del lead a pantalla completa, con todos los pines, para que el equipo la comente. */
export default async function PropuestaEquipoPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { usuaria, marca } = await requireAccesoMarca(slug, "leads");
  const lead = await getLead(id);
  if (!lead || lead.marca_id !== marca.id || marca.slug !== MARCA_DINKBIT_SLUG) notFound();
  if (usuaria.rol !== "admin" && usuaria.rol !== "comercial") notFound();
  if (!rutaPropuesta(id, leerEstadoPropuesta(lead.extra))) notFound();

  const comentarios = await listarComentarios(id);
  const guardados = comentarios === "falta_migracion" ? [] : comentarios.map((c) => ({ numero: c.numero, x_pct: c.x_pct, y_px: c.y_px }));
  const enviar = async (envio: Parameters<typeof enviarComentariosEquipoAction>[2]) => {
    "use server";
    const r = await enviarComentariosEquipoAction(slug, id, envio);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error };
  };

  return (
    // Por encima del panel: la propuesta necesita toda la pantalla.
    <div className="fixed inset-0 z-[100] bg-[#0f172a]">
      <Comentar
        titulo={`Propuesta de ${lead.negocio}`}
        src={`/panel/${slug}/leads/${id}/propuesta/contenido`}
        claveBorradores={`propuesta-equipo:${id}`}
        enviar={enviar}
        guardados={guardados}
        textoEnviar="Guardar comentarios"
        textoGracias={undefined}
        volver={{ href: `/panel/${slug}/leads/${id}`, texto: "← Ficha" }}
      />
    </div>
  );
}
