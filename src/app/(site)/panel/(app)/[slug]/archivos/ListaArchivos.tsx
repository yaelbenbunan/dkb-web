"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import { borrarArchivoFichaAction, marcarPresupuestoAction } from "../../../acciones-fichas";
import { Mensaje } from "../../../_componentes/Mensaje";
import { td, th } from "../../../_componentes/estilos";

export interface FilaArchivo {
  id: string;
  nombre: string;
  tamano: string;
  fecha: string;
  quien: string;
  /** Enlace firmado de descarga (1 h); null si no se pudo firmar. */
  url: string | null;
  pdf: boolean;
  esPresupuesto: boolean;
}

const enlaceBoton = { background: "none", border: "none", padding: 0, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" } as const;

/** Los archivos de una carpeta: descargar, borrar y marcar el presupuesto. */
export function ListaArchivos({ marcaId, archivos }: { marcaId: string; archivos: FilaArchivo[] }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);

  if (archivos.length === 0) return <p style={{ margin: 0, fontSize: 14, color: "#94a3b8" }}>Aún no hay archivos.</p>;

  const hacer = (accion: () => Promise<ResultadoAccion>) =>
    empezar(async () => {
      const r = await accion();
      setResultado(r);
      if (r.ok) router.refresh();
    });

  function borrar(a: FilaArchivo) {
    if (!window.confirm(`¿Borrar «${a.nombre}»? No se puede deshacer.`)) return;
    hacer(() => borrarArchivoFichaAction(marcaId, a.id));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>Nombre</th>
              <th style={th}>Tamaño</th>
              <th style={th}>Fecha</th>
              <th style={th}>Subido por</th>
              <th style={th} aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {archivos.map((a) => (
              <tr key={a.id}>
                <td style={{ ...td, wordBreak: "break-word" }}>
                  {a.nombre}
                  {a.esPresupuesto && (
                    <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: "#1557b8", background: "#e0ecfd", borderRadius: 999, padding: "2px 8px" }}>
                      Presupuesto
                    </span>
                  )}
                </td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{a.tamano}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{a.fecha}</td>
                <td style={td}>{a.quien}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>
                  <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                    {a.url && (
                      <a href={a.url} style={{ color: "#187bef", fontSize: 13, fontWeight: 600 }}>
                        Descargar
                      </a>
                    )}
                    {a.pdf &&
                      (a.esPresupuesto ? (
                        <button type="button" disabled={pendiente} onClick={() => hacer(() => marcarPresupuestoAction(marcaId, null))} style={{ ...enlaceBoton, color: "#475569" }}>
                          Ya no es el presupuesto
                        </button>
                      ) : (
                        <button type="button" disabled={pendiente} onClick={() => hacer(() => marcarPresupuestoAction(marcaId, a.id))} style={{ ...enlaceBoton, color: "#187bef" }}>
                          Es el presupuesto
                        </button>
                      ))}
                    <button type="button" disabled={pendiente} onClick={() => borrar(a)} style={{ ...enlaceBoton, color: "#b91c1c" }}>
                      Borrar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Mensaje resultado={resultado} />
    </div>
  );
}
