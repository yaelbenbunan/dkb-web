import Link from "next/link";
import { firmarDescargas, getAltaPorMarca, listAltas } from "@/lib/altas/db";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { getLead, getMarcaPorSlug, getUsuaria, listActividadLead, listLeadsClienteSinFicha, SQL_FICHAS, SQL_FICHAS_AUTO } from "@/lib/ventas/db";
import { firmarDescargasFicha, listArchivosFicha } from "@/lib/ventas/archivos-ficha-db";
import { getConversacionPorLead } from "@/lib/whatsapp/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import { nombreServicio, SERVICIOS } from "@/lib/ventas/proyectos";
import { DatosAlta } from "../../../_componentes/DatosAlta";
import { MarcaCabecera } from "../../../_componentes/MarcaCabecera";
import { botonSecundario, tarjeta, titulo } from "../../../_componentes/estilos";
import { DelLead } from "./DelLead";
import { Presupuesto } from "./Presupuesto";
import { NotasFicha } from "./NotasFicha";
import { RevisionWeb } from "./RevisionWeb";
import { webDeMarca, websExternas } from "@/lib/revision-externa";
import { CrearAlta, ServiciosForm, UnirAlLead, VincularAlta } from "./FormularioFicha";
import { CopiarEnlace } from "../../altas/CopiarEnlace";
import { enlaceAlta } from "@/lib/altas/token";

/** «24/11», en hora de Madrid. */
const diaMes = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit" }).format(new Date(iso));

const aviso = { margin: 0, fontSize: 14, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "10px 12px" } as const;

/**
 * La ficha del cliente: sus servicios contratados (de ellos salen las
 * plantillas de Tareas) y todo lo que rellenó en el alta, con sus logos y
 * archivos. Solo para el equipo.
 */
