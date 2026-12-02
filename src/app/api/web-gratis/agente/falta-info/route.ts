import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { mezclarExtraLead } from "@/lib/ventas/db";
import { clasificar } from "@/lib/web-gratis-agente";
import { autorizarAgente, desdeActivacion, pruebaPermitida } from "@/lib/web-gratis-agente-auth";
import { correoFaltaInfo } from "@/lib/web-gratis-agente-emails";
import { FICHA_BASE, enviarInterno, leerLeadAgente } from "@/lib/web-gratis-agente-servidor";

// La tarea programada pide aquí la información que le falta de un lead. El
// email va a las destinatarias del servidor; la respuesta, en una nota del lead.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const esquema = z.object({
  leadId: z.uuid(),
  envio: z.string().min(1).max(40),
  preguntas: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  prueba: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const denegado = autorizarAgente(req);
  if (denegado) return denegado;
  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });
  const d = p.data;
  const prueba = d.prueba === true;
  if (prueba && !pruebaPermitida(d.leadId)) return NextResponse.json({ ok: false, error: "prueba_no_permitida" }, { status: 403 });

  const leido = await leerLeadAgente(d.leadId);
  if (!leido || !leido.req || leido.req.enviado_en !== d.envio) return NextResponse.json({ ok: false, error: "envio_distinto" }, { status: 409 });
  const { lead, notas, estado } = leido;
  const c = prueba ? "trabajar" : clasificar(lead, notas, new Date(), desdeActivacion());
  if (c === "esperando") return NextResponse.json({ ok: true, yaPedido: true });
  if (c === "fuera") return NextResponse.json({ ok: false, error: "no_pendiente" }, { status: 409 });
  const recordatorio = c === "recordar";
  const preguntas = recordatorio && estado?.estado === "falta_info" ? estado.preguntas : d.preguntas;

  const correo = correoFaltaInfo({ negocio: lead.negocio, contacto: (lead.contacto ?? "").trim().split(/\s+/)[0] ?? "", preguntas, fichaUrl: FICHA_BASE + lead.id, recordatorio });
  const envio = await enviarInterno(correo, { prueba, clave: `falta-info-${lead.id}-${d.envio}-${recordatorio ? "recordatorio" : (estado?.estado === "falta_info" ? estado.pedido_at : "1")}` });
  if (!envio.ok) return NextResponse.json({ ok: false, error: envio.error }, { status: 502 });
  if (prueba) return NextResponse.json({ ok: true, prueba: true });

  const ahora = new Date().toISOString();
  const nuevo = recordatorio && estado?.estado === "falta_info"
    ? { ...estado, recordado_at: ahora }
    : { estado: "falta_info", envio: d.envio, pedido_at: ahora, preguntas: d.preguntas };
  const s = await mezclarExtraLead(lead.id, { propuesta_web: nuevo });
  if (!s.ok) console.error("[web-gratis/agente/falta-info] no se guardó el estado", lead.id);
  return NextResponse.json({ ok: true });
}
