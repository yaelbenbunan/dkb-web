import Link from "next/link";
import { notFound } from "next/navigation";
import { CONTACT_INFO } from "@/lib/contact-info";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { buscarMarcaPorLeadOrigen, getLead, listActividadLead, listUsuarias, SQL_FICHAS_AUTO } from "@/lib/ventas/db";
import { claveFlujo, EMBUDO_WEB_GRATIS, MARCA_DINKBIT_SLUG, ORIGEN_LABELS, esFaseDescarte } from "@/lib/ventas/dominio";
import { describirActividad } from "@/lib/ventas/historial";
import { formatoFechaHora, formatoSeguimiento } from "@/lib/ventas/metricas";
import { esAsignableEnMarca, puedeEliminarLeads } from "@/lib/ventas/rutas";
import { avisoPedirCita } from "@/lib/ventas/whatsapp-manual";
import { leerPresupuestoGuardado } from "@/lib/web-gratis-presupuesto";
import { BotonWhatsApp } from "../../../../_componentes/BotonWhatsApp";
import { FaseEtiqueta } from "../../../../_componentes/FaseEtiqueta";
import { MarcaCabecera } from "../../../../_componentes/MarcaCabecera";
import { tarjeta, titulo } from "../../../../_componentes/estilos";
import { AccionesLead } from "./AccionesLead";
import { Asignacion } from "./Asignacion";
import { DatosLead } from "./DatosLead";
import { OrigenLead } from "./OrigenLead";
import { EliminarLead } from "./EliminarLead";
import { CierreWebGratis } from "./CierreWebGratis";
import { FichaDelLead } from "./FichaDelLead";
import { PresupuestoLead } from "./PresupuestoLead";
import { webDeLead, websExternas } from "@/lib/revision-externa";
import { PropuestaLead } from "./PropuestaLead";
import { RequisitosWebLead } from "./RequisitosWebLead";
import { RevisionExternaLead } from "./RevisionExternaLead";

