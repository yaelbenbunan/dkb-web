"use client";

import { useActionState, useState } from "react";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import { Mensaje } from "../../../../_componentes/Mensaje";
import { botonPrimario, campo, etiqueta } from "../../../../_componentes/estilos";
import { generarPresupuestoAction } from "./acciones-cierre";

export type ValoresPresupuesto = { concepto: string; precio: string; confirmar_antes: string; hosting_anual: string; notas: string };

/** Datos del presupuesto, todos editables. Al guardar se puede descargar el PDF. */
export function FormPresupuesto({ slug, leadId, valores, hoy, textoBoton }: { slug: string; leadId: string; valores: ValoresPresupuesto; hoy: string; textoBoton: string }) {
  const [r, accion, pendiente] = useActionState<ResultadoAccion | null, FormData>(generarPresupuestoAction.bind(null, slug, leadId), null);
  const dos = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 } as const;
  return (
    <form action={accion} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <label style={etiqueta}>Concepto<input name="concepto" required defaultValue={valores.concepto} style={campo} /></label>
      <div style={dos}>
        <label style={etiqueta}>Precio sin IVA (€)<input name="precio" required inputMode="decimal" defaultValue={valores.precio} style={campo} /></label>
        <label style={etiqueta}>Hosting incluido si confirma antes del<input name="confirmar_antes" type="date" required min={hoy} defaultValue={valores.confirmar_antes} style={campo} /></label>
      </div>
      <label style={etiqueta}>
        Si no, coste del hosting (€ sin IVA al año)
        <input name="hosting_anual" required inputMode="decimal" placeholder="Por ejemplo: 120" defaultValue={valores.hosting_anual} style={campo} />
      </label>
      <label style={etiqueta}>Notas para el cliente (opcional)<textarea name="notas" rows={2} defaultValue={valores.notas} style={campo} /></label>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="submit" disabled={pendiente} style={botonPrimario}>{pendiente ? "Guardando…" : textoBoton}</button>
        <Mensaje resultado={r} />
      </div>
    </form>
  );
}

const pequeno = { border: "1px solid #cbd5e1", background: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 13, fontWeight: 600, cursor: "pointer" } as const;

export function CopiarEnlace({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Enlace para ver la web" style={{ ...pequeno, fontWeight: 400, flex: 1, minWidth: 0, cursor: "text" }} />
      <button
        type="button"
        style={pequeno}
        onClick={async () => {
          await navigator.clipboard.writeText(url).catch(() => undefined);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2000);
        }}
      >
        {copiado ? "¡Copiado!" : "Copiar"}
      </button>
    </div>
  );
}
