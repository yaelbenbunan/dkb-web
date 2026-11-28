/**
 * Edición del alta por el equipo desde la ficha. Puro: lo comparten la acción
 * del servidor y la página del editor.
 */

import { camposVisibles, type RespuestasAlta } from "./preguntas";

/** Un alta que el cliente aún puede estar rellenando (sin enviar y con el enlace activo) no la toca el equipo. */
export const ALTA_SIN_ENVIAR_EQUIPO = "El cliente aún no la ha enviado: espera a que lo haga o desactiva su enlace y rellénala vosotros.";

/**
 * Lo guardado que el formulario ya no pide (una sección de un servicio que se
 * quitó después) se conserva: si cambian los servicios, las respuestas no se
 * borran. Lo de las secciones que sí se piden lo decide la edición.
 */
export function conservarFueraDelFormulario(previas: RespuestasAlta, nuevas: RespuestasAlta, servicios: readonly string[]): RespuestasAlta {
  const pedidos = new Set(camposVisibles(servicios).map((c) => c.id));
  const fuera = Object.fromEntries(Object.entries(previas).filter(([id]) => !pedidos.has(id)));
  return { ...fuera, ...nuevas };
}
