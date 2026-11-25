"use client";

import { useState, useTransition } from "react";
import { crearAltaDesdeFichaAction, vincularAltaAction } from "../../../acciones-altas";
import { unirFichaALeadAction } from "../../../acciones-fichas";
import { guardarServiciosAction } from "../../../acciones-marcas";
import { Mensaje } from "../../../_componentes/Mensaje";
import { botonPrimario, botonSecundario } from "../../../_componentes/estilos";
import { CopiarEnlace } from "../../altas/CopiarEnlace";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

/** Los servicios contratados: de ellos salen las plantillas de la pestaña Tareas. */
export function ServiciosForm({ marcaId, opciones, elegidos }: { marcaId: string; opciones: { clave: string; nombre: string }[]; elegidos: string[] }) {
  const [marcados, setMarcados] = useState(() => new Set(elegidos));
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  const cambiado = marcados.size !== elegidos.length || elegidos.some((c) => !marcados.has(c));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        empezar(async () => setResultado(await guardarServiciosAction(marcaId, [...marcados])));
      }}
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <legend style={{ position: "absolute", left: -9999 }}>Servicios contratados</legend>
        {opciones.map((o) => {
          const activo = marcados.has(o.clave);
          return (
            <label
              key={o.clave}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 999,
                fontSize: 14,
                cursor: "pointer",
                border: `1px solid ${activo ? "#0f172a" : "#cbd5e1"}`,
                background: activo ? "#0f172a" : "#fff",
                color: activo ? "#fff" : "#0f172a",
              }}
            >
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => {
                  const s = new Set(marcados);
                  if (e.target.checked) s.add(o.clave);
                  else s.delete(o.clave);
                  setMarcados(s);
                  setResultado(null);
                }}
                style={{ margin: 0, accentColor: "#187bef" }}
              />
              {o.nombre}
            </label>
          );
        })}
      </fieldset>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="submit" disabled={pendiente || !cambiado} style={{ ...botonPrimario, opacity: pendiente || !cambiado ? 0.55 : 1 }}>
          Guardar servicios
        </button>
        <Mensaje resultado={resultado} />
      </div>
    </form>
  );
}

/**
 * Para un cliente que existía antes del alta y la envió después: unirle esa
 * alta. Plegado, sin nada elegido y con confirmación: la lista trae altas de
 * otros clientes y unir la equivocada mezclaría sus datos.
 */
export function VincularAlta({ marcaId, cliente, altas }: { marcaId: string; cliente: string; altas: { id: string; cliente: string }[] }) {
  const [altaId, setAltaId] = useState("");
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  const elegida = altas.find((a) => a.id === altaId);
  return (
    <details>
      <summary style={{ cursor: "pointer", fontSize: 14, color: "#475569" }}>¿{cliente} ya envió un alta? Unir una existente</summary>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          Alta enviada
          <select value={altaId} onChange={(e) => setAltaId(e.target.value)} style={{ fontSize: 14, padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}>
            <option value="">Elige un alta…</option>
            {altas.map((a) => (
              <option key={a.id} value={a.id}>{a.cliente}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={pendiente || !elegida}
          onClick={() => {
            if (!elegida || !window.confirm(`¿Unir el alta de «${elegida.cliente}» a la ficha de ${cliente}? Sus datos y archivos pasarán a esta ficha.`)) return;
            empezar(async () => setResultado(await vincularAltaAction(marcaId, elegida.id)));
          }}
          style={{ ...botonSecundario, opacity: pendiente || !elegida ? 0.55 : 1 }}
        >
          Unir a esta ficha
        </button>
        <Mensaje resultado={resultado} />
      </div>
    </details>
  );
}

/**
 * Para un cliente que ya tenía ficha antes de que se crearan solas: unirla al
 * lead de Dinkbit del que salió. Plegado, sin nada elegido y con confirmación:
 * unir el lead equivocado dejaría la ficha atada a otro negocio.
 */
export function UnirAlLead({ marcaId, cliente, leads }: { marcaId: string; cliente: string; leads: { id: string; negocio: string }[] }) {
  const [leadId, setLeadId] = useState("");
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  const elegido = leads.find((l) => l.id === leadId);
  return (
    <details>
      <summary style={{ cursor: "pointer", fontSize: 14, color: "#475569" }}>¿{cliente} ya era un lead de Dinkbit? Unir al lead</summary>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          Lead en Cliente
          <select value={leadId} onChange={(e) => setLeadId(e.target.value)} style={{ fontSize: 14, padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}>
            <option value="">Elige un lead…</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>{l.negocio}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={pendiente || !elegido}
          onClick={() => {
            if (!elegido || !window.confirm(`¿Unir la ficha de ${cliente} al lead «${elegido.negocio}»?`)) return;
            empezar(async () => setResultado(await unirFichaALeadAction(marcaId, elegido.id)));
          }}
          style={{ ...botonSecundario, opacity: pendiente || !elegido ? 0.55 : 1 }}
        >
          Unir al lead
        </button>
        <Mensaje resultado={resultado} />
      </div>
    </details>
  );
}

/** «Crear alta» para un cliente sin alta: nace unida a la ficha y enseña su enlace para copiarlo. */
export function CrearAlta({ marcaId }: { marcaId: string }) {
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  if (resultado?.ok && resultado.enlace) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <p role="status" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#16a34a" }}>{resultado.mensaje}</p>
        <CopiarEnlace enlace={resultado.enlace.href} />
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <button
        type="button"
        disabled={pendiente}
        onClick={() => empezar(async () => setResultado(await crearAltaDesdeFichaAction(marcaId)))}
        style={{ ...botonPrimario, opacity: pendiente ? 0.6 : 1 }}
      >
        {pendiente ? "Creando…" : "Crear alta"}
      </button>
      <Mensaje resultado={resultado} />
    </div>
  );
}
