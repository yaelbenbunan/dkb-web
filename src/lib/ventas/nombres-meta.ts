/**
 * Los anuncios de Meta pueden mandar su número en las UTM en vez de su nombre
 * ({{ad.id}} en lugar de {{ad.name}}). Aquí se traducen los conocidos para que
 * el panel enseñe nombres también en los leads ya guardados. Un número que no
 * esté en la lista se deja tal cual. Puro.
 */
const NOMBRES_META: ReadonlyMap<string, string> = new Map([
  ["120253193964710343", "Conversiones - web gratis"],
  ["120253193964720343", "Conversiones - web gratis - empresarios"],
  ["120253193964730343", "anuncio 1 - tu web gratis"],
  ["120253194113830343", "anuncio 2 - si , gratis"],
  ["120253194207230343", "anuncio 3 - blanco"],
]);

/** El nombre de una campaña, conjunto o anuncio si se conoce su número; si no, el mismo texto. */
export function nombreMeta<T extends string | null | undefined>(valor: T): T | string {
  return (valor && NOMBRES_META.get(valor.trim())) || valor;
}

/** El lead con los nombres de su campaña, conjunto y anuncio, para enseñarlo o filtrarlo. */
export function conNombresMeta<T extends { campana?: string | null; extra?: Record<string, unknown> | null }>(lead: T): T {
  const extra = lead.extra ? { ...lead.extra } : lead.extra;
  for (const clave of ["adset_name", "ad_name"]) {
    const valor = extra?.[clave];
    if (extra && typeof valor === "string") extra[clave] = nombreMeta(valor);
  }
  return { ...lead, campana: nombreMeta(lead.campana), extra };
}
