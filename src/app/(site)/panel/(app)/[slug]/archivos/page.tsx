import { CAMPOS_ARCHIVO, extensionDe } from "@/lib/altas/archivos";
import { firmarDescargas, getAltaPorMarca } from "@/lib/altas/db";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { CARPETAS_FICHA, esPdf, tamanoLegible, TEXTO_CARPETA, type CarpetaFicha } from "@/lib/ventas/archivos-ficha";
import { firmarDescargasFicha, listArchivosFicha } from "@/lib/ventas/archivos-ficha-db";
import { listUsuarias, SQL_FICHAS_AUTO } from "@/lib/ventas/db";
import { MarcaCabecera } from "../../../_componentes/MarcaCabecera";
import { tarjeta, titulo } from "../../../_componentes/estilos";
import { ListaArchivos, type FilaArchivo } from "./ListaArchivos";
import { SubirArchivos } from "./SubirArchivos";

const aviso = { margin: 0, fontSize: 14, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "10px 12px" } as const;
const nota = { margin: 0, fontSize: 14, color: "#475569" } as const;

/** «24/11/2026», en hora de Madrid. */
const fecha = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

/**
 * Los archivos del cliente: Admin (contratos, presupuesto…), Assets (logo,
 * colores, fotos) y Entregables. En Assets, además, lo que subió en su alta,
 * de solo lectura. Todo en buckets privados, con enlaces firmados de 1 h.
 * Solo el equipo: la clienta no tiene esta sección (`SECCIONES_CLIENTE`).
 */
export default async function ArchivosPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { usuaria, marca } = await requireAccesoMarca(slug, "archivos");
  const [lista, alta] = await Promise.all([listArchivosFicha(marca.id), getAltaPorMarca(marca.id).catch(() => null)]);
  const archivos = lista.estado === "ok" ? lista.archivos : [];
  const delAlta = alta?.archivos ?? [];
  const [enlaces, enlacesAlta, usuarias] = await Promise.all([
    firmarDescargasFicha(archivos),
    firmarDescargas(delAlta),
    archivos.length ? listUsuarias().catch(() => []) : Promise.resolve([]),
  ]);
  const nombres = new Map(usuarias.map((u) => [u.id, u.nombre]));

  const filas = (carpeta: CarpetaFicha): FilaArchivo[] =>
    archivos
      .filter((a) => a.carpeta === carpeta)
      .map((a) => ({
        id: a.id,
        nombre: a.nombre,
        tamano: tamanoLegible(Number(a.bytes) || 0),
        fecha: fecha(a.created_at),
        quien: (a.subido_por && nombres.get(a.subido_por)) || "—",
        url: enlaces.get(a.ruta) ?? null,
        pdf: esPdf(a.ruta),
        esPresupuesto: a.es_presupuesto,
      }));

  return (
    <div>
      <MarcaCabecera marca={marca} activa="archivos" rol={usuaria.rol} />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ ...titulo, margin: 0 }}>Subir archivos</h2>
          {lista.estado === "ok" ? (
            <SubirArchivos marcaId={marca.id} carpetas={CARPETAS_FICHA.map((c) => ({ clave: c, texto: TEXTO_CARPETA[c] }))} />
          ) : (
            <p style={aviso}>Para guardar archivos del cliente falta ejecutar en Supabase {SQL_FICHAS_AUTO}.</p>
          )}
        </section>

        {lista.estado === "ok" &&
          CARPETAS_FICHA.map((carpeta) => (
            <section key={carpeta} style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 style={{ ...titulo, margin: 0 }}>{TEXTO_CARPETA[carpeta]}</h2>
              <ListaArchivos marcaId={marca.id} archivos={filas(carpeta)} />
              {carpeta === "assets" && delAlta.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                  <h3 style={{ margin: 0, fontSize: 14, color: "#0f172a" }}>Del alta</h3>
                  <p style={{ ...nota, fontSize: 13 }}>Lo que subió el cliente en su alta. Solo se puede descargar.</p>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: "#1e293b", display: "flex", flexDirection: "column", gap: 4 }}>
                    {delAlta.map((a) => {
                      const url = enlacesAlta.get(a.ruta);
                      return (
                        <li key={a.ruta}>
                          {url ? (
                            <a href={url} style={{ color: "#187bef" }}>{a.nombre || `archivo.${extensionDe(a.ruta)}`}</a>
                          ) : (
                            a.nombre
                          )}{" "}
                          <span style={{ color: "#64748b", fontSize: 12 }}>
                            {CAMPOS_ARCHIVO[a.campo]?.etiqueta ?? a.campo} · {tamanoLegible(Number(a.tamano) || 0)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          ))}

        {lista.estado !== "ok" && delAlta.length > 0 && (
          <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 6 }}>
            <h2 style={{ ...titulo, margin: 0 }}>Del alta</h2>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
              {delAlta.map((a) => {
                const url = enlacesAlta.get(a.ruta);
                return <li key={a.ruta}>{url ? <a href={url} style={{ color: "#187bef" }}>{a.nombre}</a> : a.nombre}</li>;
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
