"use client";

import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { conFormulario, EMBUDO_WEB_GRATIS, etiquetaFase, FASE_COLORES, FASE_LABELS, type Fase } from "@/lib/ventas/dominio";
import { formatoSeguimiento, type Ahora } from "@/lib/ventas/metricas";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import {
  COLUMNA_OTROS,
  columnasTablero,
  MAX_TARJETAS_COLUMNA,
  agruparEnColumnas,
  calcularPosicionMenu,
  columnaDeFase,
  estadoSeguimiento,
  fasesDestino,
  ordenarPorUrgencia,
  siguienteFase,
  type ColumnaId,
  type ColumnaTablero,
} from "@/lib/ventas/tablero";
import type { AvisoWhatsApp } from "@/lib/ventas/whatsapp-manual";
import { eliminarLeadTableroAction, moverLeadAction } from "../../../acciones-leads";
import { BotonWhatsApp } from "../../../_componentes/BotonWhatsApp";
import { FaseEtiqueta } from "../../../_componentes/FaseEtiqueta";
import { Mensaje } from "../../../_componentes/Mensaje";
import { botonSecundario } from "../../../_componentes/estilos";

/**
 * z-index del menú «⋯»: por encima de la cabecera fija del panel (10 en
 * VentasShell) y por debajo del selector de descarte (50). El menú se porta
 * a `portalRef` (un nodo dentro del propio tablero, no `document.body`):
 * VentasShell envuelve el panel en un `position: fixed` con z-index altísimo
 * para tapar el sitio público, así que un portal fuera de ese árbol quedaría
 * él mismo detrás de la cabecera (o encima de todo, incluido el diálogo).
 * Portar dentro del tablero evita el recorte de las columnas con scroll y
 * mantiene el orden cabecera < menú < diálogo.
 */
const Z_MENU = 30;
/** Por debajo de este ancho, el menú se enseña como hoja inferior. */
const ANCHO_HOJA = 640;

/** Lo único que el tablero sabe de un lead: datos planos, sin nada de la marca. */
export interface TarjetaLead {
  id: string;
  negocio: string;
  tipo: string | null;
  ciudad: string | null;
  /** Campaña del anuncio o del formulario por el que llegó. */
  campana: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  fase: Fase;
  excluido: boolean;
  /** Enlaces del botón de WhatsApp; null si no le toca. */
  whatsapp: AvisoWhatsApp | null;
  proximo_seguimiento: string | null;
  proximo_seguimiento_hora: string | null;
  created_at: string;
  ultima_nota: { texto: string; fecha: string } | null;
  asignada: { nombre: string; iniciales: string } | null;
}

const FASES_DESCARTE: readonly Fase[] = ["perdido", "no_interesa", "ilocalizable"];

const COLOR_SEGUIMIENTO = {
  atrasado: { bg: "#fee2e2", text: "#b91c1c" },
  hoy: { bg: "#fef3c7", text: "#92400e" },
  futuro: { bg: "#f1f5f9", text: "#64748b" },
} as const;

