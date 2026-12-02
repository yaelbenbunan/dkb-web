import { NextResponse, type NextRequest } from "next/server";
import { providedSecret } from "@/lib/webhook-auth";
import { autenticarWebhook, cambiarFaseExterna } from "@/lib/ventas/servicios";

// Otra aplicación (colabs de VitaPets) avisa de que un lead ha avanzado:
// POST { email | telefono, fase, nota? } con el mismo secreto de la marca que
// la entrada de leads, en `x-webhook-secret` (o `Authorization: Bearer`).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const secreto = providedSecret(req);

  // El secreto se comprueba antes de leer el cuerpo: sin él no se parsea nada.
  if (!(await autenticarWebhook(slug, secreto))) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let datos: unknown;
  try {
    datos = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }

  const res = await cambiarFaseExterna({ slug, secreto, datos });
  return NextResponse.json(res.body, { status: res.status });
}
