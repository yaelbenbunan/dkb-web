"use client";

import { useState, useTransition } from "react";
import { crearFichaDesdeAltaAction, vincularAltaAction } from "../../acciones-altas";
import { Mensaje } from "../../_componentes/Mensaje";
import { botonPrimario, botonSecundario } from "../../_componentes/estilos";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

type Parecida = { id: string; nombre: string };

/**
 * «Crear ficha de cliente»: crea el cliente desde el alta y abre su ficha. Si
 * ya hay fichas sin alta con un nombre parecido, las enseña antes: «Unir a
 * esta» o «Crear otra igualmente», para no duplicar al cliente.
 */
export function CrearFicha({ altaId }: { altaId: string }) {
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [parecidas, setParecidas] = useState<Parecida[]>([]);
  const [unida, setUnida] = useState<ResultadoAccion | null>(null);

  const crear = (forzar: boolean) =>
    empezar(async () => {
      setError(null);
      // Si va bien, la acción redirige a la ficha y esto no vuelve.
      const r = await crearFichaDesdeAltaAction(altaId, forzar ? { forzar: true } : undefined);
      if (r.ok) return;
      setError(r.error ?? "No se pudo crear la ficha.");
      setParecidas(r.parecidas ?? []);
    });

  const unir = (p: Parecida) =>
    empezar(async () => {
      const r = await vincularAltaAction(p.id, altaId);
      setUnida(r);
      if (r.ok) {
        setParecidas([]);
        setError(null);
      }
    });

  if (unida?.ok) return <Mensaje resultado={unida} />;

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 8 }}>
      {parecidas.length === 0 && (
        <button type="button" disabled={pendiente} onClick={() => crear(false)} style={{ ...botonPrimario, opacity: pendiente ? 0.6 : 1 }}>
          {pendiente ? "Creando…" : "Crear ficha de cliente"}
        </button>
      )}
      {error && <span role="alert" style={{ fontSize: 13, color: parecidas.length ? "#92400e" : "#b91c1c" }}>{error}</span>}
      {parecidas.length > 0 && (
        <>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
            {parecidas.map((p) => (
              <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
                <strong>{p.nombre}</strong>
                <button type="button" disabled={pendiente} onClick={() => unir(p)} style={{ ...botonSecundario, padding: "5px 10px", fontSize: 13, opacity: pendiente ? 0.6 : 1 }}>
                  Unir a esta
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={pendiente} onClick={() => crear(true)} style={{ ...botonPrimario, opacity: pendiente ? 0.6 : 1 }}>
            {pendiente ? "Creando…" : "Crear otra igualmente"}
          </button>
        </>
      )}
      {unida && !unida.ok && <Mensaje resultado={unida} />}
    </span>
  );
}
