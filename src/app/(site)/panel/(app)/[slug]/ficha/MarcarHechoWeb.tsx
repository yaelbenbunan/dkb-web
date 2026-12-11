"use client";

import { useOptimistic, useTransition } from "react";
import { marcarComentarioWebAction } from "./acciones-revision";

export function MarcarHechoWeb({ marcaSlug, id, hecho }: { marcaSlug: string; id: string; hecho: boolean }) {
  const [pendiente, empezar] = useTransition();
  const [marcado, setMarcado] = useOptimistic(hecho);
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#475569", flex: "none" }}>
      <input
        type="checkbox"
        checked={marcado}
        disabled={pendiente}
        onChange={(e) => {
          const v = e.target.checked;
          empezar(async () => {
            setMarcado(v);
            await marcarComentarioWebAction(marcaSlug, id, v);
          });
        }}
      />
      Hecho
    </label>
  );
}
