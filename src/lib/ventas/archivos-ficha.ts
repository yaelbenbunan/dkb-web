/**
 * Archivos de la ficha de cliente: partes puras (sin red ni entorno) que
 * comparten el servidor y los componentes.
 *
 * Mismo patrón que los archivos del alta (`src/lib/altas/archivos.ts`): el
 * navegador sube directamente al bucket privado con una URL firmada que pide
 * al servidor, y la ruta la construye siempre el servidor. Aquí se admite
 * cualquier formato (contratos, zips, tipografías…); solo el presupuesto
 * tiene que ser PDF, porque la ficha lo enseña dentro de la página.
 */

import { extensionDe, sanearNombreArchivo } from "../altas/archivos";

export const CARPETAS_FICHA = ["admin", "assets", "entregables"] as const;
export type CarpetaFicha = (typeof CARPETAS_FICHA)[number];

export const BUCKET_FICHAS = "fichas-clientes";

export const TEXTO_CARPETA: Readonly<Record<CarpetaFicha, string>> = {
  admin: "Admin",
  assets: "Assets",
  entregables: "Entregables",
};

/** 50 MB: el mismo tope que el bucket (`file_size_limit`). */
export const MAX_BYTES_FICHA = 50 * 1024 * 1024;

export function esCarpetaFicha(carpeta: unknown): carpeta is CarpetaFicha {
  return typeof carpeta === "string" && (CARPETAS_FICHA as readonly string[]).includes(carpeta);
}

/** ¿Es un PDF? Por la extensión del nombre (o de la ruta, que la conserva). */
export function esPdf(nombre: string): boolean {
  return extensionDe(nombre) === "pdf";
}

/** `<marca_id>/<carpeta>/<uuid>-<nombre-saneado>`. */
export function construirRutaFicha(marcaId: string, carpeta: CarpetaFicha, nombre: string, uuid: string): string {
  return `${marcaId}/${carpeta}/${uuid}-${sanearNombreArchivo(nombre)}`;
}

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FORMA = new RegExp(`^([0-9a-f-]{36})/([a-z]+)/${UUID_RE}-[a-z0-9-]+(\\.[a-z0-9]+)?$`);

/** ¿La ruta es una de las que firma el servidor para esta marca y carpeta? */
export function rutaEsDeFicha(ruta: unknown, marcaId: string, carpeta: CarpetaFicha): boolean {
  if (typeof ruta !== "string" || ruta.length > 300) return false;
  const m = FORMA.exec(ruta);
  return !!m && m[1] === marcaId && m[2] === carpeta;
}

export type ValidacionFicha = { ok: true } | { ok: false; error: string };

/** Cualquier formato, hasta 50 MB; el presupuesto, solo PDF. */
export function validarArchivoFicha(nombre: string, tamano: number, _tipo: string, opciones: { presupuesto: boolean }): ValidacionFicha {
  if (typeof nombre !== "string" || !nombre.trim()) return { ok: false, error: "El archivo no tiene nombre." };
  if (typeof tamano !== "number" || !Number.isFinite(tamano) || tamano <= 0) return { ok: false, error: "El archivo está vacío." };
  if (tamano > MAX_BYTES_FICHA) return { ok: false, error: "El archivo pesa más de 50 MB." };
  if (opciones.presupuesto && !esPdf(nombre)) return { ok: false, error: "El presupuesto tiene que ser un PDF." };
  return { ok: true };
}

/** «820 KB», «3,4 MB». */
export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
