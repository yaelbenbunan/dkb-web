import "server-only";
import { buscarMarcaPorLeadOrigen, crearMarcaDesdeLead, getLead, getMarcaPorId, listMarcas, SQL_FICHAS_AUTO, type Marca, type Usuaria } from "./db";
import { MARCA_DINKBIT_SLUG, type Fase } from "./dominio";
import { anclarAlCrear } from "./anclaje";
import { slugLibre } from "./validacion";

export type FichaDeLead =
  | { estado: "creada"; marca: Marca }
  | { estado: "existia"; marca: Marca }
  | { estado: "no_aplica" }
  | { estado: "falta_migracion" }
  | { estado: "error"; error: string };

/** Lo que una escritura de fase añade al resultado cuando el lead pasa a Cliente. */
export type EscrituraConFicha = { ok: true; ficha?: { slug: string; nombre: string; creada: boolean }; aviso?: string } | { ok: false; error: string };

/**
 * Si el lead es de Dinkbit y está en Cliente, se asegura de que tenga su ficha
 * (una sola: la unión va en `lead_origen_id`, único en la base). `usuaria` es
 * quien lo movió; sin persona (el bot) la ficha no se ancla a nadie.
 */
export async function asegurarFichaDeLead(leadId: string, usuaria: Usuaria | null): Promise<FichaDeLead> {
  const lead = await getLead(leadId);
  if (!lead || lead.fase !== "cliente") return { estado: "no_aplica" };
  const marcaLead = await getMarcaPorId(lead.marca_id);
  if (!marcaLead || marcaLead.slug !== MARCA_DINKBIT_SLUG) return { estado: "no_aplica" };

  const previa = await buscarMarcaPorLeadOrigen(leadId);
  if (previa === "falta_migracion") return { estado: "falta_migracion" };
  if (previa) return { estado: "existia", marca: previa };

  const nombre = lead.negocio.slice(0, 80);
  const slug = slugLibre(nombre, (await listMarcas()).map((m) => m.slug));
  const creada = await crearMarcaDesdeLead({ nombre, slug, leadId });
  if (creada.ok) {
    if (usuaria) {
      try {
        await anclarAlCrear(usuaria, creada.marca.id);
      } catch (error) {
        console.error("[fichas] no se pudo anclar la ficha nueva", error);
      }
    }
    return { estado: "creada", marca: creada.marca };
  }
  if (creada.yaExiste) {
    const otra = await buscarMarcaPorLeadOrigen(leadId);
    if (otra && otra !== "falta_migracion") return { estado: "existia", marca: otra };
  }
  if (creada.error.includes(SQL_FICHAS_AUTO)) return { estado: "falta_migracion" };
  return { estado: "error", error: creada.error };
}

/** Engancha la ficha automática a un cambio de fase ya guardado. Nunca lanza. */
export async function trasCambioDeFase(leadId: string, faseNueva: Fase | null | undefined, usuaria: Usuaria | null): Promise<FichaDeLead | null> {
  if (faseNueva !== "cliente") return null;
  try {
    return await asegurarFichaDeLead(leadId, usuaria);
  } catch (error) {
    console.error("[fichas] fallo al asegurar la ficha del lead", leadId, error);
    return { estado: "error", error: error instanceof Error ? error.message : "Error desconocido." };
  }
}

/** Suma el resultado de la ficha a una escritura ya hecha. */
export function conFicha(res: EscrituraConFicha, ficha: FichaDeLead | null): EscrituraConFicha {
  if (!res.ok || !ficha) return res;
  if (ficha.estado === "creada" || ficha.estado === "existia") {
    return { ...res, ficha: { slug: ficha.marca.slug, nombre: ficha.marca.nombre, creada: ficha.estado === "creada" } };
  }
  if (ficha.estado === "falta_migracion") return { ...res, aviso: `El lead ya es cliente, pero falta ejecutar ${SQL_FICHAS_AUTO} para crear su ficha.` };
  if (ficha.estado === "error") return { ...res, aviso: `El lead ya es cliente, pero no se pudo crear su ficha (${ficha.error}). Puedes reintentarlo desde el lead.` };
  return res;
}
