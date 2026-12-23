import Link from "next/link";
import { cookies } from "next/headers";
import { puedeEliminarLeads } from "@/lib/ventas/rutas";
import { requireAccesoMarca } from "@/lib/ventas/auth";
import { listLeads, listUltimasNotas, listUsuarias } from "@/lib/ventas/db";
import { TIPO_NEGOCIO_LABELS } from "@/lib/ventas/dominio";
import { ahoraMadrid, formatoFechaHora } from "@/lib/ventas/metricas";
import { filtrarPorOrigen, leerFiltroOrigen, opcionesOrigen } from "@/lib/ventas/filtros-origen";
import { conNombresMeta } from "@/lib/ventas/nombres-meta";
import { estadoSeguimiento, iniciales } from "@/lib/ventas/tablero";
import { asegurarEnlace } from "@/lib/propuesta-db";
import { urlEnlace } from "@/lib/propuesta-enlace";
import { EMBUDO_WEB_GRATIS, MARCA_DINKBIT_SLUG, esLeadWebGratis } from "@/lib/ventas/dominio";
import { avisoPedirCita, avisoRevisionCliente } from "@/lib/ventas/whatsapp-manual";
import { FiltrosOrigen } from "../../../_componentes/FiltrosOrigen";
import { MarcaCabecera } from "../../../_componentes/MarcaCabecera";
import { RecordarTablero } from "./RecordarTablero";
import { Tablero, type TarjetaLead } from "./Tablero";

