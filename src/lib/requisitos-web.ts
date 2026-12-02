import { z } from "zod";
import { BUCKET_ALTAS, extensionDe, sanearNombreArchivo } from "./altas/archivos";
import { isValidContactPhone } from "./preview-validation";

/**
 * Formulario corto «Tu web gratis» (/tu-web-gratis): lo rellena quien llega por
 * WhatsApp de la campaña de Black Friday y no tiene web ni redes. Con lo que
 * pone aquí diseñamos su página principal. Puro (sin red ni entorno): lo usan
 * la página para avisar antes de subir y el servidor para decidir. Manda
 * siempre el servidor.
 *
 * Los archivos van al bucket PRIVADO de las altas (`altas-clientes`), bajo
 * `requisitos-web/<envío>/`, con subida directa por URL firmada: así no pasan
 * por el límite de 4,5 MB del cuerpo de las funciones de Vercel y no hace
 * falta SQL nuevo. Ruta: `requisitos-web/<día>/<envío>_<campo>_<uuid>-<nombre>`.
 * `<envío>` es un uuid que genera la página al abrirse; la carpeta por día
 * (UTC) deja contar con UN listado lo que se ha subido hoy, para el tope diario
 * contra el abuso (el formulario no lleva token).
 */

export const BUCKET_REQUISITOS = BUCKET_ALTAS;
export const PREFIJO_REQUISITOS = "requisitos-web";
export const ORIGEN_DETALLE_REQUISITOS = "tu-web-gratis";

/** 20 MB por archivo: de sobra para un logo o una foto de móvil. */
export const MAX_BYTES_REQUISITO = 20 * 1024 * 1024;

/** Tipos MIME por extensión. Vacío u octet-stream también valen (el móvil no
 *  siempre sabe el tipo de un .heic). */
const MIMES: Record<string, readonly string[]> = {
  svg: ["image/svg+xml"],
  pdf: ["application/pdf"],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  heic: ["image/heic", "image/heif"],
};
const MIMES_GENERICOS = new Set(["", "application/octet-stream"]);

/** ¿El tipo MIME (el que declara el navegador o el que guardó Storage) vale para esa extensión? */
export function tipoCasaConExtension(extension: string, tipo: unknown): boolean {
  const t = (typeof tipo === "string" ? tipo : "").toLowerCase().split(";")[0].trim();
  return MIMES_GENERICOS.has(t) || (MIMES[extension] ?? []).includes(t);
}

/** Firmas de subida por IP cada 10 min: logo + 5 fotos y un par de
 *  reintentos; más es una ráfaga. Vive aquí y no en la acción porque un
 *  archivo "use server" solo puede exportar funciones async. */
export const MAX_FIRMAS_POR_IP = 8;

/** Tope diario de todo el formulario (todas las IP juntas). */
export const MAX_ARCHIVOS_DIA = 300;
export const MAX_BYTES_DIA = 2 * 1024 * 1024 * 1024;
export const ERROR_CUPO_DIA =
  "Hoy no podemos recibir más archivos por aquí. Envía el formulario sin ellos y mándanos el logo y las fotos por WhatsApp.";

/** ¿Cabe un archivo más de `tamano` bytes sobre lo subido hoy? */
export function cabeEnElDia(uso: { archivos: number; bytes: number }, tamano: number): boolean {
  return uso.archivos + 1 <= MAX_ARCHIVOS_DIA && uso.bytes + tamano <= MAX_BYTES_DIA;
}

/** Día (UTC) de la carpeta: `YYYY-MM-DD`. */
export function diaDeCarpeta(ahora: Date = new Date()): string {
  return ahora.toISOString().slice(0, 10);
}

