import { NextResponse } from "next/server";
import { correoComentarios, EnvioComentarios } from "@/lib/propuesta-comentarios";
import { enlaceDesdeCodigo, guardarTanda, negocioDeLead } from "@/lib/propuesta-db";
import { enviarInterno } from "@/lib/web-gratis-agente-servidor";

/**
 * El cliente envía aquí una tanda de comentarios con pines desde
 * /propuesta/<código>. Sin sesión: el código firmado es la credencial. Se
 * avisa a Paula y Yael una vez por tanda; si el email falla, los comentarios
 * ya están guardados y se ven en la ficha.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_ACTIVO = { ok: false, error: "enlace_no_activo" } as const;

export async function POST(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const ahora = new Date();
  const enlace = await enlaceDesdeCodigo(codigo, ahora);
  if (!enlace) return NextResponse.json(NO_ACTIVO, { status: 404 });

  const p = EnvioComentarios.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });

  // Sin propuesta guardada no hay sobre qué comentar.
  const negocio = await negocioDeLead(enlace.lead_id);
  if (!negocio) return NextResponse.json(NO_ACTIVO, { status: 404 });

  const g = await guardarTanda({ lead_id: enlace.lead_id, enlace_id: enlace.id }, p.data, ahora);
  if (!g.ok) return NextResponse.json({ ok: false, error: g.error }, { status: g.error === "limite" ? 429 : 500 });

  if (!g.repetida) {
    const e = await enviarInterno(correoComentarios(negocio, enlace.lead_id, g.comentarios), { prueba: false, clave: `comentarios-${p.data.tanda}` });
    if (!e.ok) console.error("[propuesta] aviso de comentarios no enviado:", e.error);
  }
  return NextResponse.json({ ok: true, n: g.comentarios.length });
}
