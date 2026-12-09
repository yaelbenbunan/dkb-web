"use client";

import { Comentar as ComentarPropuesta, type EnvioPines, type RespuestaEnvio } from "@/components/propuesta/Comentar";

/** El cliente comenta su propuesta desde su enlace. Sin sesión: el código es la credencial. */
export function Comentar({ codigo, negocio }: { codigo: string; negocio: string }) {
  async function enviar(envio: EnvioPines): Promise<RespuestaEnvio> {
    const r = await fetch(`/api/propuesta/${encodeURIComponent(codigo)}/comentarios`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(envio),
    });
    if (r.ok) return { ok: true };
    return {
      ok: false,
      error:
        r.status === 429
          ? "Has enviado muchos comentarios hoy. Prueba mañana o escríbenos."
          : r.status === 404
            ? "Este enlace ya no está activo."
            : "No se han podido enviar. Vuelve a intentarlo.",
    };
  }
  return (
    <ComentarPropuesta
      titulo={`Propuesta de ${negocio}`}
      src={`/propuesta/${encodeURIComponent(codigo)}/contenido`}
      claveBorradores={`propuesta:${codigo}`}
      enviar={enviar}
    />
  );
}