export default async function FichaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { usuaria, marca } = await requireAccesoMarca(slug, "ficha");
  const admin = usuaria.rol === "admin";
  const alta = await getAltaPorMarca(marca.id);
  const descargas = alta ? await firmarDescargas(alta.archivos) : new Map<string, string>();
  // Para unir un alta a un cliente que existía antes: las enviadas que aún no tienen ficha.
  const sinFicha =
    !alta && admin
      ? await listAltas().then((r) => (r.estado === "ok" ? r.altas.filter((a) => a.enviada_en && a.marca_id === null) : []))
      : [];
  // Un cliente de antes de las fichas automáticas: unirlo a su lead de Dinkbit. Sin la columna, nada.
  const sinLead = "lead_origen_id" in marca && !marca.lead_origen_id && marca.slug !== MARCA_DINKBIT_SLUG;
  const dinkbit = sinLead ? await getMarcaPorSlug(MARCA_DINKBIT_SLUG) : null;
  const leadsLibres = dinkbit ? await listLeadsClienteSinFicha(dinkbit.id) : [];
  // Del lead: solo si hay unión. Un fallo al leerlo no tumba la ficha.
  const leadOrigen = marca.lead_origen_id ? await getLead(marca.lead_origen_id).catch(() => null) : null;
  const delLead = leadOrigen
    ? await Promise.all([
        listActividadLead(leadOrigen.id).catch(() => []),
        leadOrigen.asignada_a ? getUsuaria(leadOrigen.asignada_a).catch(() => null) : null,
        getConversacionPorLead(leadOrigen.id).catch(() => null),
      ])
    : null;
  const actividades = (delLead?.[0] ?? []).slice(0, 5);
  const llevadoPor = delLead?.[1]?.nombre ?? null;
  const nombres: Record<string, string> = llevadoPor && leadOrigen?.asignada_a ? { [leadOrigen.asignada_a]: llevadoPor } : {};
  // Notas: sin la columna (migración sin ejecutar) no hay editor, solo el aviso.
  const conNotas = "notas_ficha" in marca;
  const editor = marca.notas_ficha_editadas_por ? await getUsuaria(marca.notas_ficha_editadas_por).catch(() => null) : null;
  // Presupuesto: el PDF marcado en Archivos. Sin migración o ante cualquier fallo, la tarjeta no sale.
  const presupuesto = await (async () => {
    try {
      const l = await listArchivosFicha(marca.id);
      if (l.estado !== "ok") return null;
      const pdf = l.archivos.find((a) => a.es_presupuesto) ?? null;
      if (!pdf) return { nombre: null, ver: null, bajar: null };
      const [ver, bajar] = await Promise.all([firmarDescargasFicha([pdf], { descargar: false }), firmarDescargasFicha([pdf])]);
      return { nombre: pdf.nombre, ver: ver.get(pdf.ruta) ?? null, bajar: bajar.get(pdf.ruta) ?? null };
    } catch (e) {
      console.error("[ficha] presupuesto:", e);
      return null;
    }
  })();
  // Quién editó el alta por última vez desde el panel. Un fallo no tumba la ficha.
  const editoraAlta = alta?.editada_por ? await getUsuaria(alta.editada_por).catch(() => null) : null;
  const editarAlta = `/panel/${marca.slug}/ficha/editar`;
  const conMigracion = Array.isArray(marca.servicios);
  const servicios = conMigracion ? (marca.servicios as string[]) : [];
  // Revisión de su web con pines (solo el equipo). Ver src/lib/revision-externa.ts.
  const web = usuaria.rol === "admin" || usuaria.rol === "comercial" ? webDeMarca(websExternas(process.env.REVISIONES_EXTERNAS), marca.slug) : null;

  return (
    <div>
      <MarcaCabecera marca={marca} activa="ficha" rol={usuaria.rol} />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {presupuesto && <Presupuesto slug={marca.slug} {...presupuesto} />}
        {web && <RevisionWeb marcaSlug={marca.slug} leadId={marca.lead_origen_id ?? null} web={web} />}
        {leadOrigen && <DelLead lead={leadOrigen} llevadoPor={llevadoPor} actividades={actividades} nombres={nombres} conversacionId={delLead?.[2]?.id ?? null} />}

        <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ ...titulo, margin: 0 }}>Servicios contratados</h2>
          {conMigracion ? (
            <>
              <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
                De aquí salen las tareas: en la pestaña{" "}
                <Link href={`/panel/${marca.slug}/tareas`} style={{ color: "#187bef" }}>Tareas</Link>, eliges las de cada servicio cuando toque empezarlo.
              </p>
              <ServiciosForm marcaId={marca.id} opciones={SERVICIOS.map((s) => ({ clave: s.clave, nombre: s.nombre }))} elegidos={servicios} />
            </>
          ) : (
            <p style={aviso}>Para guardar los servicios falta ejecutar en Supabase {SQL_FICHAS}.</p>
          )}
        </section>

        {leadsLibres.length > 0 && (
          <section style={tarjeta}>
            <UnirAlLead marcaId={marca.id} cliente={marca.nombre} leads={leadsLibres.map((l) => ({ id: l.id, negocio: l.negocio }))} />
          </section>
        )}

        {alta?.enviada_en ? (
          <>
            <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
              Lo que rellenó en su alta
              {admin && (
                <>
                  {" "}
                  (<Link href={`/panel/altas/${alta.id}`} style={{ color: "#187bef" }}>ver el alta</Link>)
                </>
              )}
              . {servicios.length > 0 && `Servicios: ${servicios.map(nombreServicio).join(", ")}.`}
            </p>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <Link href={editarAlta} style={{ ...botonSecundario, textDecoration: "none" }}>Editar</Link>
              {alta.editada_en ? (
                <span style={{ fontSize: 12, color: "#64748b" }}>
                  Editado por {editoraAlta?.nombre ?? "alguien del equipo"} el {diaMes(alta.editada_en)}
                </span>
              ) : (
                alta.rellenada_por_equipo && <span style={{ fontSize: 12, color: "#64748b" }}>Rellenada por el equipo el {diaMes(alta.enviada_en)}</span>
              )}
            </div>
            <DatosAlta alta={alta} descargas={descargas} />
          </>
        ) : (
          <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ ...titulo, margin: 0 }}>Datos del alta</h2>
            <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
              {alta && !alta.activa
                ? "El cliente no llegó a enviar su alta y su enlace está desactivado: podéis rellenarla vosotros."
                : alta
                ? "El cliente aún no ha enviado su alta: cuando lo haga, aquí saldrán sus datos fiscales, logos y archivos."
                : "Este cliente no tiene alta. Créala y mándale el enlace: sus datos fiscales, logos y archivos saldrán aquí cuando la envíe."}
            </p>
            {alta?.activa && <CopiarEnlace enlace={enlaceAlta(alta.token)} />}
            {(!alta || !alta.activa) && (
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                {!alta && <CrearAlta marcaId={marca.id} />}
                <Link href={editarAlta} style={{ ...botonSecundario, textDecoration: "none" }}>Rellenar nosotros</Link>
              </div>
            )}
            {sinFicha.length > 0 && <VincularAlta marcaId={marca.id} cliente={marca.nombre} altas={sinFicha.map((a) => ({ id: a.id, cliente: a.cliente }))} />}
          </section>
        )}

        <section style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ ...titulo, margin: 0 }}>Notas de la ficha</h2>
          {conNotas ? (
            <>
              <NotasFicha marcaId={marca.id} notas={marca.notas_ficha ?? ""} />
              {marca.notas_ficha_editadas_en && (
                <p style={{ margin: 0, fontSize: 12, color: "#64748b" }}>
                  Editado por {editor?.nombre ?? "alguien del equipo"} el {diaMes(marca.notas_ficha_editadas_en)}
                </p>
              )}
            </>
          ) : (
            <p style={aviso}>Para guardar notas falta ejecutar en Supabase {SQL_FICHAS_AUTO}.</p>
          )}
        </section>
      </div>
    </div>
  );
}
