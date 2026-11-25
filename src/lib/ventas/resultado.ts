/** Respuesta de las server actions del módulo de ventas. Vive fuera de los
 *  ficheros "use server", que solo pueden exportar funciones asíncronas.
 *  `enlace` es un atajo que acompaña al mensaje (p. ej. «Ver ficha»).
 *  `parecidas`: fichas con nombre parecido que se ofrecen antes de crear otra. */
export type ResultadoAccion =
  | { ok: true; mensaje?: string; enlace?: { href: string; texto: string } }
  | { ok: false; error: string; parecidas?: { id: string; nombre: string }[] };

/** Lo que una escritura de fase añade cuando el lead pasa a Cliente. */
type ConFicha = { ficha?: { slug: string; nombre: string; creada: boolean }; aviso?: string };

/**
 * Convierte la ficha (o el aviso) de una escritura de fase en mensaje y enlace.
 * `base` es lo que ya se iba a decir («Fase cambiada.»); el aviso va detrás.
 */
export function resultadoConFicha(res: ConFicha, base?: string): ResultadoAccion {
  const partes: string[] = [];
  if (base) partes.push(base);
  let enlace: { href: string; texto: string } | undefined;
  if (res.ficha) {
    if (res.ficha.creada) partes.push(`Se ha creado la ficha de ${res.ficha.nombre}.`);
    enlace = { href: `/panel/${res.ficha.slug}/ficha`, texto: "Ver ficha" };
  }
  if (res.aviso) partes.push(res.aviso);
  return { ok: true, ...(partes.length ? { mensaje: partes.join(" ") } : {}), ...(enlace ? { enlace } : {}) };
}
