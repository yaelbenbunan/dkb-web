import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCronRequest } from "./cron-auth";

/**
 * La tarea programada de las propuestas solo tiene esta clave. Sin configurar,
 * las rutas no hacen nada (503); con una clave distinta, 401. Devuelve null si
 * la petición está autorizada.
 */
export function autorizarAgente(req: NextRequest): NextResponse | null {
  const clave = process.env.WEB_GRATIS_AGENTE_TOKEN;
  if (!clave) return NextResponse.json({ ok: false, error: "no_configurado" }, { status: 503 });
  if (!isAuthorizedCronRequest(req.headers.get("authorization"), clave)) return NextResponse.json({ ok: false, error: "no_autorizado" }, { status: 401 });
  return null;
}

/**
 * El modo prueba (`prueba`, `?lead=`) solo vale para UN lead, el que diga
 * `WEB_GRATIS_AGENTE_PRUEBA_LEAD`. Se configura para probar y se quita después:
 * así la clave no sirve para leer ni entregar otros leads saltándose las reglas.
 */
export function pruebaPermitida(leadId: string | null | undefined): boolean {
  const permitido = process.env.WEB_GRATIS_AGENTE_PRUEBA_LEAD;
  return Boolean(permitido && leadId && leadId === permitido);
}

/** Desde cuándo cuentan los envíos (la activación). Sin configurar, ninguno: más vale no hacer nada que repetir propuestas. */
export function desdeActivacion(): string {
  return process.env.WEB_GRATIS_AGENTE_DESDE || "9999-12-31T00:00:00Z";
}