export function Tablero({
  slug,
  flujo = slug,
  leads,
  ahora,
  filtrosLista,
  puedeEliminar = false,
}: {
  slug: string;
  /** Clave del embudo (el slug, o EMBUDO_WEB_GRATIS para el tablero «Web gratis»). */
  flujo?: string;
  leads: TarjetaLead[];
  ahora: Ahora;
  filtrosLista: { mias: boolean; atrasados: boolean; q: string };
  /** Solo el equipo (admin y comercial): añade «Eliminar lead…» al menú «⋯». */
  puedeEliminar?: boolean;
}) {
  // Mientras la acción está en marcha se enseña la fase nueva; al terminar manda
  // lo que devuelva el servidor: si falló, la tarjeta vuelve sola a su columna.
  const [movidos, moverEnPantalla] = useOptimistic(leads, (estado: TarjetaLead[], mov: { id: string; fase: Fase }) =>
    estado.map((l) => (l.id === mov.id ? { ...l, fase: mov.fase } : l)),
  );
  // Borrados en esta visita: la tarjeta se va al confirmar, sin esperar a que
  // el servidor mande la lista nueva. Si el borrado falla, vuelve.
  const [eliminados, setEliminados] = useState<ReadonlySet<string>>(new Set());
  const [eliminando, setEliminando] = useState<TarjetaLead | null>(null);
  const visibles = eliminados.size > 0 ? movidos.filter((l) => !eliminados.has(l.id)) : movidos;
  const [aviso, setAviso] = useState<ResultadoAccion | null>(null);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<ColumnaId | null>(null);
  const [descartando, setDescartando] = useState<TarjetaLead | null>(null);
  // Ids con un movimiento en marcha: evita que un doble clic o un segundo
  // arrastre disparen dos veces la misma acción (y cuenten dos muestras).
  const [enMarcha, setEnMarcha] = useState<ReadonlySet<string>>(new Set());
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const focoTrasDescarte = useRef<HTMLElement | null>(null);
  // Destino del portal del menú «⋯»: un nodo del propio tablero (sin scroll
  // ni recorte), no document.body — ver el porqué junto a Z_MENU más arriba.
  const portalRef = useRef<HTMLDivElement>(null);

  const router = useRouter();
  const grupos = agruparEnColumnas(visibles, flujo);
  // «Otros» (fases que no son de la marca) solo aparece si tiene algo.
  const columnas = [...columnasTablero(flujo), ...(grupos[COLUMNA_OTROS.id].length > 0 ? [COLUMNA_OTROS] : [])];
  const origenArrastre = arrastrando ? visibles.find((l) => l.id === arrastrando) : undefined;

  function registrarRef(id: string, el: HTMLElement | null) {
    if (el) cardRefs.current.set(id, el);
    else cardRefs.current.delete(id);
  }

  function mover(lead: TarjetaLead, fase: Fase) {
    if (lead.fase === fase || enMarcha.has(lead.id)) return;
    // «Web gratis»: el presupuesto, los datos de facturación y el motivo del rechazo se rellenan en la ficha.
    if (conFormulario(fase, flujo)) {
      router.push(fase === "propuesta" ? `/panel/${slug}/leads/${lead.id}#presupuesto` : `/panel/${slug}/leads/${lead.id}?accion=${fase}#cambiar-fase`);
      return;
    }
    setAviso(null);
    setEnMarcha((s) => new Set(s).add(lead.id));
    startTransition(async () => {
      moverEnPantalla({ id: lead.id, fase });
      let res: ResultadoAccion;
      try {
        res = await moverLeadAction(slug, lead.id, fase);
      } catch {
        res = { ok: false, error: "No se pudo mover. Revisa la conexión y vuelve a intentarlo." };
      }
      setAviso(res.ok ? { ok: true, mensaje: [`«${lead.negocio}» → ${etiquetaFase(fase, flujo)}`, res.mensaje].filter(Boolean).join(". "), enlace: res.enlace } : { ok: false, error: `«${lead.negocio}» no se ha movido: ${res.error}` });
      setEnMarcha((s) => {
        if (!s.has(lead.id)) return s;
        const n = new Set(s);
        n.delete(lead.id);
        return n;
      });
    });
  }

  function eliminar(lead: TarjetaLead) {
    setEliminando(null);
    setAviso(null);
    setEliminados((s) => new Set(s).add(lead.id));
    startTransition(async () => {
      let res: ResultadoAccion;
      try {
        res = await eliminarLeadTableroAction(slug, lead.id);
      } catch {
        res = { ok: false, error: "No se pudo eliminar. Revisa la conexión y vuelve a intentarlo." };
      }
      if (res.ok) {
        setAviso({ ok: true, mensaje: `«${lead.negocio}» eliminado` });
        return;
      }
      setAviso({ ok: false, error: `«${lead.negocio}» no se ha eliminado: ${res.error}` });
      setEliminados((s) => {
        const n = new Set(s);
        n.delete(lead.id);
        return n;
      });
    });
  }

  function abrirDescarte(lead: TarjetaLead) {
    if (flujo === EMBUDO_WEB_GRATIS) {
      mover(lead, "rechazado");
      return;
    }
    focoTrasDescarte.current = cardRefs.current.get(lead.id) ?? null;
    setDescartando(lead);
  }

  function cerrarDescarte() {
    setDescartando(null);
    focoTrasDescarte.current?.focus();
    focoTrasDescarte.current = null;
  }

  function soltar(e: DragEvent, columna: ColumnaTablero) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || arrastrando;
    setSobre(null);
    setArrastrando(null);
    const lead = visibles.find((l) => l.id === id);
    if (!lead || columna.id === COLUMNA_OTROS.id || columnaDeFase(lead.fase, flujo) === columna.id) return;
    if (columna.destino === null) abrirDescarte(lead);
    else mover(lead, columna.destino);
  }

  return (
    <div ref={portalRef} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ minHeight: 20 }} aria-live="polite">
        <Mensaje resultado={aviso} />
      </div>

      <div style={{ display: "flex", gap: 12, overflowX: "auto", alignItems: "flex-start", paddingBottom: 10 }}>
        {columnas.map((columna) => {
          const todas = ordenarPorUrgencia(grupos[columna.id], ahora);
          const destacada = sobre === columna.id;
          const aceptaSoltar = origenArrastre !== undefined && columna.id !== COLUMNA_OTROS.id && columnaDeFase(origenArrastre.fase, flujo) !== columna.id;
          const color = columna.fases[0] ? FASE_COLORES[columna.fases[0]] : { bg: "#f1f5f9", text: "#64748b" };
          const ancho = columna.id === "descartados" ? 260 : 300;
          return (
            <section
              key={columna.id}
              aria-label={`${columna.titulo}: ${todas.length} leads`}
              onDragOver={(e) => {
                if (!aceptaSoltar) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (sobre !== columna.id) setSobre(columna.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre((s) => (s === columna.id ? null : s));
              }}
              onDrop={(e) => soltar(e, columna)}
              style={{
                flex: `0 0 ${ancho}px`,
                display: "flex",
                flexDirection: "column",
                borderRadius: 12,
                background: destacada ? "#eff6ff" : "#e9eef5",
                outline: destacada ? "2px solid #187bef" : aceptaSoltar ? "2px dashed #94a3b8" : "2px solid transparent",
                outlineOffset: -2,
                transition: "background 120ms, outline-color 120ms",
              }}
            >
              <header
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "9px 12px",
                  borderRadius: "12px 12px 0 0",
                  background: color.bg,
                  color: color.text,
                }}
              >
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{columna.titulo}</h2>
                <span style={{ minWidth: 24, textAlign: "center", fontSize: 12, fontWeight: 700, background: "rgba(255,255,255,0.7)", borderRadius: 999, padding: "1px 8px" }}>
                  {todas.length}
                </span>
              </header>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 8, minHeight: 120, maxHeight: "calc(100vh - 290px)", overflowY: "auto" }}>
                {todas.length === 0 && (
                  <p style={{ margin: "18px 0", textAlign: "center", fontSize: 12, color: "#94a3b8" }}>
                    {columna.destino === null ? "Suelta aquí para descartar" : "Sin leads"}
                  </p>
                )}
                {todas.slice(0, MAX_TARJETAS_COLUMNA).map((lead) => (
                  <Tarjeta
                    key={lead.id}
                    slug={slug}
                    flujo={flujo}
                    lead={lead}
                    ahora={ahora}
                    arrastrandose={arrastrando === lead.id}
                    moviendo={enMarcha.has(lead.id)}
                    enDescartados={columna.destino === null}
                    onEmpezarArrastre={() => setArrastrando(lead.id)}
                    onTerminarArrastre={() => {
                      setArrastrando(null);
                      setSobre(null);
                    }}
                    onMover={(fase) => mover(lead, fase)}
                    onDescartar={() => abrirDescarte(lead)}
                    onEliminar={puedeEliminar ? () => setEliminando(lead) : undefined}
                    onRegistrarRef={(el) => registrarRef(lead.id, el)}
                    portalRef={portalRef}
                  />
                ))}
                {todas.length > MAX_TARJETAS_COLUMNA && (
                  <VerEnLista slug={slug} columna={columna} leads={todas} filtros={filtrosLista} />
                )}
              </div>
            </section>
          );
        })}
      </div>

      {descartando && (
        <SelectorDescarte
          negocio={descartando.negocio}
          onElegir={(fase) => {
            const lead = descartando;
            cerrarDescarte();
            mover(lead, fase);
          }}
          onCancelar={cerrarDescarte}
        />
      )}

      {eliminando && <ConfirmarEliminar negocio={eliminando.negocio} onConfirmar={() => eliminar(eliminando)} onCancelar={() => setEliminando(null)} />}
    </div>
  );
}

