import "server-only";
import { headers } from "next/headers";
import { borrarArchivos, infoArchivo } from "@/lib/altas/db";
import { extensionDe } from "@/lib/altas/archivos";
import {
  CAMPOS_REQUISITOS,
  MAX_BYTES_REQUISITO,
  esCampoRequisito,
  extraConRequisitos,
  rutaEsDeRequisitos,
  tipoCasaConExtension,
  type ArchivoRequisito,
  type CampoRequisito,
  type RequisitosWeb,
} from "@/lib/requisitos-web";
import { buscarLeadWeb, crearLeadWeb, crearLeads, getMarcaPorSlug, mezclarExtraLead, type Lead, type LeadWebNuevo } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";

/**
 * Lo que comparten en el servidor los dos formularios de «Tu web gratis»: el
 * del bot de WhatsApp (/tu-web-gratis) y la landing (/web-gratis). Fuera de los
 * archivos "use server" para que nada de esto quede expuesto como acción.
 */

const ERROR_ARCHIVOS = "Uno de los archivos no es válido. Quítalo y vuelve a añadirlo.";

export async function ipDe(): Promise<string> {
  const h = await headers();
  return h.get("cf-connecting-ip")?.trim() || h.get("x-real-ip")?.trim() || (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconocida";
}

/** El nombre original solo se enseña (ficha y descarga): sin control, recortado. */
function nombreVisible(nombre: unknown): string {
  const limpio = (typeof nombre === "string" ? nombre : "").replace(/[\u0000-\u001F\u007F]+/g, "").split(/[\\/]/).pop()?.trim() ?? "";
  return limpio.slice(0, 200) || "archivo";
}

type Leidos = { ok: true; archivos: ArchivoRequisito[] } | { ok: false; error: string };

/** Los archivos que dice el navegador: rutas de ESTE envío, dentro del tope y subidos de verdad. */
export async function leerArchivos(envioId: string, crudo: unknown): Promise<Leidos> {
  let lista: unknown;
  try {
    lista = JSON.parse(typeof crudo === "string" && crudo ? crudo : "[]");
  } catch {
    return { ok: false, error: ERROR_ARCHIVOS };
  }
  const max = Object.values(CAMPOS_REQUISITOS).reduce((n, c) => n + c.maxArchivos, 0);
  if (!Array.isArray(lista) || lista.length > max) return { ok: false, error: ERROR_ARCHIVOS };

  const vistas = new Set<string>();
  const items: { campo: CampoRequisito; ruta: string; nombre: string }[] = [];
  for (const item of lista as Record<string, unknown>[]) {
    if (!item || typeof item !== "object" || !esCampoRequisito(item.campo) || !rutaEsDeRequisitos(item.ruta, envioId, item.campo)) {
      return { ok: false, error: ERROR_ARCHIVOS };
    }
    const ruta = item.ruta as string;
    if (vistas.has(ruta)) continue;
    vistas.add(ruta);
    items.push({ campo: item.campo, ruta, nombre: nombreVisible(item.nombre) });
  }
  for (const [campo, config] of Object.entries(CAMPOS_REQUISITOS)) {
    if (items.filter((i) => i.campo === campo).length > config.maxArchivos) {
      return { ok: false, error: `${config.etiqueta}: como mucho ${config.maxArchivos}.` };
    }
  }

  const archivos: ArchivoRequisito[] = [];
  for (const i of items) {
    const info = await infoArchivo(i.ruta);
    if (info.estado === "no_existe") return { ok: false, error: `«${i.nombre}» no se llegó a subir. Quítalo y vuelve a añadirlo.` };
    if (info.estado === "error") return { ok: false, error: "No hemos podido comprobar los archivos, vuelve a intentarlo." };
    if (info.tamano > MAX_BYTES_REQUISITO) {
      await borrarArchivos([i.ruta]);
      return { ok: false, error: `«${i.nombre}» pesa más de 20 MB.` };
    }
    // El tipo que guardó Storage, no el que dijo el navegador al pedir la firma.
    if (!tipoCasaConExtension(extensionDe(i.ruta), info.tipo)) {
      await borrarArchivos([i.ruta]);
      return { ok: false, error: `«${i.nombre}» no es una imagen ni un PDF válidos. Quítalo y vuelve a añadirlo.` };
    }
    archivos.push({ ...i, tamano: info.tamano, tipo: info.tipo });
  }
  return { ok: true, archivos };
}

/** El negocio es obligatorio en ventas y corto: la primera línea del texto. */
export function negocioCorto(texto: string): string {
  const linea = texto.split("\n")[0].trim();
  return linea.length > 120 ? `${linea.slice(0, 117).trimEnd()}…` : linea;
}

export type Unido = { ok: true; leadId: string; existente: Lead | null } | { ok: false };

export interface EntradaUnir {
  telefono: string;
  /** Si no hay lead con ese teléfono se busca por email (solo la landing lo pide). */
  email?: string;
  requisitos: RequisitosWeb;
  /** Datos del lead si hay que crearlo. */
  alta: Omit<LeadWebNuevo, "origen" | "extra">;
  /** Otras claves de `extra` (redes, anuncio…). En un lead que ya existe no pisan las suyas. */
  extra?: Record<string, unknown>;
}

/**
 * Une el envío al lead de dinkbit con ese teléfono (o email); si no hay, lo
 * crea. Dos vueltas: si otro envío se adelanta (duplicado), se vuelve a buscar
 * y se une a ese. `existente` es el lead que ya estaba, o null si es nuevo.
 */
export async function unirAlLead(e: EntradaUnir): Promise<Unido> {
  const marca = await getMarcaPorSlug(MARCA_DINKBIT_SLUG);
  if (!marca) {
    console.error("[requisitos-web] no existe la marca dinkbit");
    return { ok: false };
  }
  const buscar = async (): Promise<Lead | null> =>
    (await buscarLeadWeb(marca.id, { telefono: e.telefono })) ?? (e.email ? await buscarLeadWeb(marca.id, { email: e.email }) : null);
  const guardarEn = async (lead: Lead, existente: Lead | null): Promise<Unido> => {
    const r = await mezclarExtraLead(lead.id, (extra) => {
      const nuevas = Object.fromEntries(Object.entries(e.extra ?? {}).filter(([k]) => !extra[k]));
      return { ...nuevas, ...extraConRequisitos(extra, e.requisitos) };
    });
    if (!r.ok && !("faltaColumna" in r)) return { ok: false };
    return { ok: true, leadId: lead.id, existente };
  };

  for (let intento = 0; intento < 2; intento++) {
    const existente = await buscar();
    if (existente) return guardarEn(existente, existente);
    const creado = await crearLeadWeb(marca.id, { ...e.alta, origen: "web", extra: { ...e.extra, requisitos_web: e.requisitos } });
    if (creado.ok) return { ok: true, leadId: creado.id, existente: null };
    if (creado.error === "duplicado") continue;
    if (!creado.faltaMigracion) return { ok: false };
    // Sin la RPC nueva (ni la columna extra): la RPC de siempre y los datos a la nota.
    const antiguo = await crearLeads({
      marcaId: marca.id,
      usuariaId: null,
      origen: "web",
      origenDetalle: e.alta.origen_detalle ?? null,
      leads: [
        {
          negocio: e.alta.negocio,
          tipo_negocio: null,
          contacto: e.alta.contacto ?? "",
          telefono: e.telefono,
          email: e.alta.email ?? "",
          ciudad: "",
          cif: "",
          web: e.alta.web ?? "",
          excluido: false,
        },
      ],
    });
    if (!antiguo.ok) return { ok: false };
    const final = await buscar();
    return final ? guardarEn(final, null) : { ok: false };
  }
  const final = await buscar();
  return final ? guardarEn(final, final) : { ok: false };
}
