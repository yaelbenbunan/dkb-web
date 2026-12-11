import { NextResponse } from "next/server";
import { guardarTandaExterna } from "@/lib/propuesta-db";
import { getMarcaPorSlug } from "@/lib/ventas/db";
import { EnvioExterno, webDeAutorizacion, websExternas } from "@/lib/revision-externa";
import { correoRevisionExterna } from "@/lib/revision-externa-correo";
import { enviarInterno } from "@/lib/web-gratis-agente-servidor";

/**
 * La web de un cliente (por ejemplo, Nubosoft) manda aquí, de servidor a
 * servidor, cada tanda de comentarios con pines que deja el cliente. Se guardan
 * en su ficha de cliente y se avisa por email una vez por tanda. Ver src/lib/revision-externa.ts.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const web = webDeAutorizacion(websExternas(process.env.REVISIONES_EXTERNAS), req.headers.get("authorization"));
  if (!web) return NextResponse.json({ ok: false, error: "no_autorizado" }, { status: 401 });

  const p = EnvioExterno.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });

  // La ficha tiene que estar unida a su lead de dinkbit: ahí se guardan los comentarios.
  const marca = await getMarcaPorSlug(web.marca).catch(() => null);
  const leadId = marca?.lead_origen_id;
  if (!leadId) {
    console.error(`[revision-externa] la ficha «${web.marca}» no está unida a un lead: comentarios no guardados`);
    return NextResponse.json({ ok: false, error: "ficha_sin_lead" }, { status: 409 });
  }

  const g = await guardarTandaExterna(leadId, p.data);
  if (!g.ok) return NextResponse.json({ ok: false, error: g.error }, { status: 500 });

  if (!g.repetida) {
    const e = await enviarInterno(correoRevisionExterna(web, g.comentarios), { prueba: false, clave: `revision-externa-${p.data.tanda}` });
    if (!e.ok) console.error("[revision-externa] aviso no enviado:", e.error);
  }
  return NextResponse.json({ ok: true, n: g.comentarios.length });
}
