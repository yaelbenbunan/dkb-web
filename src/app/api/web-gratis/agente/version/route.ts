import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { mezclarExtraLead } from "@/lib/ventas/db";
import { esFaseDescarte } from "@/lib/ventas/dominio";
import { autorizarAgente } from "@/lib/web-gratis-agente-auth";
import { guardarPropuesta } from "@/lib/web-gratis-agente-db";
import { leerLeadAgente } from "@/lib/web-gratis-agente-servidor";
import { apuntaFuera, conPoliticaSegura } from "../entregar/route";

/**
 * Guarda una versión nueva de una propuesta ya entregada, sin email, sin
 * cambiar la fase y sin tarea: la usa Claude cuando rehace una propuesta por
 * los comentarios del equipo o del cliente. El enlace de comentarios pasa a
 * enseñar esta versión.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_HTML = 3_000_000;
const esquema = z.object({
  leadId: z.uuid(),
  html: z
    .string()
    .max(MAX_HTML)
    .refine((h) => /^\s*<!doctype html\s*>/i.test(h), "no es html")
    .refine((h) => !apuntaFuera(h), "apunta fuera"),
});

export async function POST(req: NextRequest) {
  const denegado = autorizarAgente(req);
  if (denegado) return denegado;
  const crudo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof crudo?.html === "string" && crudo.html.length > MAX_HTML) return NextResponse.json({ ok: false, error: "demasiado_grande" }, { status: 413 });
  const p = esquema.safeParse(crudo);
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });

  const leido = await leerLeadAgente(p.data.leadId);
  if (!leido || leido.estado?.estado !== "entregada") return NextResponse.json({ ok: false, error: "sin_propuesta" }, { status: 409 });
  const { lead, estado } = leido;
  if (esFaseDescarte(lead.fase) || lead.fase === "cliente") return NextResponse.json({ ok: false, error: "no_pendiente" }, { status: 409 });

  const g = await guardarPropuesta(lead.id, `${estado.envio}-v${Date.now()}`, conPoliticaSegura(p.data.html));
  if (!g.ok) return NextResponse.json({ ok: false, error: "no_guardada" }, { status: 500 });
  const s = await mezclarExtraLead(lead.id, (extra) => ({
    propuesta_web: { ...((extra.propuesta_web as Record<string, unknown>) ?? {}), archivo: g.ruta, version_at: new Date().toISOString() },
  }));
  if (!s.ok) return NextResponse.json({ ok: false, error: "no_guardada" }, { status: 500 });
  return NextResponse.json({ ok: true, ruta: g.ruta });
}
