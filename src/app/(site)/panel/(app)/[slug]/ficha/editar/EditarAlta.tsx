"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { SECCIONES_ALTA, cumpleCondicion, leerRespuestasAlta, seccionVisible, type RespuestasAlta } from "@/lib/altas/preguntas";
import type { ResultadoAccion } from "@/lib/ventas/resultado";
import { CampoControl } from "@/app/(alta)/alta/[token]/Campos";
import { guardarAltaEquipoAction } from "../../../../acciones-altas";
import { Mensaje } from "../../../../_componentes/Mensaje";
import { botonPrimario, tarjeta, titulo } from "../../../../_componentes/estilos";

/**
 * El alta editada por el equipo: los mismos campos y la misma validación que
 * el formulario del cliente, sin los de archivos (van por la pestaña Archivos).
 * `rellenar`: el cliente no tiene alta enviada y la rellena el equipo entera.
 */
export function EditarAlta({
  marcaId,
  slug,
  respuestas,
  servicios,
  rellenar,
}: {
  marcaId: string;
  slug: string;
  respuestas: RespuestasAlta;
  servicios: readonly string[];
  rellenar: boolean;
}) {
  const [valores, setValores] = useState<Record<string, unknown>>(() => ({ ...respuestas }));
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoAccion | null>(null);
  const [pendiente, empezar] = useTransition();
  const secciones = useMemo(
    () =>
      SECCIONES_ALTA.filter((s) => seccionVisible(s, servicios))
        .map((s) => ({ ...s, campos: s.campos.filter((c) => c.tipo !== "archivos") }))
        .filter((s) => s.campos.length > 0),
    [servicios],
  );

  const poner = (id: string, valor: unknown) => {
    setValores((v) => ({ ...v, [id]: valor }));
    setResultado(null);
  };

  function guardar() {
    setError(null);
    setResultado(null);
    // Como en el formulario del cliente: lo oculto por una condición no se guarda.
    const visibles = Object.fromEntries(
      secciones.flatMap((s) => s.campos).filter((c) => cumpleCondicion(c, valores)).map((c) => [c.id, valores[c.id]]),
    );
    const local = leerRespuestasAlta(visibles, servicios);
    if (!local.ok) {
      setError(local.error);
      if (local.campo) document.getElementById(`campo-${local.campo}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    empezar(async () => {
      try {
        const r = await guardarAltaEquipoAction(marcaId, visibles);
        if (r.ok) setResultado(r);
        else setError(r.error);
      } catch {
        setError("No se pudo guardar. Comprueba la conexión y vuelve a intentarlo.");
      }
    });
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
        <span>Los archivos se suben en la pestaña Archivos.</span>{" "}
        <Link href={`/panel/${slug}/archivos`} style={{ color: "#187bef" }}>Ir a Archivos</Link>
      </p>
      {secciones.map((s) => (
        <section key={s.id} aria-labelledby={`seccion-${s.id}`} style={{ ...tarjeta, display: "flex", flexDirection: "column", gap: 20 }}>
          <h2 id={`seccion-${s.id}`} style={{ ...titulo, margin: 0 }}>{s.titulo}</h2>
          {s.campos
            .filter((c) => cumpleCondicion(c, valores))
            .map((c) => (
              <div key={c.id}>
                <CampoControl campo={c} valor={valores[c.id]} poner={poner} />
              </div>
            ))}
        </section>
      ))}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {error && (
          <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "#b91c1c" }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button type="submit" disabled={pendiente} style={{ ...botonPrimario, opacity: pendiente ? 0.6 : 1 }}>
            {pendiente ? "Guardando…" : rellenar ? "Guardar alta" : "Guardar cambios"}
          </button>
          <Mensaje resultado={resultado} />
        </div>
      </div>
    </form>
  );
}
