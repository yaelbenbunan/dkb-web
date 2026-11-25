/**
 * Servicios «efectivos» de un alta: los que deciden qué secciones pide el
 * formulario (p. ej. la sección Web). Mandan los de la ficha unida si tiene
 * alguno; si no, los que se marcaron al crear el alta. Sin la columna
 * (migración pendiente) no viene nada y quedan en ninguno, como antes.
 * Puro: sin red ni entorno.
 */

import type { Marca } from "../ventas/db";
import { limpiarServicios } from "../ventas/proyectos";
import type { AltaCliente } from "./db";

const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function serviciosEfectivos(alta: Pick<AltaCliente, "servicios">, marca: Pick<Marca, "servicios"> | null): string[] {
  const deFicha = limpiarServicios(lista(marca?.servicios));
  return deFicha.length ? deFicha : limpiarServicios(lista(alta.servicios));
}