export const CAMPOS_REQUISITOS = {
  logo: { etiqueta: "Logo", extensiones: ["svg", "png", "jpg", "jpeg", "webp", "pdf"], formatos: "SVG, PNG, JPG, WEBP o PDF", maxArchivos: 1 },
  fotos: { etiqueta: "Fotos", extensiones: ["jpg", "jpeg", "png", "webp", "heic"], formatos: "JPG, PNG, WEBP o HEIC", maxArchivos: 5 },
} as const;

export type CampoRequisito = keyof typeof CAMPOS_REQUISITOS;

export function esCampoRequisito(campo: unknown): campo is CampoRequisito {
  return typeof campo === "string" && Object.prototype.hasOwnProperty.call(CAMPOS_REQUISITOS, campo);
}

export function aceptRequisito(campo: CampoRequisito): string {
  return CAMPOS_REQUISITOS[campo].extensiones.map((e) => `.${e}`).join(",");
}

/** Lo que se guarda de cada archivo en `extra.requisitos_web.archivos`. */
export interface ArchivoRequisito {
  campo: CampoRequisito;
  ruta: string;
  nombre: string;
  tamano: number;
  tipo: string;
}

export type ValidacionArchivo = { ok: true } | { ok: false; error: string };

export function validarArchivoRequisitos(campo: string, nombre: string, tamano: number, tipo: string): ValidacionArchivo {
  if (!esCampoRequisito(campo)) return { ok: false, error: "Ese campo no admite archivos." };
  const config = CAMPOS_REQUISITOS[campo];
  const extension = extensionDe(typeof nombre === "string" ? nombre : "");
  if (!(config.extensiones as readonly string[]).includes(extension)) {
    return { ok: false, error: `${config.etiqueta}: formato no admitido. Usa ${config.formatos}.` };
  }
  if (!tipoCasaConExtension(extension, tipo)) {
    return { ok: false, error: `${config.etiqueta}: el archivo no parece un ${extension.toUpperCase()} de verdad.` };
  }
  if (typeof tamano !== "number" || !Number.isFinite(tamano) || tamano <= 0) return { ok: false, error: "El archivo está vacío." };
  if (tamano > MAX_BYTES_REQUISITO) return { ok: false, error: `${config.etiqueta}: el archivo pesa más de 20 MB.` };
  return { ok: true };
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_RE = new RegExp(`^${UUID}$`);

export function esIdEnvio(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

/** `requisitos-web/<día>/<envío>_<campo>_<uuid>-<nombre-saneado>`. */
export function construirRutaRequisitos(envioId: string, campo: CampoRequisito, nombre: string, uuid: string, dia: string = diaDeCarpeta()): string {
  return `${PREFIJO_REQUISITOS}/${dia}/${envioId}_${campo}_${uuid}-${sanearNombreArchivo(nombre)}`;
}

/**
 * ¿La ruta es una de las que firma el servidor para ESTE envío y ESTE campo?
 * La forma es exacta (sin `..`, sin barras de más, con el uuid de la firma y
 * una extensión del campo): una ruta de otro envío o de un alta de cliente no
 * pasa, así que nadie puede colgar en su lead archivos ajenos.
 */
export function rutaEsDeRequisitos(ruta: unknown, envioId: string, campo: CampoRequisito): boolean {
  if (typeof ruta !== "string" || ruta.length > 300 || !esIdEnvio(envioId)) return false;
  const forma = new RegExp(`^${PREFIJO_REQUISITOS}/\\d{4}-\\d{2}-\\d{2}/(${UUID})_([a-z]+)_${UUID}-[a-z0-9-]+\\.([a-z0-9]+)$`);
  const m = forma.exec(ruta);
  if (!m || m[1] !== envioId || m[2] !== campo) return false;
  return (CAMPOS_REQUISITOS[campo].extensiones as readonly string[]).includes(m[3]);
}

/**
 * Teléfono español: 9 cifras que empiezan por 6, 7, 8 o 9, con +34 o 0034
 * delante si se quiere, y espacios, puntos o guiones en medio. Encima, los
 * filtros de números falsos de los demás formularios (repetidos, seguidos…).
 * Es el WhatsApp con el que se busca su lead, así que tiene que ser el bueno.
 */
const TELEFONO_ES = /^(?:(?:\+|00)34[\s.-]?)?[6-9](?:[\s.-]?\d){8}$/;

export function esTelefonoEspanol(raw: string): boolean {
  const t = raw.trim();
  return TELEFONO_ES.test(t) && isValidContactPhone(t);
}

/** Un bot rellena y envía en milisegundos. Dos segundos no molestan a nadie. */
export const TIEMPO_MINIMO_MS = 2000;

const esquema = z.object({
  negocio: z.string().trim().min(3, "Cuéntanos cómo se llama tu negocio o proyecto y de qué trata.").max(400, "Máximo 400 caracteres."),
  servicios: z.string().trim().min(3, "Escribe tus 3 servicios o productos principales.").max(600, "Máximo 600 caracteres."),
  telefono: z.string().trim().min(1, "Escribe tu WhatsApp.").refine(esTelefonoEspanol, "Escribe un móvil español válido (9 cifras)."),
  privacidad: z.literal("on", { message: "Tienes que aceptar la política de privacidad." }),
  envioId: z.string().refine(esIdEnvio, "Recarga la página e inténtalo de nuevo."),
});

export interface DatosRequisitos {
  negocio: string;
  servicios: string;
  telefono: string;
  envioId: string;
}

export type LecturaRequisitos =
  | { ok: true; datos: DatosRequisitos }
  /** `trampa`: campo trampa relleno o envío instantáneo. El mensaje no dice por
   *  qué: decirle a un bot «demasiado rápido» solo le enseña a esperar. */
  | { ok: false; error: string; campo?: string; trampa: boolean };

const ERROR_GENERICO = "Revisa los campos y vuelve a intentarlo.";

export function leerRequisitos(entrada: Record<string, unknown>, ahora: number = Date.now()): LecturaRequisitos {
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const website = texto(entrada.website);
  const cargado = Number(texto(entrada.formLoadedAt));
  if (website.trim() !== "" || !texto(entrada.formLoadedAt) || !Number.isFinite(cargado) || ahora - cargado < TIEMPO_MINIMO_MS) {
    return { ok: false, error: ERROR_GENERICO, trampa: true };
  }
  const r = esquema.safeParse({
    negocio: texto(entrada.negocio),
    servicios: texto(entrada.servicios),
    telefono: texto(entrada.telefono),
    privacidad: texto(entrada.privacidad),
    envioId: texto(entrada.envioId),
  });
  if (!r.success) {
    const primero = r.error.issues[0];
    return { ok: false, error: primero?.message ?? ERROR_GENERICO, campo: String(primero?.path[0] ?? ""), trampa: false };
  }
  const { privacidad: _p, ...datos } = r.data;
  void _p;
  return { ok: true, datos };
}

export const ORIGENES_REQUISITOS = ["web-gratis", "tu-web-gratis"] as const;
export type OrigenRequisitos = (typeof ORIGENES_REQUISITOS)[number];

/** Lo que se guarda en `extra.requisitos_web` y se enseña en la ficha. */
export interface RequisitosWeb {
  negocio: string;
  servicios: string;
  telefono: string;
  archivos: ArchivoRequisito[];
  enviado_en: string;
  /** Formulario del que viene el envío. Los anteriores al 2026-12-02 no lo llevan. */
  origen?: OrigenRequisitos;
  /** Las demás respuestas del cuestionario de /web-gratis, ya en texto. */
  detalles?: { pregunta: string; respuesta: string }[];
}

/** Envíos anteriores que se guardan en `extra.requisitos_web_anteriores`. */
export const MAX_ENVIOS_ANTERIORES = 5;

/**
 * Lo que se escribe en `extra` con un envío nuevo. El formulario no lleva
 * cuenta y se une por teléfono: cualquiera que escriba el número de un lead
 * real llega a su ficha. Por eso un envío nuevo NUNCA borra el anterior: pasa
 * a `requisitos_web_anteriores` (los 5 últimos; y la nota del historial de
 * cada envío lleva siempre sus rutas, así que ninguno se pierde del todo).
 */
export function extraConRequisitos(extra: Record<string, unknown>, nuevo: RequisitosWeb): Record<string, unknown> {
  const previo = extra.requisitos_web;
  if (!previo || typeof previo !== "object") return { requisitos_web: nuevo };
  const anteriores = Array.isArray(extra.requisitos_web_anteriores) ? extra.requisitos_web_anteriores : [];
  return { requisitos_web: nuevo, requisitos_web_anteriores: [previo, ...anteriores].slice(0, MAX_ENVIOS_ANTERIORES) };
}

/** La nota del historial del lead: lleva todo, también las rutas de los
 *  archivos (si falta la columna `extra` es lo único que queda, y si no, es la
 *  copia que no se puede pisar desde el formulario). */
export function notaRequisitos(
  d: Pick<DatosRequisitos, "negocio" | "servicios" | "telefono">,
  archivos: ArchivoRequisito[],
): string {
  const logo = archivos.filter((a) => a.campo === "logo");
  const fotos = archivos.filter((a) => a.campo === "fotos");
  const lineas = [
    "Ha rellenado el formulario «Tu web gratis».",
    `Negocio: ${d.negocio}`,
    `Servicios o productos: ${d.servicios}`,
    `WhatsApp: ${d.telefono}`,
    `Logo: ${logo.length ? "sí" : "no"}`,
    `Fotos: ${fotos.length}`,
  ];
  if (archivos.length) {
    lineas.push(`Archivos (bucket ${BUCKET_REQUISITOS}):`, ...archivos.map((a) => `- ${a.nombre}: ${a.ruta}`));
  }
  return lineas.join("\n");
}

/** El último envío y los anteriores guardados en `extra`, del más nuevo al más viejo. */
export function historialRequisitos(extra: Record<string, unknown> | null | undefined): RequisitosWeb[] {
  const e = extra ?? {};
  const anteriores = Array.isArray(e.requisitos_web_anteriores) ? e.requisitos_web_anteriores : [];
  return [e.requisitos_web, ...anteriores].map(leerRequisitosGuardados).filter((r): r is RequisitosWeb => r !== null);
}

/** Lee `extra.requisitos_web` de un lead sin fiarse de su forma (es JSON libre). */
export function leerRequisitosGuardados(valor: unknown): RequisitosWeb | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const v = valor as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  const archivos = Array.isArray(v.archivos)
    ? v.archivos.flatMap((a): ArchivoRequisito[] => {
        if (!a || typeof a !== "object") return [];
        const x = a as Record<string, unknown>;
        if (!esCampoRequisito(x.campo) || typeof x.ruta !== "string") return [];
        return [{ campo: x.campo, ruta: x.ruta, nombre: s(x.nombre) || "archivo", tamano: Number(x.tamano) || 0, tipo: s(x.tipo) }];
      })
    : [];
  const detalles = Array.isArray(v.detalles)
    ? v.detalles.flatMap((d) => {
        if (!d || typeof d !== "object") return [];
        const x = d as Record<string, unknown>;
        return s(x.pregunta) && s(x.respuesta) ? [{ pregunta: s(x.pregunta), respuesta: s(x.respuesta) }] : [];
      })
    : [];
  return {
    negocio: s(v.negocio),
    servicios: s(v.servicios),
    telefono: s(v.telefono),
    archivos,
    enviado_en: s(v.enviado_en),
    ...((ORIGENES_REQUISITOS as readonly unknown[]).includes(v.origen) ? { origen: v.origen as OrigenRequisitos } : {}),
    ...(detalles.length ? { detalles } : {}),
  };
}
