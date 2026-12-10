import { CONTACT_INFO } from "@/lib/contact-info";
import { codigoVerDeLead, rutaPropuesta } from "@/lib/propuesta-db";
import { urlVer } from "@/lib/propuesta-enlace";
import type { Lead } from "@/lib/ventas/db";
import type { Rol } from "@/lib/ventas/dominio";
import { avisoPresupuesto } from "@/lib/ventas/whatsapp-manual";
import { leerEstadoPropuesta } from "@/lib/web-gratis-agente";
import { fechaLarga, fechaPorDefecto, hoyMadrid, importe, leerPresupuestoGuardado, PRESUPUESTO_POR_DEFECTO } from "@/lib/web-gratis-presupuesto";
import { BotonWhatsApp } from "../../../../_componentes/BotonWhatsApp";
import { tarjeta, titulo } from "../../../../_componentes/estilos";
import { CopiarEnlace, FormPresupuesto } from "./FormPresupuesto";

const aviso = { margin: 0, fontSize: 13, color: "#92400e" } as const;
const numero = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2, useGrouping: "always" });

/**
 * Presupuesto del embudo «Web gratis» (solo el equipo): en «Presentación hecha»,
 * el formulario para hacerlo; en «Presupuesto enviado», el PDF, el enlace para
 * ver la web sin comentarios y el WhatsApp con el mensaje escrito.
 */
export function PresupuestoLead({ slug, lead, usuaria }: { slug: string; lead: Lead; usuaria: { nombre: string; rol: Rol } }) {
  if (lead.fase !== "revision_cliente" && lead.fase !== "propuesta") return null;
  const ahora = new Date();
  const guardado = leerPresupuestoGuardado(lead.extra);
  const conWeb = !!rutaPropuesta(lead.id, leerEstadoPropuesta(lead.extra));
  const valores = guardado
    ? {
        concepto: guardado.concepto,
        precio: numero(guardado.precio),
        confirmar_antes: guardado.confirmar_antes < hoyMadrid(ahora) ? fechaPorDefecto(ahora) : guardado.confirmar_antes,
        hosting_anual: numero(guardado.hosting_anual),
        notas: guardado.notas ?? "",
      }
    : { concepto: PRESUPUESTO_POR_DEFECTO.concepto, precio: String(PRESUPUESTO_POR_DEFECTO.precio), confirmar_antes: fechaPorDefecto(ahora), hosting_anual: "", notas: "" };
  const enviado = lead.fase === "propuesta" && guardado;
  const codigo = enviado ? codigoVerDeLead(lead.id) : null;
  const url = codigo && codigo !== "sin_secreto" ? urlVer(codigo) : null;
  const whatsapp = enviado && url ? avisoPresupuesto(slug, lead, usuaria, url, guardado) : null;

  return (
    <section id="presupuesto" style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Presupuesto</h2>

      {!conWeb ? (
        <p style={aviso}>Este lead no tiene la web guardada en el sistema: guárdala primero para poder mandarle el enlace con el presupuesto.</p>
      ) : enviado ? (
        <>
          <p style={{ margin: 0, fontSize: 14, color: "#334155" }}>
            <strong>{guardado.concepto}</strong> · {importe(guardado.precio)} + IVA · hosting incluido si confirma antes del {fechaLarga(guardado.confirmar_antes)} (si no, {importe(guardado.hosting_anual)} + IVA al año)
          </p>
          <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}>
            <li>
              <a href={`/panel/${slug}/leads/${lead.id}/presupuesto-pdf`} style={{ color: "#057cf6", fontWeight: 700 }}>Descarga el PDF</a>
            </li>
            <li style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span>Enlace para ver la web, sin comentarios:</span>
              {url ? <CopiarEnlace url={url} /> : <p style={aviso}>Falta configurar PROPUESTA_ENLACE_SECRETO en Vercel.</p>}
            </li>
            <li style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span>Envía el mensaje (ya lleva el enlace) y adjunta el PDF en el chat:</span>
              {whatsapp ? (
                <BotonWhatsApp aviso={whatsapp} negocio={lead.negocio} etiqueta="Enviar el presupuesto por WhatsApp" />
              ) : url ? (
                <p style={aviso}>Sin un móvil válido: copia el enlace y envíaselo tú con el PDF.</p>
              ) : null}
              <span style={{ fontSize: 12, color: "#64748b" }}>Usa el WhatsApp de Dinkbit ({CONTACT_INFO.phone}).</span>
            </li>
          </ol>
          <details>
            <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#475569" }}>Corregir el presupuesto</summary>
            <div style={{ marginTop: 10 }}>
              <FormPresupuesto slug={slug} leadId={lead.id} valores={valores} hoy={hoyMadrid(ahora)} textoBoton="Guardar los cambios" />
            </div>
          </details>
        </>
      ) : (
        <>
          <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>
            Pon el precio que se habló en la llamada. Al guardar, el lead pasa a «Presupuesto enviado», el enlace de comentarios deja de funcionar y aquí aparecen el PDF, el enlace para ver la web y el WhatsApp.
          </p>
          <FormPresupuesto slug={slug} leadId={lead.id} valores={valores} hoy={hoyMadrid(ahora)} textoBoton="Generar presupuesto" />
        </>
      )}
    </section>
  );
}
