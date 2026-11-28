"use server";

import { headers } from "next/headers";
import { borrarArchivos, firmarSubida, infoArchivo } from "@/lib/altas/db";
import { esEnvioDeBot, MENSAJE_BOT } from "@/lib/antispam";
import {
  CAMPOS_REQUISITOS,
  ERROR_CUPO_DIA,
  cabeEnElDia,
  diaDeCarpeta,
  extraConRequisitos,
  tipoCasaConExtension,
  MAX_BYTES_REQUISITO,
  ORIGEN_DETALLE_REQUISITOS,
  construirRutaRequisitos,
  esCampoRequisito,
  esIdEnvio,
  leerRequisitos,
  notaRequisitos,
  rutaEsDeRequisitos,
  validarArchivoRequisitos,
  type ArchivoRequisito,
  type CampoRequisito,
  type DatosRequisitos,
  type RequisitosWeb,
} from "@/lib/requisitos-web";
import { usoDiaRequisitos } from "@/lib/requisitos-web-db";
import { extensionDe } from "@/lib/altas/archivos";
import { buscarLeadWeb, crearLeadWeb, crearLeads, getMarcaPorSlug, mezclarExtraLead, registrarActividad, type Lead } from "@/lib/ventas/db";
import { MARCA_DINKBIT_SLUG } from "@/lib/ventas/dominio";
import { crearLimitador } from "@/lib/ventas/formulario-web";
import { enviarAvisoRequisitosWeb } from "@/lib/whatsapp/aviso-email";

/**
 * Acciones del formulario público «Tu web gratis» (/tu-web-gratis). Sin cuenta
 * ni token: lo abre cualquiera con el enlace que manda la secuencia de
 * WhatsApp. Por eso el servidor lo comprueba todo (campos, trampa, tiempo,
 * teléfono, rutas de archivo) y frena las ráfagas por IP.
 *
 * El envío se une al lead de dinkbit con ese teléfono (el que creó la
 * secuencia); si no hay, crea uno. No duplica.
 */

export type SubidaRequisito = { ok: true; ruta: string; url: string } | { ok: false; error: string };
export type ResultadoRequisitos = { ok: true } | { ok: false; error: string; campo?: string };

/** Memoria de instancia: freno contra ráfagas, no garantía (ver crearLimitador). */
/** Logo + 5 fotos y un par de reintentos: más es una ráfaga. */
export const MAX_FIRMAS_POR_IP = 8;
const permitirFirma = crearLimitador({ max: MAX_FIRMAS_POR_IP, ventanaMs: 10 * 60 * 1000 });
const permitirEnvio = crearLimitador({ max: 5, ventanaMs: 10 * 60 * 1000 });

const ERROR_RAFAGA = "Has hecho muchos envíos seguidos. Prueba en unos minutos o escríbenos por WhatsApp.";
const ERROR_GUARDAR = "No hemos podido guardar tus datos. Vuelve a intentarlo o escríbenos por WhatsApp.";
const ERROR_ARCHIVOS = "Uno de los archivos no es válido. Quítalo y vuelve a añadirlo.";

