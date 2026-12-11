import { NextResponse } from "next/server";
import { guardarTandaExterna } from "@/lib/propuesta-db";
import { EnvioExterno, webDeAutorizacion, websExternas } from "@/lib/revision-externa";
import { correoRevisionExterna } from "@/lib/revision-externa-correo";
import { enviarInterno } from "@/lib/web-gratis-agente-servidor";

/**
 * La web de un cliente (por ejemplo, Nubosoft) manda aquí, de servidor a
 * servidor, cada tanda de comentarios con pines que deja el cliente. Se guardan
 * en su ficha y se avisa por email una vez por tanda. Ver src/lib/revision-externa.ts.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const web = webDeAutorizacion(websExternas(process.env.REVISIONES_EXTERNAS), req.headers.get("authorization"));
  if (!web) return NextResponse.json({ ok: false, error: "no_autorizado" }, { status: 401 });

  const p = EnvioExterno.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false, error: "cuerpo_no_valido" }, { status: 400 });

  const g = await guardarTandaExterna(web.lead, p.data);
  if (!g.ok) return NextResponse.json({ ok: false, error: g.error }, { status: 500 });

  if (!g.repetida) {
    const e = await enviarInterno(correoRevisionExterna(web, g.comentarios), { prueba: false, clave: `revision-externa-${p.data.tanda}` });
    if (!e.ok) console.error("[revision-externa] aviso no enviado:", e.error);
  }
  return NextResponse.json({ ok: true, n: g.comentarios.length });
}