function Tarjeta({
  slug,
  flujo,
  lead,
  ahora,
  arrastrandose,
  moviendo,
  enDescartados,
  onEmpezarArrastre,
  onTerminarArrastre,
  onMover,
  onDescartar,
  onEliminar,
  onRegistrarRef,
  portalRef,
}: {
  slug: string;
  flujo: string;
  lead: TarjetaLead;
  ahora: Ahora;
  arrastrandose: boolean;
  moviendo: boolean;
  enDescartados: boolean;
  onEmpezarArrastre: () => void;
  onTerminarArrastre: () => void;
  onMover: (fase: Fase) => void;
  onDescartar: () => void;
  onEliminar?: () => void;
  onRegistrarRef: (el: HTMLElement | null) => void;
  portalRef: RefObject<HTMLDivElement | null>;
}) {
  const router = useRouter();
  const ficha = `/panel/${slug}/leads/${lead.id}`;
  const siguiente = siguienteFase(lead.fase, flujo);
  const seguimiento = estadoSeguimiento(lead.proximo_seguimiento, lead.proximo_seguimiento_hora, lead.fase, ahora);
  const detalle = [lead.tipo, lead.ciudad].filter(Boolean).join(" · ");

  const abrir = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    router.push(ficha);
  };
  const teclado = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter") router.push(ficha);
    if (e.key === "ArrowRight" && siguiente) {
      e.preventDefault();
      onMover(siguiente);
    }
  };

  return (
    <article
      ref={onRegistrarRef}
      tabIndex={0}
      draggable={!moviendo}
      aria-label={`${lead.negocio}, ${etiquetaFase(lead.fase, flujo)}${moviendo ? ", moviendo…" : ""}. Intro abre la ficha${siguiente ? `; flecha derecha pasa a ${etiquetaFase(siguiente, flujo)}` : ""}.`}
      aria-busy={moviendo}
      onDragStart={(e) => {
        if (moviendo) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData("text/plain", lead.id);
        e.dataTransfer.effectAllowed = "move";
        onEmpezarArrastre();
      }}
      onDragEnd={onTerminarArrastre}
      onClick={abrir}
      onMouseEnter={() => router.prefetch(ficha)}
      onKeyDown={teclado}
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderLeft: `4px solid ${seguimiento ? COLOR_SEGUIMIENTO[seguimiento].text : "#e2e8f0"}`,
        borderRadius: 10,
        padding: "9px 10px",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.06)",
        cursor: moviendo ? "wait" : "grab",
        opacity: arrastrandose ? 0.45 : moviendo ? 0.55 : 1,
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: "block", fontSize: 14, color: "#0f172a", lineHeight: 1.25, overflowWrap: "anywhere" }}>{lead.negocio}</strong>
          {detalle && <span style={{ display: "block", fontSize: 12, color: "#64748b", marginTop: 2 }}>{detalle}</span>}
          {lead.campana && (
            <span title="Campaña" style={{ display: "block", fontSize: 11, color: "#3730a3", fontWeight: 600, marginTop: 3, overflowWrap: "anywhere" }}>
              {lead.campana}
            </span>
          )}
        </div>
        {lead.asignada && (
          <span
            title={`Asignada a ${lead.asignada.nombre}`}
            aria-label={`Asignada a ${lead.asignada.nombre}`}
            style={{
              flex: "0 0 26px",
              height: 26,
              borderRadius: "50%",
              background: "#187bef",
              color: "#fff",
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {lead.asignada.iniciales}
          </span>
        )}
      </div>

      {(lead.contacto || lead.telefono || lead.email) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12, color: "#334155", lineHeight: 1.35 }}>
          {lead.contacto && <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{lead.contacto}</span>}
          {lead.telefono && (
            <a href={`tel:${lead.telefono}`} style={{ color: "#187bef", textDecoration: "none", width: "fit-content" }}>
              {lead.telefono}
            </a>
          )}
          {lead.email && (
            <a href={`mailto:${lead.email}`} style={{ color: "#187bef", textDecoration: "none", wordBreak: "break-all" }}>
              {lead.email}
            </a>
          )}
        </div>
      )}

      {(lead.excluido || enDescartados || seguimiento) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
          {enDescartados && <FaseEtiqueta fase={lead.fase} />}
          {lead.excluido && (
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.4, color: "#b91c1c", background: "#fee2e2", borderRadius: 4, padding: "2px 6px" }}>EXCLUIDO</span>
          )}
          {seguimiento && lead.proximo_seguimiento && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 4,
                padding: "2px 6px",
                background: COLOR_SEGUIMIENTO[seguimiento].bg,
                color: COLOR_SEGUIMIENTO[seguimiento].text,
              }}
            >
              {seguimiento === "atrasado"
                ? `Atrasado · ${formatoSeguimiento(lead.proximo_seguimiento, lead.proximo_seguimiento_hora)}`
                : seguimiento === "hoy"
                  ? lead.proximo_seguimiento_hora
                    ? `Hoy · ${lead.proximo_seguimiento_hora.slice(0, 5)}`
                    : "Seguimiento hoy"
                  : formatoSeguimiento(lead.proximo_seguimiento, lead.proximo_seguimiento_hora)}
            </span>
          )}
        </div>
      )}

      {lead.ultima_nota && (
        <p
          title={lead.ultima_nota.texto}
          style={{
            margin: 0,
            fontSize: 12,
            lineHeight: 1.35,
            color: "#334155",
            background: "#f8fafc",
            borderRadius: 6,
            padding: "5px 7px",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            overflowWrap: "anywhere",
          }}
        >
          <span style={{ color: "#64748b", fontWeight: 600 }}>{lead.ultima_nota.fecha} · </span>
          {lead.ultima_nota.texto}
        </p>
      )}

      {/* Mientras se mueve a otra fase en pantalla, el botón ya no toca. */}
      {lead.whatsapp && (lead.fase === "nuevo" || lead.fase === "revision_cliente") && (
        <BotonWhatsApp aviso={lead.whatsapp} negocio={lead.negocio} etiqueta={lead.fase === "revision_cliente" ? "Enviar el enlace por WhatsApp" : undefined} />
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
        {lead.telefono && (
          <a href={`tel:${lead.telefono}`} aria-label={`Llamar a ${lead.negocio} (${lead.telefono})`} title={lead.telefono} style={botonTarjeta}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </a>
        )}
        {siguiente && (
          <button
            type="button"
            onClick={() => onMover(siguiente)}
            disabled={moviendo}
            aria-label={`Pasar ${lead.negocio} a ${etiquetaFase(siguiente, flujo)}`}
            title={`Pasar a ${etiquetaFase(siguiente, flujo)}`}
            style={{
              ...botonTarjeta,
              background: FASE_COLORES[siguiente].bg,
              color: FASE_COLORES[siguiente].text,
              borderColor: "transparent",
              fontWeight: 700,
              fontSize: 15,
              cursor: moviendo ? "not-allowed" : "pointer",
              opacity: moviendo ? 0.5 : 1,
            }}
          >
            →
          </button>
        )}
        <MenuAcciones
          negocio={lead.negocio}
          destinos={fasesDestino(lead.fase, flujo)}
          flujo={flujo}
          deshabilitado={moviendo}
          onMover={onMover}
          onDescartar={onDescartar}
          onEliminar={onEliminar}
          portalRef={portalRef}
        />
      </div>
    </article>
  );
}

