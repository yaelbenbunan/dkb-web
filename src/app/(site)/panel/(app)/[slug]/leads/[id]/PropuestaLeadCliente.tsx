"use client";

import { useState, useTransition } from "react";
import { desactivarEnlaceAction, marcarComentarioAction } from "./acciones-propuesta";

const pequeno = { border: "1px solid #cbd5e1", background: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 13, fontWeight: 600, cursor: "pointer" } as const;

export function EnlaceCliente({ slug, leadId, url, caduca }: { slug: string; leadId: string; url: string; caduca: string }) {
  const [copiado, setCopiado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Enlace para el cliente" style={{ ...pequeno, fontWeight: 400, width: "100%", cursor: "text" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          style={pequeno}
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => undefined);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2000);
          }}
        >
          {copiado ? "¡Copiado!" : "Copiar enlace"}
        </button>
        <button
          type="button"
          style={{ ...pequeno, color: "#b91c1c", borderColor: "#fecaca" }}
          disabled={pendiente}
          onClick={() => {
            if (!confirm("¿Desactivar este enlace? El cliente ya no podrá abrirlo.")) return;
            empezar(async () => setMensaje((await desactivarEnlaceAction(slug, leadId)).ok ? "Enlace desactivado." : "No se ha podido desactivar."));
          }}
        >
          Desactivar enlace
        </button>
        {caduca && <span style={{ fontSize: 12, color: "#64748b" }}>Caduca el {caduca}</span>}
        {mensaje && <span style={{ fontSize: 12, color: "#334155" }}>{mensaje}</span>}
      </div>
    </div>
  );
}

export function MarcarHecho({ slug, leadId, id, hecho }: { slug: string; leadId: string; id: string; hecho: boolean }) {
  const [pendiente, empezar] = useTransition();
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#475569", flex: "none" }}>
      <input type="checkbox" checked={hecho} disabled={pendiente} onChange={(e) => empezar(async () => void (await marcarComentarioAction(slug, leadId, id, e.target.checked)))} />
      Hecho
    </label>
  );
}
