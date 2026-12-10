/**
 * Códigos de los enlaces privados con los que el cliente comenta su propuesta.
 *
 * El código es el id del enlace (16 bytes) más una firma HMAC (16 bytes), en
 * base64url. No se guarda nada secreto en la base y el enlace se puede volver a
 * enseñar; sin el secreto del servidor no se puede fabricar uno válido. Puro.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export const DIAS_ENLACE = 30;
const LARGO_SECRETO = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODIGO = /^[A-Za-z0-9_-]{43}$/;

/** `uso` separa los dos tipos de enlace: un código de uno nunca vale para el otro. */
function firma(id: string, secreto: string, uso: "propuesta" | "ver" = "propuesta"): Buffer {
  return createHmac("sha256", secreto).update(`${uso}:${id.toLowerCase()}`).digest().subarray(0, 16);
}

/** Código del enlace. Lanza si el id no es un uuid o el secreto es corto. */
export function codigoEnlace(id: string, secreto: string, uso: "propuesta" | "ver" = "propuesta"): string {
  if (!UUID.test(id)) throw new Error("codigoEnlace: id no válido");
  if (secreto.length < LARGO_SECRETO) throw new Error("codigoEnlace: secreto demasiado corto");
  const bytes = Buffer.from(id.replace(/-/g, ""), "hex");
  return Buffer.concat([bytes, firma(id, secreto, uso)]).toString("base64url");
}

/** El id del enlace si el código es auténtico; si no, null. Nunca lanza. */
export function idDeCodigo(codigo: string, secreto: string, uso: "propuesta" | "ver" = "propuesta"): string | null {
  if (typeof codigo !== "string" || !CODIGO.test(codigo) || !secreto || secreto.length < LARGO_SECRETO) return null;
  const bytes = Buffer.from(codigo, "base64url");
  if (bytes.length !== 32) return null;
  const h = bytes.subarray(0, 16).toString("hex");
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return timingSafeEqual(bytes.subarray(16), firma(id, secreto, uso)) ? id : null;
}

export function urlEnlace(codigo: string): string {
  return `https://www.dinkbit.es/propuesta/${codigo}`;
}

/**
 * Enlace para VER la web, sin comentarios, que va con el presupuesto. No se
 * guarda en la base: es el id del lead firmado. Vale mientras el lead esté en
 * «Presupuesto enviado» o en «Cliente» (lo comprueba propuesta-db).
 */
export const codigoVer = (leadId: string, secreto: string) => codigoEnlace(leadId, secreto, "ver");
export const leadDeCodigoVer = (codigo: string, secreto: string) => idDeCodigo(codigo, secreto, "ver");
export const urlVer = (codigo: string) => `https://www.dinkbit.es/propuesta/ver/${codigo}`;

export type EstadoEnlace = "activo" | "caducado" | "desactivado";

export function estadoEnlace(e: { caduca_at: string; desactivado_at: string | null }, ahora: Date): EstadoEnlace {
  if (e.desactivado_at) return "desactivado";
  const caduca = Date.parse(e.caduca_at);
  return Number.isFinite(caduca) && caduca > ahora.getTime() ? "activo" : "caducado";
}
