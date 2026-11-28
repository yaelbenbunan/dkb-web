/**
 * Servicios «efectivos» de un alta: los que deciden qué secciones pide el
 * formulario (p. ej. la sección Web). Mandan los de la ficha unida si tiene
 * alguno; si no, los que se marcaron al crear el alta. Sin la columna
 * (migración pendiente) no viene nada y quedan en ninguno, como antes.
 * `serviciosEfectivos` es puro; `serviciosDeAlta` además lee la ficha.
 */

import { getMarcaPorId, type Marca } from "../ventas/db";
import { limpiarServicios } from "../ventas/proyectos";
import type { AltaCliente } from "./db";

const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function serviciosEfectivos(alta: Pick<AltaCliente, "servicios">, marca: Pick<Marca, "servicios"> | null): string[] {
  const deFicha = limpiarServicios(lista(marca?.servicios));
  return deFicha.length ? deFicha : limpiarServicios(lista(alta.servicios));
}

/**
 * Los servicios efectivos de un alta leyendo su ficha unida, siempre en el
 * servidor (nunca se aceptan del navegador). Si la ficha no se puede leer,
 * se deja en el log y cuentan los del alta.
 */
export async function serviciosDeAlta(alta: Pick<AltaCliente, "servicios" | "marca_id">): Promise<string[]> {
  let marca: Marca | null = null;
  if (alta.marca_id) {
    try {
      marca = await getMarcaPorId(alta.marca_id);
    } catch (e) {
      console.error("[altas] no se pudo leer la ficha del alta", e);
    }
  }
  return serviciosEfectivos(alta, marca);
}
