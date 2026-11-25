"use client";

import { useActionState } from "react";
import { guardarNotasFichaAction } from "../../../acciones-fichas";
import { Mensaje } from "../../../_componentes/Mensaje";
import { botonPrimario } from "../../../_componentes/estilos";

/** Notas libres de la ficha: lo que no encaja en ninguna pregunta del alta. */
export function NotasFicha({ marcaId, notas }: { marcaId: string; notas: string }) {
  const [resultado, enviar, pendiente] = useActionState(guardarNotasFichaAction.bind(null, marcaId), null);
  return (
    <form action={enviar} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <textarea
        name="notas"
        aria-label="Notas de la ficha"
        defaultValue={notas}
        rows={6}
        maxLength={20000}
        style={{ width: "100%", fontSize: 14, padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }}
      />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="submit" disabled={pendiente} style={{ ...botonPrimario, opacity: pendiente ? 0.55 : 1 }}>
          Guardar notas
        </button>
        <Mensaje resultado={resultado} />
      </div>
    </form>
  );
}
