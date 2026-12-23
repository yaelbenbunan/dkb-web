"use server";

import { cookies, headers } from "next/headers";
import { esEnvioDeBot, MENSAJE_BOT } from "@/lib/antispam";
import { consentFromFormData } from "@/lib/consent";
import { sendLeadAutoresponder } from "@/lib/lead-autoresponder";
import { webGratisAutoresponder } from "@/lib/lead-emails";
import { sendMetaLead } from "@/lib/meta-capi";
import { notaRequisitos, type RequisitosWeb } from "@/lib/requisitos-web";
import { ipDe, leerArchivos, unirAlLead, type Unido } from "@/lib/requisitos-web-servidor";
import { actualizarLeadWeb, registrarActividad, type Lead } from "@/lib/ventas/db";
import { normalizarEmail } from "@/lib/ventas/dominio";
import { crearLimitador } from "@/lib/ventas/formulario-web";
import { nombreMeta } from "@/lib/ventas/nombres-meta";
import { WEB_GRATIS_CAMPANA, WEB_GRATIS_ORIGEN, leerSolicitud, type PasoId } from "@/lib/web-gratis";
import { attribution, utmFromFormData } from "@/lib/web-lead-origin";
import { enviarAvisoRequisitosWeb } from "@/lib/whatsapp/aviso-email";

/**
 * Envío del cuestionario de /web-gratis. El lead primero; el historial, los
 * correos y la conversión de Meta van después y ninguno puede tumbar el alta.
 * `Lead` solo se manda con el lead guardado: quien cae en un filtro no cuenta,
 * y así Meta busca gente que sí quiere hacer la web.
 */

export type ResultadoWebGratis = { ok: true } | { ok: false; error: string; campo?: string; paso?: PasoId };

const permitirEnvio = crearLimitador({ max: 5, ventanaMs: 10 * 60 * 1000 });
const CAMPOS = ["nombre", "empresa", "telefono", "email", "acepta", "website", "formLoadedAt", "envioId", "respuestas"];

async function sinTumbar(que: string, tarea: () => Promise<unknown>): Promise<void> {
  try {
    await tarea();
  } catch (error) {
    console.error(`[web-gratis] ${que}`, error);
  }
}

/**
 * Nadie ha comprobado que quien envía sea el dueño del teléfono o del email.
 * Por eso, en un lead que ya estaba, no se tocan sus datos de contacto, su web
 * ni su consentimiento: lo enviado va a la nota y al historial de envíos, y lo
 * pasa a la ficha una persona. Solo sale del archivo, para que el equipo lo vea
 * (como con el resto de leads que vuelven).
 */
async function recuperarDelArchivo(lead: Lead): Promise<void> {
  if (!lead.archivado) return;
  const r = await actualizarLeadWeb(lead.id, { archivado: false });
  if (!r.ok) console.error("[web-gratis] no se pudo recuperar el lead archivado", lead.id, r.error);
}

