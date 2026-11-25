import Link from "next/link";
import { tarjeta, titulo } from "../../../_componentes/estilos";

/**
 * Tarjeta «Presupuesto» de la ficha: el PDF marcado como presupuesto en
 * Archivos, a la vista. `ver` es la URL firmada sin descarga (para el visor)
 * y `bajar` la que descarga con el nombre original.
 */
export function Presupuesto({ slug, nombre, ver, bajar }: { slug: string; nombre: string | null; ver: string | null; bajar: string | null }) {
  return (
    <section aria-label="Presupuesto" style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Presupuesto</h2>
      {ver ? (
        <>
          <iframe src={ver} title="Presupuesto" height={720} style={{ width: "100%", height: 720, border: "1px solid #e2e8f0", borderRadius: 8 }} />
          {bajar && (
            <a href={bajar} style={{ color: "#187bef", fontSize: 14 }}>
              Descargar{nombre ? ` ${nombre}` : ""}
            </a>
          )}
        </>
      ) : (
        <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
          {nombre ? "No se pudo abrir el presupuesto ahora mismo. Vuelve a intentarlo, o míralo en " : "Sube el presupuesto en "}
          <Link href={`/panel/${slug}/archivos`} style={{ color: "#187bef" }}>Archivos</Link>.
        </p>
      )}
    </section>
  );
}
