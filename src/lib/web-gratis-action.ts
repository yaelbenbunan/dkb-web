"use server";

import { cookies, headers } from "next/headers";
import { esEnvioDeBot, MENSAJE_BOT } from "@/lib/antispam";
import { consentFromFormData } from "@/lib/consent";
import { sendLeadAutoresponder } from "@/lib/lead-autoresponder";
import { webGratisAutoresponder } from "@/lib/lead-emails";
import { sendMetaLead } from "@/lib/meta-capi";
import { notaRequisitos, type RequisitosWeb } from "@/lib/requisitos-web";
import { ipDe, leerArchivos, unirAlLead, type Unido } from "@/lib/requisitos-web-servidor";
import { actualizarLeadWeb, registrarActividad, type CambiosLeadWeb, type Lead } from "@/lib/ventas/db";
import { crearLimitador } from "@/lib/ventas/formulario-web";
import { WEB_GRATIS_CAMPANA, WEB_GRATIS_ORIGEN, leerSolicitud, type PasoId, type SolicitudWebGratis } from "@/lib/web-gratis";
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

/** Rellena lo que le falte al lead que ya estaba, sin pisar nada, y lo saca del archivo. */
async function completarExistente(lead: Lead, d: SolicitudWebGratis, consentimiento: boolean): Promise<void> {
  const seguros: CambiosLeadWeb = {};
  if (!lead.contacto) seguros.contacto = d.nombre;
  if (!lead.web && d.web) seguros.web = d.web;
  if (consentimiento && lead.consentimiento !== true) seguros.consentimiento = true;
  if (lead.archivado) seguros.archivado = false;
  const unicos: CambiosLeadWeb = {};
  if (!lead.email) unicos.email = d.email;
  if (!lead.telefono) unicos.telefono = d.telefono;
  // Aparte: el email o el teléfono pueden ser ya de otro lead (índices únicos).
  for (const cambios of [seguros, unicos]) {
    if (Object.keys(cambios).length === 0) continue;
    const r = await actualizarLeadWeb(lead.id, cambios);
    if (!r.ok) console.error("[web-gratis] no se pudo completar el lead", lead.id, r.error);
  }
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
  const { channel, campaign } = attribution(utmFromFormData(fd), { channel: "Meta", campaign: WEB_GRATIS_CAMPANA });
  const consentimiento = consentFromFormData(fd);
  const requisitos: RequisitosWeb = {
    negocio: [d.empresa, d.queHaces].filter(Boolean).join(" — "),
    servicios: d.servicios,
    telefono: d.telefono,
    archivos: archivos.archivos,
    enviado_en: new Date().toISOString(),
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
        ...(texto("utm_term") ? { adset_name: texto("utm_term") } : {}),
        ...(texto("utm_content") ? { ad_name: texto("utm_content") } : {}),
      },
    });
  } catch (error) {
    console.error("[web-gratis] fallo guardando el lead", error);
    unido = { ok: false };
  }
  if (!unido.ok) return { ok: false, error: "No hemos podido guardar tus datos. Vuelve a intentarlo en un momento." };
  const { leadId, existente } = unido;

  if (existente) await sinTumbar("no se pudo completar el lead", () => completarExistente(existente, d, consentimiento));

  const nota = [
    `${existente ? "Ha vuelto a llegar" : "Ha llegado"} desde la landing /web-gratis (${[channel, campaign].filter(Boolean).join(" · ")}).`,
    ...(existente?.archivado ? ["Estaba archivado: se recupera."] : []),
    `Nombre: ${d.nombre}`,
    `Email: ${d.email}`,
    ...d.detalles.map((x) => `${x.pregunta}: ${x.respuesta}`),
    notaRequisitos({ negocio: requisitos.negocio, servicios: d.servicios || "—", telefono: d.telefono }, archivos.archivos),
  ].join("\n");
  await sinTumbar("no se pudo apuntar la nota", async () => {
    const r = await registrarActividad({ leadId, usuariaId: null, tipo: "nota", nota });
    if (!r.ok) console.error("[web-gratis] no se pudo apuntar la nota", leadId, r.error);
  });
  await sinTumbar("aviso al equipo", () => enviarAvisoRequisitosWeb(leadId, nota));
  await sinTumbar("acuse de recibo", () =>
    sendLeadAutoresponder({ leadId, to: d.email, telefono: d.telefono, mail: webGratisAutoresponder({ name: d.nombre }) }),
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
