import { NextResponse, type NextRequest } from "next/server";
import { autorizarAgente, desdeActivacion, pruebaPermitida } from "@/lib/web-gratis-agente-auth";
import { listarPendientes } from "@/lib/web-gratis-agente-db";

// Leads de /web-gratis cuya propuesta tiene que preparar la tarea programada.
// Sin email ni teléfono (ver aPendienteDto). `?lead=<id>&prueba=1` devuelve
// ese lead aunque no le toque, para probar de punta a punta.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(req: NextRequest) {
  const denegado = autorizarAgente(req);
  if (denegado) return denegado;
  const p = req.nextUrl.searchParams;
  const pedido = p.get("lead") ?? "";
  const lead = p.get("prueba") === "1" && UUID.test(pedido) && pruebaPermitida(pedido) ? pedido : undefined;
  try {
    return NextResponse.json({ ok: true, pendientes: await listarPendientes(new Date(), desdeActivacion(), lead) });
  } catch (e) {
    console.error("[web-gratis/agente/pendientes]", e);
    return NextResponse.json({ ok: false, error: "error_lectura" }, { status: 500 });
  }
}
