/**
 * Archivos de la ficha de cliente: partes puras (sin red ni entorno) que
 * comparten el servidor y los componentes.
 */

export const CARPETAS_FICHA = ["admin", "assets", "entregables"] as const;
export type CarpetaFicha = (typeof CARPETAS_FICHA)[number];

export const BUCKET_FICHAS = "fichas-clientes";