export default async function TableroPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mias?: string; atrasados?: string; q?: string; canal?: string; campana?: string; etiqueta?: string; embudo?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { usuaria, marca } = await requireAccesoMarca(slug, "tablero");
  const mias = sp.mias === "1";
  const atrasados = sp.atrasados === "1";
  const q = (sp.q ?? "").trim().toLowerCase();
  const origen = leerFiltroOrigen(sp);
  const ahora = ahoraMadrid();

  const [leidos, usuarias, notas] = await Promise.all([
    listLeads(marca.id, { asignadaA: mias ? usuaria.id : undefined }),
    listUsuarias(),
    listUltimasNotas(marca.id),
  ]);
  const nombres = new Map(usuarias.map((u) => [u.id, u.nombre]));
  const cargados = leidos.map(conNombresMeta);
  const opciones = opcionesOrigen(cargados);
  // dinkbit tiene dos tableros: el general y «Web gratis» (?embudo=web-gratis). Cada lead sale solo en el suyo.
  const conEmbudo = marca.slug === MARCA_DINKBIT_SLUG;
  // Sin ?embudo, la última pestaña que usó (al volver desde una ficha o desde el menú).
  const recordado = (await cookies()).get("panel_tablero")?.value;
  const webGratis = conEmbudo && (sp.embudo ? sp.embudo === "web-gratis" : recordado === "web-gratis");
  const flujo = webGratis ? EMBUDO_WEB_GRATIS : slug;
  const todos = filtrarPorOrigen(cargados, origen).filter((l) => !conEmbudo || esLeadWebGratis(l) === webGratis);

  // Al cliente solo van datos planos del lead: nada de la marca (lleva el secreto del webhook).
  // «Revisión del cliente»: el botón de WhatsApp lleva el enlace para comentar la propuesta.
  const equipo = marca.slug === MARCA_DINKBIT_SLUG && (usuaria.rol === "admin" || usuaria.rol === "comercial");
  const enRevision = equipo ? todos.filter((l) => l.fase === "revision_cliente" && !l.excluido && !l.archivado) : [];
  const enlaces = new Map(
    await Promise.all(enRevision.map(async (l) => [l.id, await asegurarEnlace(l.id, new Date())] as const)),
  );
  const avisoDe = (l: (typeof todos)[number]) => {
    if (l.fase !== "revision_cliente") return webGratis ? avisoPedirCita(marca.slug, l, usuaria, new Date()) : null;
    const e = enlaces.get(l.id);
    return e && typeof e === "object" ? avisoRevisionCliente(marca.slug, l, usuaria, urlEnlace(e.codigo)) : null;
  };
  const leads: TarjetaLead[] = todos
    .filter((l) => !atrasados || estadoSeguimiento(l.proximo_seguimiento, l.proximo_seguimiento_hora ?? null, l.fase, ahora) === "atrasado")
    .filter((l) => !q || [l.negocio, l.ciudad, l.contacto, l.email, l.telefono].some((v) => v?.toLowerCase().includes(q)))
    .map((l) => {
      const nombre = l.asignada_a ? nombres.get(l.asignada_a) : undefined;
      const nota = notas.get(l.id);
      return {
        id: l.id,
        negocio: l.negocio,
        tipo: l.tipo_negocio ? TIPO_NEGOCIO_LABELS[l.tipo_negocio] : null,
        ciudad: l.ciudad,
        campana: l.campana ?? l.origen_detalle ?? null,
        contacto: l.contacto,
        telefono: l.telefono,
        email: l.email,
        fase: l.fase,
        excluido: l.excluido,
        whatsapp: avisoDe(l),
        proximo_seguimiento: l.proximo_seguimiento,
        proximo_seguimiento_hora: l.proximo_seguimiento_hora ?? null,
        created_at: l.created_at,
        // DD/MM en hora de Madrid: los 5 primeros caracteres de «DD/MM/YYYY, HH:MM».
        ultima_nota: nota ? { texto: nota.texto, fecha: formatoFechaHora(nota.fecha).slice(0, 5) } : null,
        asignada: nombre ? { nombre, iniciales: iniciales(nombre) } : null,
      };
    });

  const filtro = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const valores = { embudo: webGratis ? "web-gratis" : undefined, mias: mias ? "1" : undefined, atrasados: atrasados ? "1" : undefined, q: q || undefined, ...origen, ...extra };
    Object.entries(valores).forEach(([k, v]) => v && p.set(k, v));
    const s = p.toString();
    return `/panel/${slug}/tablero${s ? `?${s}` : ""}`;
  };
  const chip = (activo: boolean) =>
    ({
      padding: "4px 10px",
      borderRadius: 999,
      fontSize: 13,
      textDecoration: "none",
      border: `1px solid ${activo ? "#187bef" : "#cbd5e1"}`,
      color: activo ? "#187bef" : "#475569",
      background: activo ? "#eff6ff" : "#fff",
    }) as const;

  return (
    <div>
      <MarcaCabecera marca={marca} activa="tablero" rol={usuaria.rol} />
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {conEmbudo && (
          <div role="tablist" aria-label="Tablero" style={{ display: "flex", gap: 6 }}>
            <RecordarTablero valor={webGratis ? "web-gratis" : "general"} />
            <Link href={`/panel/${slug}/tablero?embudo=general`} role="tab" aria-selected={!webGratis} style={{ ...chip(!webGratis), fontWeight: 700, fontSize: 14 }}>General</Link>
            <Link href={`/panel/${slug}/tablero?embudo=web-gratis`} role="tab" aria-selected={webGratis} style={{ ...chip(webGratis), fontWeight: 700, fontSize: 14 }}>Web gratis</Link>
          </div>
        )}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <Link href={filtro({ mias: undefined, atrasados: undefined, q: undefined })} style={chip(!mias && !atrasados && !q)}>Todos</Link>
          <Link href={filtro({ mias: mias ? undefined : "1" })} style={chip(mias)}>Solo mías</Link>
          <Link href={filtro({ atrasados: atrasados ? undefined : "1" })} style={chip(atrasados)}>Seguimiento atrasado</Link>
          <span style={{ fontSize: 13, color: "#64748b", marginLeft: 6 }}>{leads.length} leads</span>
          <form action={`/panel/${slug}/tablero`} style={{ marginLeft: "auto" }}>
            {webGratis && <input type="hidden" name="embudo" value="web-gratis" />}
            {mias && <input type="hidden" name="mias" value="1" />}
            {atrasados && <input type="hidden" name="atrasados" value="1" />}
            <input
              name="q"
              defaultValue={q}
              placeholder="Buscar negocio, ciudad, contacto…"
              aria-label="Buscar en el tablero"
              style={{ padding: "6px 10px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 13 }}
            />
          </form>
        </div>

        <FiltrosOrigen
          accion={`/panel/${slug}/tablero`}
          valores={origen}
          opciones={opciones}
          ocultos={{ embudo: webGratis ? "web-gratis" : undefined, mias: mias ? "1" : undefined, atrasados: atrasados ? "1" : undefined, q: q || undefined }}
        />

        <Tablero slug={slug} flujo={flujo} leads={leads} ahora={ahora} filtrosLista={{ mias, atrasados, q }} puedeEliminar={puedeEliminarLeads(usuaria)} />
      </div>
    </div>
  );
}