async function ipDe(): Promise<string> {
  const h = await headers();
  return h.get("cf-connecting-ip")?.trim() || h.get("x-real-ip")?.trim() || (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconocida";
}

/** El nombre original solo se enseña (ficha y descarga): sin control, recortado. */
function nombreVisible(nombre: unknown): string {
  const limpio = (typeof nombre === "string" ? nombre : "").replace(/[\u0000-\u001F\u007F]+/g, "").split(/[\\/]/).pop()?.trim() ?? "";
  return limpio.slice(0, 200) || "archivo";
}

/**
 * Firma la subida directa de UN archivo al bucket privado, bajo
 * `requisitos-web/<día>/`, si es de un tipo y tamaño permitidos, la IP no va
 * de ráfaga (8 cada 10 min) y no se ha llegado al tope del día (300 archivos
 * o 2 GB entre todos). La URL firmada no ata el tamaño ni el tipo: eso se
 * vuelve a mirar, con lo que guardó Storage, al enviar.
 */
export async function pedirSubidaRequisitosAction(
  envioId: string,
  archivo: { campo: string; nombre: string; tamano: number; tipo: string },
): Promise<SubidaRequisito> {
  if (!esIdEnvio(envioId)) return { ok: false, error: "Recarga la página e inténtalo de nuevo." };
  if (!archivo || typeof archivo !== "object") return { ok: false, error: "Archivo no válido." };
  const v = validarArchivoRequisitos(archivo.campo, archivo.nombre, archivo.tamano, archivo.tipo);
  if (!v.ok) return v;
  if (!permitirFirma(`requisitos-web:${await ipDe()}`)) return { ok: false, error: ERROR_RAFAGA };
  const dia = diaDeCarpeta();
  const uso = await usoDiaRequisitos(dia);
  if (uso && !cabeEnElDia(uso, archivo.tamano)) return { ok: false, error: ERROR_CUPO_DIA };
  const ruta = construirRutaRequisitos(envioId, archivo.campo as CampoRequisito, archivo.nombre, crypto.randomUUID(), dia);
  const firmada = await firmarSubida(ruta);
  return firmada.ok ? { ok: true, ruta, url: firmada.url } : firmada;
}

type Leidos = { ok: true; archivos: ArchivoRequisito[] } | { ok: false; error: string };

/** Los archivos que dice el navegador: rutas de ESTE envío, dentro del tope y subidos de verdad. */
async function leerArchivos(envioId: string, crudo: unknown): Promise<Leidos> {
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
function negocioCorto(texto: string): string {
  const linea = texto.split("\n")[0].trim();
  return linea.length > 120 ? `${linea.slice(0, 117).trimEnd()}…` : linea;
}

type Unido = { ok: true; leadId: string; enExtra: boolean } | { ok: false };

/**
 * Une el envío al lead de dinkbit con ese teléfono; si no hay, lo crea. Dos
 * vueltas: si otro envío con el mismo teléfono se adelanta (duplicado), se
 * vuelve a buscar y se une a ese.
 */
async function unirAlLead(d: DatosRequisitos, requisitos: RequisitosWeb): Promise<Unido> {
  const marca = await getMarcaPorSlug(MARCA_DINKBIT_SLUG);
  if (!marca) {
    console.error("[requisitos-web] no existe la marca dinkbit");
    return { ok: false };
  }
  for (let intento = 0; intento < 2; intento++) {
    const existente: Lead | null = await buscarLeadWeb(marca.id, { telefono: d.telefono });
    if (existente) {
      const r = await mezclarExtraLead(existente.id, (extra) => extraConRequisitos(extra, requisitos));
      if (!r.ok && !("faltaColumna" in r)) return { ok: false };
      return { ok: true, leadId: existente.id, enExtra: r.ok };
    }
    const creado = await crearLeadWeb(marca.id, {
      negocio: negocioCorto(d.negocio),
      telefono: d.telefono,
      origen: "web",
      origen_detalle: ORIGEN_DETALLE_REQUISITOS,
      canal: "WhatsApp",
      campana: "Tu web gratis",
      extra: { requisitos_web: requisitos },
    });
    if (creado.ok) return { ok: true, leadId: creado.id, enExtra: true };
    if (creado.error === "duplicado") continue;
    if (!creado.faltaMigracion) return { ok: false };
    // Sin la RPC nueva (ni la columna extra): la RPC de siempre y los datos a la nota.
    const antiguo = await crearLeads({
      marcaId: marca.id,
      usuariaId: null,
      origen: "web",
      origenDetalle: ORIGEN_DETALLE_REQUISITOS,
      leads: [{ negocio: negocioCorto(d.negocio), tipo_negocio: null, contacto: "", telefono: d.telefono, email: "", ciudad: "", cif: "", web: "", excluido: false }],
    });
    if (!antiguo.ok) return { ok: false };
    break; // Se busca abajo: una sola vez, para no repetir el alta antigua.
  }
  const final = await buscarLeadWeb(marca.id, { telefono: d.telefono });
  if (!final) return { ok: false };
  const r = await mezclarExtraLead(final.id, (extra) => extraConRequisitos(extra, requisitos));
  if (!r.ok && !("faltaColumna" in r)) return { ok: false };
  return { ok: true, leadId: final.id, enExtra: r.ok };
}

/**
 * Guarda el formulario en el lead, apunta una nota en su historial y avisa a
 * Paula. Campo trampa o envío instantáneo: se descarta sin tocar nada.
 */
export async function enviarRequisitosAction(fd: FormData): Promise<ResultadoRequisitos> {
  const leido = leerRequisitos(Object.fromEntries(["negocio", "servicios", "telefono", "privacidad", "website", "formLoadedAt", "envioId"].map((k) => [k, fd.get(k) ?? ""])));
  if (!leido.ok) {
    if (leido.trampa) console.warn("[requisitos-web] envío descartado: campo trampa o demasiado rápido");
    return leido.campo ? { ok: false, error: leido.error, campo: leido.campo } : { ok: false, error: leido.error };
  }
  // Va después de validar: los envíos rotos ya se rechazan arriba.
  if (await esEnvioDeBot(fd)) return { ok: false, error: MENSAJE_BOT };
  if (!permitirEnvio(`requisitos-web:${await ipDe()}`)) return { ok: false, error: ERROR_RAFAGA };

  const d = leido.datos;
  const leidos = await leerArchivos(d.envioId, fd.get("archivos"));
  if (!leidos.ok) return leidos;

  const requisitos: RequisitosWeb = {
    negocio: d.negocio,
    servicios: d.servicios,
    telefono: d.telefono,
    archivos: leidos.archivos,
    enviado_en: new Date().toISOString(),
  };

  let unido: Unido;
  try {
    unido = await unirAlLead(d, requisitos);
  } catch (error) {
    console.error("[requisitos-web] fallo uniendo al lead", error);
    unido = { ok: false };
  }
  if (!unido.ok) return { ok: false, error: ERROR_GUARDAR };

  // La nota lleva siempre las rutas: es la copia que un envío nuevo no puede pisar.
  const nota = notaRequisitos(d, leidos.archivos);
  try {
    const r = await registrarActividad({ leadId: unido.leadId, usuariaId: null, tipo: "nota", nota });
    if (!r.ok) console.error("[requisitos-web] no se pudo apuntar la nota", unido.leadId, r.error);
  } catch (error) {
    console.error("[requisitos-web] no se pudo apuntar la nota", unido.leadId, error);
  }
  try {
    await enviarAvisoRequisitosWeb(unido.leadId, nota);
  } catch (error) {
    console.error("[requisitos-web] aviso por correo", error);
  }
  return { ok: true };
}