export async function enviarWebGratisAction(fd: FormData): Promise<ResultadoWebGratis> {
  const leido = leerSolicitud(Object.fromEntries(CAMPOS.map((k) => [k, fd.get(k) ?? ""])));
  if (!leido.ok) {
    if (leido.motivo === "trampa") console.warn("[web-gratis] envío descartado: campo trampa o demasiado rápido");
    return { ok: false, error: leido.error, ...(leido.campo ? { campo: leido.campo } : {}), ...(leido.paso ? { paso: leido.paso } : {}) };
  }
  if (await esEnvioDeBot(fd)) return { ok: false, error: MENSAJE_BOT };
  const ip = await ipDe();
  if (!permitirEnvio(`web-gratis:${ip}`)) return { ok: false, error: "Has hecho muchos envíos seguidos. Prueba en unos minutos." };

  const d = leido.datos;
  const archivos = d.admiteArchivos ? await leerArchivos(d.envioId, fd.get("archivos")) : { ok: true as const, archivos: [] };
  if (!archivos.ok) return { ok: false, error: archivos.error, paso: "imagen" };

  const texto = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v.trim().slice(0, 300) : "";
  };
  const { channel, campaign: campanaRecibida } = attribution(utmFromFormData(fd), { channel: "Meta", campaign: WEB_GRATIS_CAMPANA });
  const campaign = nombreMeta(campanaRecibida);
  const consentimiento = consentFromFormData(fd);
  const requisitos: RequisitosWeb = {
    negocio: [d.empresa, d.queHaces].filter(Boolean).join(" — "),
    servicios: d.servicios,
    telefono: d.telefono,
    archivos: archivos.archivos,
    enviado_en: new Date().toISOString(),
    origen: "web-gratis",
    detalles: d.detalles,
  };

  let unido: Unido;
  try {
    unido = await unirAlLead({
      telefono: d.telefono,
      email: d.email,
      requisitos,
      alta: {
        negocio: d.empresa,
        contacto: d.nombre,
        telefono: d.telefono,
        email: d.email,
        web: d.web,
        origen_detalle: WEB_GRATIS_ORIGEN,
        canal: channel,
        campana: campaign,
        consentimiento,
      },
      extra: {
        ...(d.redes ? { redes: d.redes } : {}),
        ...(texto("utm_term") ? { adset_name: nombreMeta(texto("utm_term")) } : {}),
        ...(texto("utm_content") ? { ad_name: nombreMeta(texto("utm_content")) } : {}),
      },
    });
  } catch (error) {
    console.error("[web-gratis] fallo guardando el lead", error);
    unido = { ok: false };
  }
  if (!unido.ok) return { ok: false, error: "No hemos podido guardar tus datos. Vuelve a intentarlo en un momento." };
  const { leadId, existente } = unido;

  if (existente) await sinTumbar("no se pudo recuperar el lead archivado", () => recuperarDelArchivo(existente));

  const nota = [
    `${existente ? "Ha vuelto a llegar" : "Ha llegado"} desde la landing /web-gratis (${[channel, campaign].filter(Boolean).join(" · ")}).`,
    ...(existente?.archivado ? ["Estaba archivado: se recupera."] : []),
    ...(existente ? ["Datos sin verificar: compruébalos antes de pasarlos a la ficha. La ficha conserva los suyos."] : []),
    `Nombre: ${d.nombre}`,
    `Email: ${d.email}`,
    `Acepta comunicaciones comerciales en ese email: ${consentimiento ? "sí" : "no"}`,
    ...d.detalles.map((x) => `${x.pregunta}: ${x.respuesta}`),
    notaRequisitos({ negocio: requisitos.negocio, servicios: d.servicios || "—", telefono: d.telefono }, archivos.archivos),
  ].join("\n");
  await sinTumbar("no se pudo apuntar la nota", async () => {
    const r = await registrarActividad({ leadId, usuariaId: null, tipo: "nota", nota });
    if (!r.ok) console.error("[web-gratis] no se pudo apuntar la nota", leadId, r.error);
  });
  await sinTumbar("aviso al equipo", () => enviarAvisoRequisitosWeb(leadId, nota));
  // Sin leadId si el correo va a otro email: su rebote no puede marcar el de la ficha.
  const esSuEmail = !existente || normalizarEmail(existente.email) === normalizarEmail(d.email);
  await sinTumbar("acuse de recibo", () =>
    sendLeadAutoresponder({ leadId: esSuEmail ? leadId : null, to: d.email, telefono: d.telefono, mail: webGratisAutoresponder({ name: d.nombre }) }),
  );

  const eventId = texto("eventId");
  if (eventId) {
    await sinTumbar("conversión de Meta", async () => {
      const [h, c] = [await headers(), await cookies()];
      await sendMetaLead({
        eventId,
        email: d.email,
        phone: d.telefono,
        sourceUrl: texto("pageUrl"),
        userAgent: h.get("user-agent"),
        clientIp: ip === "desconocida" ? null : ip,
        fbp: c.get("_fbp")?.value,
        fbc: c.get("_fbc")?.value,
      });
    });
  }
  return { ok: true };
}
