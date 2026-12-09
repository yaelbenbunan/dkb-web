import { dispositivo } from "@/lib/propuesta-comentarios";
import { asegurarEnlace, listarComentarios, rutaPropuesta, type Comentario } from "@/lib/propuesta-db";
import { urlEnlace } from "@/lib/propuesta-enlace";
import type { Lead } from "@/lib/ventas/db";
import type { Rol } from "@/lib/ventas/dominio";
import { formatoFechaHora } from "@/lib/ventas/metricas";
import { avisoRevisionCliente } from "@/lib/ventas/whatsapp-manual";
import { leerEstadoPropuesta } from "@/lib/web-gratis-agente";
import { BotonWhatsApp } from "../../../../_componentes/BotonWhatsApp";
import { tarjeta, titulo } from "../../../../_componentes/estilos";
import { EnlaceCliente, MarcarHecho } from "./PropuestaLeadCliente";

const enlaceBoton = { display: "inline-block", background: "#0f172a", color: "#fff", borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 700, textDecoration: "none" } as const;
const aviso = { margin: 0, fontSize: 13, color: "#92400e" } as const;

/**
 * Propuesta de «Web gratis» en la ficha (solo dinkbit y solo el equipo):
 * comentarla con pines, el enlace para el cliente en «Revisión del cliente» y
 * los comentarios de todos.
 */
export async function PropuestaLead({ slug, lead, usuaria }: { slug: string; lead: Lead; usuaria: { nombre: string; rol: Rol } }) {
  if (!rutaPropuesta(lead.id, leerEstadoPropuesta(lead.extra))) return null;
  const [comentarios, enlace] = await Promise.all([
    listarComentarios(lead.id),
    lead.fase === "revision_cliente" && !lead.archivado ? asegurarEnlace(lead.id, new Date()) : Promise.resolve(null),
  ]);
  const url = enlace && typeof enlace === "object" ? urlEnlace(enlace.codigo) : null;
  const whatsapp = url ? avisoRevisionCliente(slug, lead, usuaria, url) : null;

  // Agrupados por tanda, de la más reciente a la más antigua.
  const tandas = new Map<string, Comentario[]>();
  if (Array.isArray(comentarios)) for (const c of [...comentarios].sort((a, b) => b.creado_at.localeCompare(a.creado_at) || a.numero - b.numero)) tandas.set(c.tanda, [...(tandas.get(c.tanda) ?? []), c]);

  return (
    <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Propuesta de web</h2>
      <a href={`/panel/${slug}/leads/${lead.id}/propuesta`} style={{ ...enlaceBoton, alignSelf: "flex-start" }}>
        Ver y comentar la propuesta
      </a>

      {lead.fase === "revision_cliente" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
          <strong style={{ fontSize: 14 }}>Enlace para el cliente</strong>
          {url ? (
            <>
              <EnlaceCliente slug={slug} leadId={lead.id} url={url} caduca={enlace && typeof enlace === "object" ? formatoFechaHora(enlace.caduca_at).slice(0, 10) : ""} />
              {whatsapp ? <BotonWhatsApp aviso={whatsapp} negocio={lead.negocio} etiqueta="Enviar el enlace por WhatsApp" /> : <p style={aviso}>Sin un móvil válido: copia el enlace y envíaselo tú.</p>}
            </>
          ) : (
            <p style={aviso}>
              {enlace === "falta_migracion"
                ? "Falta ejecutar el SQL de los comentarios (docs/sql/2026-12-09-revision-cliente-y-comentarios.sql)."
                : enlace === "sin_secreto"
                  ? "Falta configurar PROPUESTA_ENLACE_SECRETO en Vercel."
                  : "No se ha podido crear el enlace. Recarga la página."}
            </p>
          )}
        </div>
      )}

      {comentarios === "falta_migracion" ? null : tandas.size > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <strong style={{ fontSize: 14 }}>Comentarios</strong>
          {[...tandas.values()].map((t) => (
            <div key={t[0].tanda} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, color: "#64748b" }}>
                {t[0].autor ? `Equipo · ${t[0].autor}` : "Cliente"} · {formatoFechaHora(t[0].creado_at)}
              </span>
              <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                {t.map((c) => (
                  <li key={c.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, opacity: c.resuelto_at ? 0.55 : 1 }}>
                    <span style={{ flex: "none", display: "grid", placeItems: "center", minWidth: 24, height: 24, borderRadius: 12, background: "#057cf6", color: "#fff", fontSize: 12, fontWeight: 700 }}>{c.numero}</span>
                    <span style={{ flex: 1, whiteSpace: "pre-wrap", textDecoration: c.resuelto_at ? "line-through" : "none" }}>
                      {c.texto} <span style={{ fontSize: 12, color: "#64748b" }}>({dispositivo(c.ancho_vista)})</span>
                    </span>
                    <MarcarHecho slug={slug} leadId={lead.id} id={c.id} hecho={!!c.resuelto_at} />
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