function MenuAcciones({
  negocio,
  destinos,
  flujo,
  deshabilitado,
  onMover,
  onDescartar,
  onEliminar,
  portalRef,
}: {
  negocio: string;
  destinos: Fase[];
  flujo: string;
  deshabilitado: boolean;
  onMover: (fase: Fase) => void;
  onDescartar: () => void;
  onEliminar?: () => void;
  portalRef: RefObject<HTMLDivElement | null>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [modoHoja, setModoHoja] = useState(false);
  const [posicion, setPosicion] = useState<{ top: number; left: number } | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Momento de apertura: al abrir, el propio gesto (el tap, o el navegador
  // llevando el botón a la vista) puede disparar un scroll que no debe
  // confundirse con que el usuario se ha ido a otra parte de la página.
  const aperturaTs = useRef(0);

  function abrir() {
    setModoHoja(window.innerWidth < ANCHO_HOJA);
    setPosicion(null);
    aperturaTs.current = Date.now();
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
    setPosicion(null);
  }

  function posicionar() {
    if (!boton.current || !menuRef.current) return null;
    const cabecera = document.querySelector("header");
    const limiteSuperior = cabecera ? cabecera.getBoundingClientRect().bottom : 0;
    const rectBoton = boton.current.getBoundingClientRect();
    return {
      rectBoton,
      limiteSuperior,
      pos: calcularPosicionMenu(
        rectBoton,
        { width: menuRef.current.offsetWidth, height: menuRef.current.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        limiteSuperior,
      ),
    };
  }

  // Sitúa el menú (modo escritorio) con el botón ya medido: primero se monta
  // oculto para poder medirlo con getBoundingClientRect, luego se calcula su
  // sitio con calcularPosicionMenu y se hace visible ya en su lugar.
  useLayoutEffect(() => {
    if (!abierto || modoHoja) return;
    const r = posicionar();
    if (r) setPosicion(r.pos);
  }, [abierto, modoHoja]);

  // Clic fuera y Escape: para las dos variantes.
  useEffect(() => {
    if (!abierto) return;
    const clicFuera = (e: globalThis.MouseEvent) => {
      const dentro = raiz.current?.contains(e.target as Node) || menuRef.current?.contains(e.target as Node);
      if (!dentro) cerrar();
    };
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      cerrar();
      boton.current?.focus();
    };
    document.addEventListener("mousedown", clicFuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", clicFuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  // Solo en modo escritorio: un menú de posición fija se despega de su
  // tarjeta en cuanto algo se desplaza (la columna, la fila o la ventana),
  // así que se recalcula sobre la marcha en vez de cerrarse. La hoja móvil
  // no necesita nada de esto: está anclada al fondo de la pantalla.
  useEffect(() => {
    if (!abierto || modoHoja) return;
    let frame: number | null = null;
    const recalcular = () => {
      frame = null;
      // Ignora el scroll del propio gesto de apertura (el tap, o el navegador
      // llevando el botón a la vista): si no, el menú se cerraría solo nada
      // más abrirse.
      if (Date.now() - aperturaTs.current < 150) return;
      const r = posicionar();
      if (!r) return;
      const fueraDeVista =
        r.rectBoton.bottom < r.limiteSuperior ||
        r.rectBoton.top > window.innerHeight ||
        r.rectBoton.right < 0 ||
        r.rectBoton.left > window.innerWidth;
      if (fueraDeVista) cerrar();
      else setPosicion(r.pos);
    };
    const alDesplazar = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(recalcular);
    };
    window.addEventListener("scroll", alDesplazar, true);
    window.addEventListener("resize", alDesplazar);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", alDesplazar, true);
      window.removeEventListener("resize", alDesplazar);
    };
  }, [abierto, modoHoja]);

  const items = (
    <>
      {destinos.length > 0 && (
        <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", padding: "4px 8px 2px", textTransform: "uppercase" }}>Mover a…</span>
      )}
      {destinos.map((fase) => (
        <button
          key={fase}
          type="button"
          role="menuitem"
          onClick={() => {
            cerrar();
            onMover(fase);
          }}
          style={itemMenu}
        >
          {etiquetaFase(fase, flujo)}
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          cerrar();
          onDescartar();
        }}
        style={{ ...itemMenu, color: "#b91c1c" }}
      >
        Descartar…
      </button>
      {onEliminar && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            cerrar();
            onEliminar();
          }}
          style={{ ...itemMenu, color: "#b91c1c", borderTop: "1px solid #f1f5f9", borderRadius: 0, marginTop: 2, paddingTop: 8 }}
        >
          Eliminar lead…
        </button>
      )}
    </>
  );

  const destino = portalRef.current;

  return (
    <div ref={raiz} style={{ position: "relative" }}>
      <button
        type="button"
        ref={boton}
        onClick={() => (abierto ? cerrar() : abrir())}
        disabled={deshabilitado}
        aria-label={`Más acciones de ${negocio}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        style={{ ...botonTarjeta, fontWeight: 700, letterSpacing: 1 }}
      >
        ⋯
      </button>

      {abierto && !modoHoja && destino &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Acciones de ${negocio}`}
            style={{
              position: "fixed",
              top: posicion?.top ?? 0,
              left: posicion?.left ?? 0,
              visibility: posicion ? "visible" : "hidden",
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: 8,
              boxShadow: "0 8px 20px rgba(15, 23, 42, 0.18)",
              padding: 4,
              display: "flex",
              flexDirection: "column",
              gap: 2,
              width: 190,
              zIndex: Z_MENU,
            }}
          >
            {items}
          </div>,
          destino,
        )}

      {abierto && modoHoja && destino &&
        createPortal(
          <>
            <div onClick={cerrar} style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.35)", zIndex: Z_MENU }} />
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Acciones de ${negocio}`}
              style={{
                position: "fixed",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: Z_MENU + 1,
                background: "#fff",
                borderRadius: "14px 14px 0 0",
                boxShadow: "0 -8px 24px rgba(15, 23, 42, 0.25)",
                padding: "14px 14px calc(env(safe-area-inset-bottom, 0px) + 14px)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                maxHeight: "70vh",
                overflowY: "auto",
              }}
            >
              <strong style={{ fontSize: 15, color: "#0f172a", padding: "2px 4px 10px" }}>{negocio}</strong>
              {items}
              <button type="button" onClick={cerrar} style={{ ...itemMenu, marginTop: 4, textAlign: "center", fontWeight: 700 }}>
                Cancelar
              </button>
            </div>
          </>,
          destino,
        )}
    </div>
  );
}

const itemMenu: CSSProperties = {
  display: "block",
  width: "100%",
  textAlign: "left",
  padding: "6px 8px",
  border: "none",
  background: "transparent",
  borderRadius: 6,
  fontSize: 13,
  color: "#1e293b",
  cursor: "pointer",
};

const botonTarjeta: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 32,
  height: 28,
  padding: "0 8px",
  borderRadius: 7,
  border: "1px solid #cbd5e1",
  background: "#fff",
  color: "#334155",
  cursor: "pointer",
  textDecoration: "none",
  lineHeight: 1,
};

function VerEnLista({
  slug,
  columna,
  leads,
  filtros,
}: {
  slug: string;
  columna: ColumnaTablero;
  leads: TarjetaLead[];
  filtros: { mias: boolean; atrasados: boolean; q: string };
}) {
  // La lista filtra por una sola fase: Descartados enlaza cada una por separado.
  const enlace = (fase: Fase) => {
    const p = new URLSearchParams({ fase });
    if (filtros.mias) p.set("mias", "1");
    if (filtros.atrasados) p.set("atrasados", "1");
    if (filtros.q) p.set("q", filtros.q);
    return `/panel/${slug}/leads?${p.toString()}`;
  };
  const estilo = { fontSize: 12, fontWeight: 600, color: "#187bef", textDecoration: "none" } as const;
  return (
    <p style={{ margin: "4px 2px", fontSize: 12, color: "#64748b", textAlign: "center" }}>
      Se ven {MAX_TARJETAS_COLUMNA} de {leads.length}.{" "}
      {columna.fases.length === 1 ? (
        <a href={enlace(columna.fases[0])} style={estilo}>Ver las {leads.length} en la lista</a>
      ) : (
        <>
          Ver en la lista:{" "}
          {columna.fases.map((f, i) => (
            <span key={f}>
              {i > 0 && " · "}
              <a href={enlace(f)} style={estilo}>{FASE_LABELS[f]} ({leads.filter((l) => l.fase === f).length})</a>
            </span>
          ))}
        </>
      )}
    </p>
  );
}

function SelectorDescarte({ negocio, onElegir, onCancelar }: { negocio: string; onElegir: (fase: Fase) => void; onCancelar: () => void }) {
  const primero = useRef<HTMLButtonElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    primero.current?.focus();
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancelar();
        return;
      }
      // Atrapa el foco dentro del diálogo: Tab/Mayús+Tab no deben escaparse a la página de detrás.
      if (e.key !== "Tab" || !contenedor.current) return;
      const focales = Array.from(contenedor.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      if (focales.length === 0) return;
      const primerBoton = focales[0];
      const ultimoBoton = focales[focales.length - 1];
      if (e.shiftKey && document.activeElement === primerBoton) {
        e.preventDefault();
        ultimoBoton.focus();
      } else if (!e.shiftKey && document.activeElement === ultimoBoton) {
        e.preventDefault();
        primerBoton.focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCancelar]);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onCancelar()}
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 16 }}
    >
      <div
        ref={contenedor}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-descarte"
        style={{ background: "#fff", borderRadius: 14, padding: "18px 20px", width: "100%", maxWidth: 340, boxShadow: "0 20px 40px rgba(15, 23, 42, 0.25)", display: "flex", flexDirection: "column", gap: 12 }}
      >
        <h2 id="titulo-descarte" style={{ margin: 0, fontSize: 16, color: "#0f172a" }}>
          ¿Por qué se descarta «{negocio}»?
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {FASES_DESCARTE.map((fase, i) => (
            <button
              key={fase}
              ref={i === 0 ? primero : undefined}
              type="button"
              onClick={() => onElegir(fase)}
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                border: "none",
                background: FASE_COLORES[fase].bg,
                color: FASE_COLORES[fase].text,
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              {FASE_LABELS[fase]}
            </button>
          ))}
        </div>
        <button type="button" onClick={onCancelar} style={{ ...botonSecundario, alignSelf: "flex-end" }}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function ConfirmarEliminar({ negocio, onConfirmar, onCancelar }: { negocio: string; onConfirmar: () => void; onCancelar: () => void }) {
  // El foco empieza en «Cancelar»: un Intro sin mirar no debe borrar nada.
  const cancelar = useRef<HTMLButtonElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cancelar.current?.focus();
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancelar();
        return;
      }
      if (e.key !== "Tab" || !contenedor.current) return;
      const focales = Array.from(contenedor.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      if (focales.length === 0) return;
      const primerBoton = focales[0];
      const ultimoBoton = focales[focales.length - 1];
      if (e.shiftKey && document.activeElement === primerBoton) {
        e.preventDefault();
        ultimoBoton.focus();
      } else if (!e.shiftKey && document.activeElement === ultimoBoton) {
        e.preventDefault();
        primerBoton.focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCancelar]);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onCancelar()}
      style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 16 }}
    >
      <div
        ref={contenedor}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="titulo-eliminar"
        aria-describedby="texto-eliminar"
        style={{ background: "#fff", borderRadius: 14, padding: "18px 20px", width: "100%", maxWidth: 360, boxShadow: "0 20px 40px rgba(15, 23, 42, 0.25)", display: "flex", flexDirection: "column", gap: 12 }}
      >
        <h2 id="titulo-eliminar" style={{ margin: 0, fontSize: 16, color: "#0f172a", overflowWrap: "anywhere" }}>
          ¿Eliminar «{negocio}»?
        </h2>
        <p id="texto-eliminar" style={{ margin: 0, fontSize: 13, color: "#7f1d1d", lineHeight: 1.4 }}>
          Se borra con todo su historial, sus conversaciones de WhatsApp y sus tareas. No se puede deshacer y deja de contar en el resumen y el embudo.
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" ref={cancelar} onClick={onCancelar} style={botonSecundario}>
            Cancelar
          </button>
          <button type="button" onClick={onConfirmar} style={{ ...botonSecundario, background: "#b91c1c", color: "#fff", borderColor: "transparent" }}>
            Eliminar definitivamente
          </button>
        </div>
      </div>
    </div>
  );
}
