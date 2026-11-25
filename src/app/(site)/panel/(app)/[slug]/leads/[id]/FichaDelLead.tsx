"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { crearFichaDeLeadAction } from "../../../../acciones-fichas";
import { Mensaje } from "../../../../_componentes/Mensaje";
import { botonPrimario, tarjeta } from "../../../../_componentes/estilos";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

/**
 * Lead de Dinkbit en Cliente: «Ver ficha» si ya la tiene; si no, «Crear ficha»
 * (también es el reintento cuando falló al pasar a Cliente). Sin la migración
 * no hay botón: se dice qué falta y nada se rompe.
 */
export function FichaDelLead({ leadId, fichaSlug, faltaMigracion, sql }: { leadId: string; fichaSlug: string | null; faltaMigracion: boolean; sql: string }) {
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  return (
    <section style={{ ...tarjeta, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
      <strong>Ficha de cliente</strong>
      {fichaSlug ? (
        <Link href={`/panel/${fichaSlug}/ficha`} style={{ color: "#187bef", fontWeight: 600 }}>Ver ficha</Link>
      ) : faltaMigracion ? (
        <span style={{ color: "#92400e" }}>Para crear fichas falta ejecutar en Supabase {sql}.</span>
      ) : (
        <>
          <button
            type="button"
            disabled={pendiente}
            style={{ ...botonPrimario, opacity: pendiente ? 0.55 : 1 }}
            onClick={() =>
              empezar(async () => {
                const res = await crearFichaDeLeadAction(leadId);
                if (res) setResultado(res);
              })
            }
          >
            Crear ficha
          </button>
          <Mensaje resultado={resultado} />
        </>
      )}
    </section>
  );
}
