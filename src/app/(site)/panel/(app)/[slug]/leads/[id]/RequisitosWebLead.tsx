import { firmarDescargas } from "@/lib/altas/db";
import { CAMPOS_REQUISITOS, historialRequisitos, type RequisitosWeb } from "@/lib/requisitos-web";
import type { Lead } from "@/lib/ventas/db";
import { formatoFechaHora } from "@/lib/ventas/metricas";
import { tarjeta, titulo } from "../../../../_componentes/estilos";

/**
 * Lo que el lead mandó desde /tu-web-gratis o /web-gratis (extra.requisitos_web y, si lo
 * envió más de una vez, extra.requisitos_web_anteriores), con enlaces firmados
 * a sus archivos del bucket privado (caducan en 1 h). Arriba el último envío;
 * debajo, plegados, los anteriores: el formulario se une por teléfono y no
 * lleva cuenta, así que un envío nuevo no debe esconder el bueno. Solo lo ve
 * el equipo: la página no lo pinta para el rol cliente.
 */
export async function RequisitosWebLead({ lead }: { lead: Lead }) {
  const envios = historialRequisitos(lead.extra);
  if (envios.length === 0) return null;
  let enlaces = new Map<string, string>();
  try {
    enlaces = await firmarDescargas(envios.flatMap((e) => e.archivos));
  } catch (error) {
    console.error("[panel] no se pudieron firmar los archivos de «Tu web gratis»", error);
  }
  const [ultimo, ...anteriores] = envios;
  return (
    <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Tu web gratis</h2>
      <Envio envio={ultimo} enlaces={enlaces} />
      {anteriores.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontWeight: 600, color: "#334155" }}>
            {anteriores.length === 1 ? "1 envío anterior" : `${anteriores.length} envíos anteriores`}
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 8 }}>
            {anteriores.map((e, i) => (
              <div key={`${e.enviado_en}-${i}`} style={{ borderLeft: "3px solid #e2e8f0", paddingLeft: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                <Envio envio={e} enlaces={enlaces} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function Envio({ envio: r, enlaces }: { envio: RequisitosWeb; enlaces: Map<string, string> }) {
  return (
    <>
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
      {(r.detalles ?? []).map((d, i) => (
        <div key={i} style={{ overflowWrap: "anywhere" }}>
          <strong>{d.pregunta}:</strong> <span style={{ whiteSpace: "pre-wrap" }}>{d.respuesta}</span>
        </div>
      ))}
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
    </>
  );
}
