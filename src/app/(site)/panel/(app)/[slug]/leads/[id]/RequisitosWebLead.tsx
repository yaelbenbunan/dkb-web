import { firmarDescargas } from "@/lib/altas/db";
import { CAMPOS_REQUISITOS, leerRequisitosGuardados } from "@/lib/requisitos-web";
import type { Lead } from "@/lib/ventas/db";
import { formatoFechaHora } from "@/lib/ventas/metricas";
import { tarjeta, titulo } from "../../../../_componentes/estilos";

/**
 * Lo que el lead mandó desde /tu-web-gratis (extra.requisitos_web), con
 * enlaces firmados a sus archivos del bucket privado (caducan en 1 h). Solo lo
 * ve el equipo: la página no lo pinta para el rol cliente.
 */
export async function RequisitosWebLead({ lead }: { lead: Lead }) {
  const r = leerRequisitosGuardados(lead.extra?.requisitos_web);
  if (!r) return null;
  let enlaces = new Map<string, string>();
  try {
    enlaces = await firmarDescargas(r.archivos);
  } catch (error) {
    console.error("[panel] no se pudieron firmar los archivos de «Tu web gratis»", error);
  }
  return (
    <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Tu web gratis</h2>
      {r.enviado_en && <div style={{ fontSize: 12, color: "#64748b" }}>Enviado el {formatoFechaHora(r.enviado_en)}</div>}
      <div>
        <strong>Negocio:</strong> <span style={{ whiteSpace: "pre-wrap" }}>{r.negocio || "—"}</span>
      </div>
      <div>
        <strong>Servicios o productos:</strong> <span style={{ whiteSpace: "pre-wrap" }}>{r.servicios || "—"}</span>
      </div>
      <div>
        <strong>WhatsApp:</strong> {r.telefono || "—"}
      </div>
      {(Object.keys(CAMPOS_REQUISITOS) as (keyof typeof CAMPOS_REQUISITOS)[]).map((campo) => {
        const propios = r.archivos.filter((a) => a.campo === campo);
        return (
          <div key={campo}>
            <strong>{CAMPOS_REQUISITOS[campo].etiqueta}:</strong>{" "}
            {propios.length === 0 ? (
              "—"
            ) : (
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {propios.map((a) => {
                  const url = enlaces.get(a.ruta);
                  return (
                    <li key={a.ruta}>
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: "#187bef", fontWeight: 600 }}>
                          {a.nombre}
                        </a>
                      ) : (
                        <span>{a.nombre} (no se ha podido enlazar)</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
