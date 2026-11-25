"use client";

import { useActionState } from "react";
import { crearAltaAction } from "../../acciones-altas";
import { Mensaje } from "../../_componentes/Mensaje";
import { botonPrimario, campo, etiqueta, tarjeta, titulo } from "../../_componentes/estilos";
import { SERVICIOS } from "@/lib/ventas/proyectos";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

export function NuevaAltaForm() {
  const [resultado, accion, pendiente] = useActionState<ResultadoAccion | null, FormData>(crearAltaAction, null);
  return (
    <form action={accion} style={{ ...tarjeta, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
      <h2 style={{ ...titulo, flexBasis: "100%", margin: 0 }}>Nueva alta</h2>
      <p style={{ flexBasis: "100%", margin: 0, fontSize: 13, color: "#475569" }}>
        Genera un enlace propio para que el cliente rellene su alta y suba logo, manual y fotos. No necesita cuenta.
      </p>
      <label style={{ ...etiqueta, flex: "1 1 260px" }}>
        Nombre del cliente
        <input name="cliente" required maxLength={120} placeholder="Por ejemplo: Nubosoft" style={campo} />
      </label>
      <fieldset style={{ flexBasis: "100%", border: 0, padding: 0, margin: 0, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <legend style={{ fontSize: 12, color: "#475569", fontWeight: 600, padding: 0, marginBottom: 6 }}>Servicios contratados (con Web, el formulario pide también lo de la web)</legend>
        {SERVICIOS.map((s) => (
          <label key={s.clave} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, padding: "6px 12px", border: "1px solid #cbd5e1", borderRadius: 999, cursor: "pointer" }}>
            <input type="checkbox" name="servicios" value={s.clave} style={{ margin: 0, accentColor: "#187bef" }} />
            {s.nombre}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pendiente} style={{ ...botonPrimario, opacity: pendiente ? 0.6 : 1 }}>
        {pendiente ? "Creando…" : "Crear enlace"}
      </button>
      <div style={{ flexBasis: "100%" }}>
        <Mensaje resultado={resultado} />
      </div>
    </form>
  );
}