export default async function FichaLeadPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ accion?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  const { usuaria, marca } = await requireAccesoMarca(slug, "leads");
  const lead = await getLead(id);
  if (!lead || lead.marca_id !== marca.id) notFound();

  const [actividad, usuarias] = await Promise.all([listActividadLead(lead.id), listUsuarias()]);
  const nombres = Object.fromEntries(usuarias.map((u) => [u.id, u.nombre]));
  // Solo a quien se le puede asignar en esta marca: una clienta no ve nombres de otras marcas.
  const activas = usuarias.filter((u) => esAsignableEnMarca(u, lead.marca_id)).map((u) => ({ id: u.id, nombre: u.nombre }));

  // Ficha de cliente: solo los leads de Dinkbit en Cliente, y solo para el equipo.
  const ficha =
    marca.slug === MARCA_DINKBIT_SLUG && lead.fase === "cliente" && !lead.excluido && (usuaria.rol === "admin" || usuaria.rol === "comercial")
      ? await buscarMarcaPorLeadOrigen(lead.id)
      : undefined;

  // dinkbit: los leads de «Web gratis» van por su propio embudo. En «Nuevo», pasadas 24 h, botón para pedir la cita.
  const flujo = claveFlujo(marca.slug, lead);
  const whatsapp = flujo === EMBUDO_WEB_GRATIS ? avisoPedirCita(marca.slug, lead, usuaria, new Date()) : null;
  const equipo = usuaria.rol === "admin" || usuaria.rol === "comercial";
  // Web propia del cliente con enlace de revisión (src/lib/revision-externa.ts).
  const webExterna = marca.slug === MARCA_DINKBIT_SLUG ? webDeLead(websExternas(process.env.REVISIONES_EXTERNAS), lead.id) : null;

  return (
    <div>
      <MarcaCabecera marca={marca} activa="leads" rol={usuaria.rol} />
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        {flujo === EMBUDO_WEB_GRATIS ? (
          <Link href={`/panel/${slug}/tablero?embudo=web-gratis`} style={{ fontSize: 13, color: "#64748b", textDecoration: "none" }}>← Web gratis</Link>
        ) : (
          <Link href={`/panel/${slug}/leads`} style={{ fontSize: 13, color: "#64748b", textDecoration: "none" }}>← Leads</Link>
        )}
        <h2 style={{ margin: 0, fontSize: 22 }}>{lead.negocio}</h2>
        <FaseEtiqueta fase={lead.fase} flujo={flujo} />
        {lead.archivado && <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>ARCHIVADO</span>}
        {lead.excluido && <span style={{ fontSize: 12, fontWeight: 700, color: "#b91c1c" }}>EXCLUIDO · ya era cliente de la marca</span>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 16, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
            <div><strong>Código de cliente:</strong> <code>{lead.codigo_cliente}</code></div>
            <div><strong>Origen:</strong> {ORIGEN_LABELS[lead.origen]}{lead.origen_detalle ? ` · ${lead.origen_detalle}` : ""}</div>
            <div><strong>Alta:</strong> {formatoFechaHora(lead.created_at)}</div>
            <div><strong>Próximo seguimiento:</strong> {lead.proximo_seguimiento ? formatoSeguimiento(lead.proximo_seguimiento, lead.proximo_seguimiento_hora ?? null) : "—"}</div>
            {lead.telefono && <a href={`tel:${lead.telefono}`} style={{ color: "#187bef", fontWeight: 600 }}>Llamar a {lead.telefono}</a>}
            {whatsapp && (
              <>
                <BotonWhatsApp aviso={whatsapp} negocio={lead.negocio} />
                <span style={{ fontSize: 12, color: "#64748b" }}>
                  Usa el WhatsApp de Dinkbit ({CONTACT_INFO.phone}). Revisa el mensaje y envíalo tú. Después, cambia la fase.
                </span>
              </>
            )}
            <Asignacion slug={slug} leadId={lead.id} asignadaA={lead.asignada_a} usuarias={activas} />
          </section>
          <DatosLead slug={slug} lead={lead} />
          <OrigenLead slug={slug} lead={lead} />
          {/* Solo el equipo: datos y archivos del formulario «Tu web gratis». */}
          {(usuaria.rol === "admin" || usuaria.rol === "comercial") && <RequisitosWebLead lead={lead} />}
          {puedeEliminarLeads(usuaria) && <EliminarLead slug={slug} leadId={lead.id} negocio={lead.negocio} />}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {ficha !== undefined && (
            <FichaDelLead leadId={lead.id} fichaSlug={ficha && ficha !== "falta_migracion" ? ficha.slug : null} faltaMigracion={ficha === "falta_migracion"} sql={SQL_FICHAS_AUTO} />
          )}
          {marca.slug === MARCA_DINKBIT_SLUG && (usuaria.rol === "admin" || usuaria.rol === "comercial") && <PropuestaLead slug={slug} lead={lead} usuaria={usuaria} />}
          {equipo && webExterna && <RevisionExternaLead slug={slug} leadId={lead.id} web={webExterna} />}
          {flujo === EMBUDO_WEB_GRATIS && equipo && <PresupuestoLead slug={slug} lead={lead} usuaria={usuaria} />}
          {flujo === EMBUDO_WEB_GRATIS && equipo && lead.fase !== "cliente" && !esFaseDescarte(lead.fase) && (
            <CierreWebGratis slug={slug} leadId={lead.id} negocio={lead.negocio} presupuesto={leerPresupuestoGuardado(lead.extra)} inicial={sp.accion === "cliente" || sp.accion === "rechazado" ? sp.accion : null} />
          )}
          <AccionesLead slug={slug} flujo={flujo} leadId={lead.id} fase={lead.fase} proximoSeguimiento={lead.proximo_seguimiento} proximoSeguimientoHora={lead.proximo_seguimiento_hora ?? null} />
          <section style={tarjeta}>
            <h2 style={titulo}>Historial</h2>
            <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {actividad.map((a) => {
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
          </section>
        </div>
      </div>
    </div>
  );
}
