"use server";

import { firmarSubida } from "@/lib/altas/db";
import { esEnvioDeBot, MENSAJE_BOT } from "@/lib/antispam";
import {
  ERROR_CUPO_DIA,
  MAX_FIRMAS_POR_IP,
  cabeEnElDia,
  diaDeCarpeta,
  ORIGEN_DETALLE_REQUISITOS,
  construirRutaRequisitos,
  esIdEnvio,
  leerRequisitos,
  notaRequisitos,
  validarArchivoRequisitos,
  type CampoRequisito,
  type RequisitosWeb,
} from "@/lib/requisitos-web";
import { usoDiaRequisitos } from "@/lib/requisitos-web-db";
import { ipDe, leerArchivos, negocioCorto, unirAlLead, type Unido } from "@/lib/requisitos-web-servidor";
import { registrarActividad } from "@/lib/ventas/db";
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
const permitirFirma = crearLimitador({ max: MAX_FIRMAS_POR_IP, ventanaMs: 10 * 60 * 1000 });
const permitirEnvio = crearLimitador({ max: 5, ventanaMs: 10 * 60 * 1000 });

const ERROR_RAFAGA = "Has hecho muchos envíos seguidos. Prueba en unos minutos o escríbenos por WhatsApp.";
const ERROR_GUARDAR = "No hemos podido guardar tus datos. Vuelve a intentarlo o escríbenos por WhatsApp.";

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
    origen: "tu-web-gratis",
  };

  let unido: Unido;
  try {
    unido = await unirAlLead({
      telefono: d.telefono,
      requisitos,
      alta: {
        negocio: negocioCorto(d.negocio),
        telefono: d.telefono,
        origen_detalle: ORIGEN_DETALLE_REQUISITOS,
        canal: "WhatsApp",
        campana: "Tu web gratis",
      },
    });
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
