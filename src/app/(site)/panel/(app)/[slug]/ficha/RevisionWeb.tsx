import { dispositivo } from "@/lib/propuesta-comentarios";
import { listarComentariosExternos, type ComentarioExterno } from "@/lib/propuesta-db";
import { enlaceAPagina, nombrePagina, type WebExterna } from "@/lib/revision-externa";
import { formatoFechaHora } from "@/lib/ventas/metricas";
import { tarjeta, titulo } from "../../../_componentes/estilos";
import { MarcarHechoWeb } from "./MarcarHechoWeb";

const enlaceBoton = { display: "inline-block", background: "#0f172a", color: "#fff", borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 700, textDecoration: "none" } as const;
const pequeno = { color: "#057cf6", fontSize: 12, fontWeight: 600, textDecoration: "none", whiteSpace: "nowrap" } as const;

/**
 * En la ficha del cliente: los comentarios con pines que deja en su web
 * (src/lib/revision-externa.ts), el enlace de revisión y lo que ha enviado.
 */
export async function RevisionWeb({ marcaSlug, leadId, web }: { marcaSlug: string; leadId: string | null; web: WebExterna }) {
  const comentarios = leadId ? await listarComentariosExternos(leadId) : [];

  const tandas = new Map<string, ComentarioExterno[]>();
  if (Array.isArray(comentarios)) for (const c of [...comentarios].sort((a, b) => b.creado_at.localeCompare(a.creado_at) || a.numero - b.numero)) tandas.set(c.tanda, [...(tandas.get(c.tanda) ?? []), c]);
  const pendientes = Array.isArray(comentarios) ? comentarios.filter((c) => !c.resuelto_at).length : 0;

  return (
    <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Revisión de su web{pendientes ? ` · ${pendientes} por hacer` : ""}</h2>
      <a href={web.enlace} target="_blank" rel="noopener noreferrer" style={{ ...enlaceBoton, alignSelf: "flex-start" }}>
        Abrir la web con los pines
      </a>
      <p style={{ margin: 0, fontSize: 13, color: "#64748b", wordBreak: "break-all" }}>Enlace del cliente: {web.enlace}</p>

      {!leadId ? (
        <p style={{ margin: 0, fontSize: 13, color: "#92400e" }}>Une esta ficha a su lead de dinkbit para que se guarden los comentarios del cliente.</p>
      ) : comentarios === "falta_migracion" ? (
        <p style={{ margin: 0, fontSize: 13, color: "#92400e" }}>Falta ejecutar el SQL de las webs externas (docs/sql/2026-12-11-comentarios-webs-externas.sql).</p>
      ) : tandas.size > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[...tandas.values()].map((t) => (
            <div key={t[0].tanda} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, color: "#64748b" }}>Cliente · {formatoFechaHora(t[0].creado_at)}</span>
              <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {t.map((c) => (
                  <li key={c.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, opacity: c.resuelto_at ? 0.55 : 1 }}>
                    <span style={{ flex: "none", display: "grid", placeItems: "center", minWidth: 24, height: 24, borderRadius: 12, background: "#057cf6", color: "#fff", fontSize: 12, fontWeight: 700 }}>{c.numero}</span>
                    <span style={{ flex: 1 }}>
                      <span style={{ display: "block", whiteSpace: "pre-wrap", textDecoration: c.resuelto_at ? "line-through" : "none" }}>{c.texto}</span>
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        {nombrePagina(c.pagina)} · {dispositivo(c.ancho_vista)} ·{" "}
                        <a href={enlaceAPagina(web, c.pagina)} target="_blank" rel="noopener noreferrer" style={pequeno}>
                          Ver en la web
                        </a>
                      </span>
                    </span>
                    <MarcarHechoWeb marcaSlug={marcaSlug} id={c.id} hecho={!!c.resuelto_at} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>Aún no hay comentarios.</p>
      )}
    </section>
  );
}
