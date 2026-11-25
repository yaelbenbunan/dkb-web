import Link from "next/link";
import type { Actividad, Lead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG, ORIGEN_LABELS } from "@/lib/ventas/dominio";
import { describirActividad } from "@/lib/ventas/historial";
import { formatoFechaHora } from "@/lib/ventas/metricas";
import { tarjeta, titulo } from "../../../_componentes/estilos";

/** Lo que sabíamos del lead del que salió el cliente. Se lee en vivo: se edita en el lead. */
export function DelLead({
  lead,
  llevadoPor,
  actividades,
  nombres,
  conversacionId,
}: {
  lead: Lead;
  llevadoPor: string | null;
  actividades: Actividad[];
  nombres: Record<string, string>;
  conversacionId: string | null;
}) {
  const base = `/panel/${MARCA_DINKBIT_SLUG}`;
  const datos: [string, string | null][] = [
    ["Negocio", lead.negocio],
    ["Contacto", lead.contacto],
    ["Teléfono", lead.telefono],
    ["Email", lead.email],
    ["Ciudad", lead.ciudad],
    ["CIF", lead.cif],
    ["Web", lead.web],
    ["Origen", `${ORIGEN_LABELS[lead.origen]}${lead.origen_detalle ? ` · ${lead.origen_detalle}` : ""}`],
    ["Lo llevaba", llevadoPor],
  ];
  return (
    <section aria-label="Del lead" style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Del lead</h2>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 14px", fontSize: 14 }}>
        {datos
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt style={{ color: "#64748b" }}>{k}</dt>
              <dd style={{ margin: 0 }}>{v}</dd>
            </div>
          ))}
      </dl>
      {actividades.length > 0 && (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {actividades.map((a) => {
            const d = describirActividad(a, nombres);
            return (
              <li key={a.id} style={{ borderLeft: "3px solid #e2e8f0", paddingLeft: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{d.titulo}</div>
                {d.detalle && <div style={{ fontSize: 13, color: "#334155", whiteSpace: "pre-wrap" }}>{d.detalle}</div>}
                <div style={{ fontSize: 12, color: "#64748b" }}>{d.autora} · {formatoFechaHora(a.created_at)}</div>
              </li>
            );
          })}
        </ol>
      )}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 14 }}>
        <Link href={`${base}/leads/${lead.id}`} style={{ color: "#187bef", fontWeight: 600 }}>Ver todo en el lead</Link>
        {conversacionId && (
          <Link href={`${base}/conversaciones?c=${conversacionId}`} style={{ color: "#187bef", fontWeight: 600 }}>Conversación de WhatsApp</Link>
        )}
      </div>
    </section>
  );
}
