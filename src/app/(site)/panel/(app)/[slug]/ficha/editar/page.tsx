import Link from "next/link";
import { getAltaPorMarca, type AltaCliente } from "@/lib/altas/db";
import { ALTA_SIN_ENVIAR_EQUIPO } from "@/lib/altas/edicion";
import { serviciosEfectivos } from "@/lib/altas/servicios";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { SQL_FICHAS_AUTO } from "@/lib/ventas/db";
import { MarcaCabecera } from "../../../../_componentes/MarcaCabecera";
import { tarjeta, titulo } from "../../../../_componentes/estilos";
import { EditarAlta } from "./EditarAlta";

const aviso = { margin: 0, fontSize: 14, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "10px 12px" } as const;
const nota = { margin: 0, fontSize: 14, color: "#475569" } as const;

/**
 * El equipo corrige o completa el alta del cliente (p. ej. con lo que mandó
 * luego por correo), o la rellena entera si no tiene («Rellenar nosotros»).
 * Solo para el equipo: la clienta no tiene la sección Ficha. Sin la migración
 * de fichas automáticas no hay editor, solo el aviso.
 */
export default async function EditarAltaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { usuaria, marca } = await requireAccesoMarca(slug, "ficha");
  const ficha = `/panel/${marca.slug}/ficha`;
  let alta: AltaCliente | null = null;
  let fallo = false;
  try {
    alta = await getAltaPorMarca(marca.id);
  } catch (e) {
    console.error("[ficha/editar] no se pudo leer el alta:", e);
    fallo = true;
  }
  const rellenar = !alta || !alta.enviada_en;

  // Sin las columnas nuevas no se podría guardar: mejor avisar antes de que rellenen nada.
  const conMigracion = alta ? "editada_por" in alta : "notas_ficha" in marca;
  const contenido = (() => {
    if (fallo) return <p style={aviso}>No se pudo leer el alta. Vuelve a intentarlo en un momento.</p>;
    if (!conMigracion) return <p style={aviso}>Para editar el alta falta ejecutar en Supabase {SQL_FICHAS_AUTO}.</p>;
    if (alta && !alta.enviada_en && alta.activa) return <p style={aviso}>{ALTA_SIN_ENVIAR_EQUIPO}</p>;
    return (
      <>
        <p style={nota}>
          {rellenar
            ? "Rellenad los datos del cliente con los mismos campos que su formulario. El alta quedará como rellenada por el equipo, sin enlace para el cliente."
            : "Al guardar, el enlace del cliente queda desactivado para que no sustituya estos cambios. Si lo reactiváis desde Altas, un reenvío suyo los sustituirá."}
        </p>
        <EditarAlta marcaId={marca.id} slug={marca.slug} respuestas={alta?.respuestas ?? {}} servicios={serviciosEfectivos(alta ?? { servicios: null }, marca)} rellenar={rellenar} />
      </>
    );
  })();

  return (
    <div>
      <MarcaCabecera marca={marca} activa="ficha" rol={usuaria.rol} />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 8 }}>
          <h1 style={{ ...titulo, margin: 0 }}>{rellenar ? "Rellenar el alta" : "Editar el alta"}</h1>
          <Link href={ficha} style={{ fontSize: 14, color: "#187bef" }}>← Volver a la ficha</Link>
        </section>
        {contenido}
      </div>
    </div>
  );
}
