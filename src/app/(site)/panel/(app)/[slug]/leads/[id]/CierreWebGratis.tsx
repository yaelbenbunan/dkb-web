"use client";

import { useActionState, useState } from "react";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import { MOTIVOS_RECHAZO } from "@/lib/web-gratis-cierre";
import { Mensaje } from "../../../../_componentes/Mensaje";
import { botonPrimario, botonSecundario, campo, etiqueta, tarjeta, titulo } from "../../../../_componentes/estilos";
import { pasarAClienteAction, rechazarAction } from "./acciones-cierre";

type Abierto = "cliente" | "rechazado" | null;

/**
 * Cierre de un lead del embudo «Web gratis»: pasar a Cliente (con los datos de
 * facturación, que van por email a Alicia y Yael) o Rechazar (con el motivo).
 */
export function CierreWebGratis({
  slug,
  leadId,
  negocio,
  presupuesto,
  inicial,
}: {
  slug: string;
  leadId: string;
  negocio: string;
  /** Si ya hay presupuesto, el concepto y el precio salen rellenos. */
  presupuesto: { concepto: string; precio: number } | null;
  inicial: Abierto;
}) {
  const [abierto, setAbierto] = useState<Abierto>(inicial);
  const [rCliente, aCliente, pCliente] = useActionState<ResultadoAccion | null, FormData>(pasarAClienteAction.bind(null, slug, leadId), null);
  const [rRechazo, aRechazo, pRechazo] = useActionState<ResultadoAccion | null, FormData>(rechazarAction.bind(null, slug, leadId), null);

  return (
    <section id="cambiar-fase" style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 style={{ ...titulo, margin: 0 }}>Cerrar el lead</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setAbierto("cliente")} aria-pressed={abierto === "cliente"} style={abierto === "cliente" ? botonPrimario : botonSecundario}>
          Pasar a Cliente
        </button>
        <button type="button" onClick={() => setAbierto("rechazado")} aria-pressed={abierto === "rechazado"} style={{ ...botonSecundario, ...(abierto === "rechazado" ? { borderColor: "#b91c1c", color: "#b91c1c" } : {}) }}>
          Rechazado
        </button>
      </div>

      {abierto === "cliente" && (
        <form action={aCliente} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>
            Datos para la factura de {negocio}. Al guardar, pasa a Cliente y Alicia y Yael reciben un email con todo.
          </p>
          <label style={etiqueta}>Razón social<input name="razon_social" required autoComplete="off" style={campo} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <label style={etiqueta}>NIF/CIF<input name="nif" required autoComplete="off" style={campo} /></label>
            <label style={etiqueta}>Email de facturación<input name="email" type="email" required autoComplete="off" style={campo} /></label>
          </div>
          <label style={etiqueta}>Dirección fiscal<input name="direccion" required autoComplete="off" placeholder="Calle, número, código postal y ciudad" style={campo} /></label>
          <label style={etiqueta}>Concepto<input name="concepto" required defaultValue={presupuesto?.concepto} placeholder="Por ejemplo: diseño y desarrollo de la web" style={campo} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <label style={etiqueta}>Precio sin IVA (€)<input name="precio" required inputMode="decimal" defaultValue={presupuesto ? presupuesto.precio.toLocaleString("es-ES", { maximumFractionDigits: 2 }) : undefined} placeholder="1.200" style={campo} /></label>
            <label style={etiqueta}>
              Pago
              <select name="pago" required defaultValue="" style={campo}>
                <option value="" disabled>Elige…</option>
                <option value="unico">Único</option>
                <option value="mensual">Mensual</option>
              </select>
            </label>
          </div>
          <label style={etiqueta}>Notas (opcional)<textarea name="notas" rows={2} style={campo} /></label>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="submit" disabled={pCliente} style={botonPrimario}>{pCliente ? "Guardando…" : "Pasar a Cliente y avisar para facturar"}</button>
            <button type="button" onClick={() => setAbierto(null)} style={botonSecundario}>Cancelar</button>
            <Mensaje resultado={rCliente} />
          </div>
        </form>
      )}

      {abierto === "rechazado" && (
        <form action={aRechazo} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={etiqueta}>
            Motivo
            <select name="motivo" required defaultValue="" style={campo}>
              <option value="" disabled>Elige el motivo…</option>
              {MOTIVOS_RECHAZO.map((m) => (
                <option key={m.valor} value={m.valor}>{m.texto}</option>
              ))}
            </select>
          </label>
          <label style={etiqueta}>Nota (obligatoria con «Otro»)<textarea name="nota" rows={2} style={campo} /></label>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="submit" disabled={pRechazo} style={{ ...botonPrimario, background: "#b91c1c" }}>{pRechazo ? "Guardando…" : "Rechazar"}</button>
            <button type="button" onClick={() => setAbierto(null)} style={botonSecundario}>Cancelar</button>
            <Mensaje resultado={rRechazo} />
          </div>
        </form>
      )}
    </section>
  );
}
