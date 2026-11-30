/**
 * Filtro por etiqueta al elegir los destinatarios de una campaña. Puro: lo usa
 * el componente cliente.
 */

/** Las etiquetas se guardan en minúsculas: no puede coincidir con una real. */
export const SIN_ETIQUETA = "Sin etiqueta";

type ConEtiquetas = { etiquetas?: readonly string[] };

/** Las etiquetas que hay, en orden, y «Sin etiqueta» si algún lead no tiene. Vacío si ninguno tiene. */
export function opcionesEtiqueta(leads: readonly ConEtiquetas[]): string[] {
  const etiquetas = [...new Set(leads.flatMap((l) => l.etiquetas ?? []))].sort();
  if (!etiquetas.length) return [];
  return leads.some((l) => !l.etiquetas?.length) ? [...etiquetas, SIN_ETIQUETA] : etiquetas;
}

export function casaEtiqueta(lead: ConEtiquetas, filtro: string): boolean {
  if (filtro === "todos") return true;
  if (filtro === SIN_ETIQUETA) return !lead.etiquetas?.length;
  return lead.etiquetas?.includes(filtro) ?? false;
}
