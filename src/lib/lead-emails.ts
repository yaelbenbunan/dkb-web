import type { BrandedEmailInput } from "./email-layout";
import { BRAND } from "./email-layout";
import { CONTACT_INFO } from "./contact-info";
import { formatEur, type Rama } from "./growth-calc";

/**
 * Textos de los acuses de recibo que se mandan al lead tras rellenar cada
 * formulario de la web.
 *
 * Están juntos a propósito: son variaciones del mismo mensaje ("te hemos
 * leído, esto es lo que pasa ahora") y tenerlos a la vista es la única forma
 * de que el tono no se desvíe entre formularios. La maquetación la pone
 * renderBrandedEmail(); aquí solo vive el copy.
 */

const CASOS_URL = `${BRAND.siteUrl}/casos-de-exito`;

/**
 * Atajo a WhatsApp para los formularios en los que la persona está esperando
 * que la llamemos: le damos una vía más rápida si no quiere esperar. No se
 * pone en los que ya han terminado un trámite, donde solo añadiría ruido.
 */
const WHATSAPP_CTA = {
  label: "Escríbenos por WhatsApp",
  url: CONTACT_INFO.socials.whatsapp,
} as const;

/**
 * Formulario rápido del Home (hero). Solo pide nombre, teléfono, email y
 * servicio, así que el correo no puede fingir que sabe lo que necesita esta
 * persona: da las gracias, promete contacto y ofrece WhatsApp por si tiene
 * prisa. Sin viñetas: no hay proceso que explicar todavía.
 */
export function homeHeroAutoresponder(input: {
  name?: string | null;
  service?: string | null;
}): BrandedEmailInput {
  return {
    subject: "Hemos recibido tu solicitud",
    eyebrow: "Solicitud",
    heading: "Gracias por tu interés",
    name: input.name,
    intro: input.service
      ? `gracias por tu interés en **${input.service}**. Nos pondremos en contacto contigo **en menos de 24 horas** para que nos cuentes con calma qué necesitas.`
      : "gracias por tu interés. Nos pondremos en contacto contigo **en menos de 24 horas** para que nos cuentes con calma qué necesitas.",
    preheader: "Te contactamos en menos de 24 horas.",
    cta: WHATSAPP_CTA,
  };
}

/**
 * Landing de web a 299€. No repite el precio en el cuerpo a propósito: quien
 * acaba de rellenar el formulario ya lo ha visto tres veces en la página, y
 * repetirlo en el correo de «gracias» suena a que se le quiere vender otra vez.
 * Lo que hace falta aquí es decirle cuándo le llamamos.
 */
export function web299Autoresponder(input: { name?: string | null }): BrandedEmailInput {
  return {
    subject: "Hemos recibido tus datos",
    eyebrow: "Solicitud",
    heading: "Gracias, te llamamos enseguida",
    name: input.name,
    intro:
      "hemos recibido tus datos. Te contactamos **en menos de 24 horas** para que nos cuentes qué necesitas y darte una fecha de entrega.",
    preheader: "Te contactamos en menos de 24 horas.",
    cta: WHATSAPP_CTA,
  };
}

/**
 * Landing «Hacemos tu web gratis» (/web-gratis). Repite qué es gratis y qué no:
 * que quede por escrito evita malentendidos cuando llegue el presupuesto.
 */
export function webGratisAutoresponder(input: { name?: string | null }): BrandedEmailInput {
  return {
    subject: "Nos ponemos con tu propuesta",
    eyebrow: "Tu web",
    heading: "¡Recibido!",
    name: input.name,
    intro:
      "ya tenemos tus respuestas. En **48-72 h laborables** te enseñamos la propuesta de tu página principal. Te escribimos por WhatsApp.",
    preheader: "Te enseñamos tu propuesta en 48-72 h laborables.",
    bulletsLabel: "Cómo funciona",
    bullets: [
      "La propuesta de diseño de tu página principal es gratis y sin compromiso.",
      "Si te gusta, te pasamos un presupuesto para hacer la web completa. Ese trabajo tiene coste.",
      "No empezamos nada más hasta que aceptes el presupuesto.",
    ],
  };
}

/** Formulario de la página de contacto. */
export function contactAutoresponder(input: { name?: string | null }): BrandedEmailInput {
  return {
    subject: "Gracias por escribirnos",
    eyebrow: "Contacto",
    heading: "Hemos recibido tu mensaje",
    name: input.name,
    intro:
      "gracias por escribirnos. Te responderemos **en menos de 24 horas** laborables. Si tienes prisa, escríbenos por WhatsApp y lo vemos al momento.",
    preheader: "Te responderemos en menos de 24 horas laborables.",
    cta: WHATSAPP_CTA,
  };
}

/**
 * Landing /kit-digital-2026 (lista de espera). Solo se manda a quien llega
 * directo: si el lead venía de Meta ya recibió el correo de "casi está" y
 * escribirle otra vez sería redundante.
 */
export function kitDigital2026Autoresponder(input: {
  name?: string | null;
}): BrandedEmailInput {
  return {
    subject: "Tu solicitud del Kit Digital está registrada",
    eyebrow: "Kit Digital",
    heading: "Solicitud registrada",
    name: input.name,
    intro:
      "ya tenemos todos tus datos. En cuanto se reactive la convocatoria del Kit Digital serás de los primeros en enterarte.",
    preheader: "Te avisamos en cuanto se abra la convocatoria.",
    bulletsLabel: "Qué pasa ahora",
    bullets: [
      // Nada de "revisamos tu perfil y qué ayudas te encajan": eso ocurre una vez
      // concedido el bono, no ahora, y prometerlo aquí adelanta un paso que no toca.
      "Te avisamos en cuanto se publique la convocatoria oficial.",
      "Nos encargamos de toda la tramitación por ti.",
    ],
    cta: { label: "Ver trabajos que hemos hecho", url: CASOS_URL },
  };
}

/**
 * Landing de Puesto Seguro (equipo + tramitación del bono del Kit Digital).
 * No es un lead de captación sino un alta: la persona ya tiene el bono y nos
 * ha encargado el trámite, así que el correo confirma recepción y le avisa de
 * que los pasos siguientes llegarán por email desde la plataforma.
 */
export function puestoSeguroAutoresponder(input: {
  name?: string | null;
}): BrandedEmailInput {
  return {
    subject: "Hemos recibido tu información",
    eyebrow: "Puesto Seguro",
    heading: "Hemos recibido tu información",
    name: input.name,
    intro:
      "gracias por confiar en nosotros. Ya tenemos todos tus datos y vamos a darte de alta en la plataforma para tramitar la solicitud de tu equipo.",
    preheader: "Te damos de alta en la plataforma y te escribimos con los pasos.",
    bulletsLabel: "Qué pasa ahora",
    bullets: [
      "Te damos de alta en la plataforma para solicitar tu Puesto Seguro.",
      "Recibirás un correo con los pasos a seguir. Estate pendiente de tu bandeja de entrada (revisa también la carpeta de spam).",
    ],
  };
}

/** Landing de captación de pago (Negocios locales). */
export function marketingLandingAutoresponder(input: {
  name?: string | null;
}): BrandedEmailInput {
  return {
    subject: "Hemos recibido tu solicitud de presupuesto",
    eyebrow: "Presupuesto",
    heading: "Gracias por tu interés",
    name: input.name,
    intro:
      "gracias por tu interés. Te llamaremos **en menos de 24 horas** laborables para conocer mejor tu negocio y qué necesitas. Con eso claro, te preparamos un presupuesto a tu medida y sin compromiso.",
    preheader: "Te llamamos para conocer tu negocio y prepararte un presupuesto.",
    cta: WHATSAPP_CTA,
  };
}

/**
 * Landing de web cerrada por nicho. Repite la franja horaria que eligió la
 * persona: es la prueba de que se ha leído lo que puso, y baja la ansiedad de
 * "¿me habrán hecho caso?" mientras espera la llamada.
 */
export function webExpressAutoresponder(input: {
  name?: string | null;
  timeSlot?: string | null;
}): BrandedEmailInput {
  return {
    subject: "Hemos recibido tu solicitud",
    eyebrow: "Tu web",
    heading: "Gracias por tu interés",
    name: input.name,
    intro: input.timeSlot
      ? `gracias por contar con nosotros. Te contactaremos **en menos de 24 horas** laborables, en la franja que nos has indicado (**${input.timeSlot}**).`
      : "gracias por contar con nosotros. Te contactaremos **en menos de 24 horas** laborables.",
    preheader: "Te contactamos en menos de 24 horas laborables.",
    bulletsLabel: "Qué pasa ahora",
    bullets: [
      "Hablamos 15 minutos para entender cómo trabajas y resolver tus dudas.",
      "Te enviamos un cuestionario guiado para recoger textos, fotos y estilo.",
      "Desde que tenemos todo el material, tu web está lista en 5 días laborables.",
    ],
    cta: WHATSAPP_CTA,
  };
}

/**
 * Growth: el acuse de recibo del lead.
 *
 * **Hay dos correos porque hay dos conversaciones distintas.**
 *
 * Quien viene de la calculadora ha contestado tres preguntas sobre su dinero y
 * espera el resultado: ese correo se lo da por escrito, y ahí está el valor.
 *
 * Quien viene del formulario de la portada solo ha dado nombre, teléfono,
 * correo y sector. El formulario pone las tres cifras en blanco para que el
 * resto del proceso funcione igual, y el cálculo lee ese vacío como «no
 * invierte» — así que el correo le decía «todavía no inviertes en publicidad»
 * a alguien a quien nunca se le preguntó. Afirmar sobre su negocio algo que no
 * nos ha dicho es la forma más rápida de que el primer correo suene a
 * automatismo.
 *
 * Por eso el origen viaja hasta aquí: **no contestar y no ser preguntado no
 * son lo mismo**, y el correo tiene que saber cuál de las dos es.
 */
export function growthAutoresponder(input: {
  name?: string | null;
  rama: Rama;
  costePorPaciente: number | null;
  origen?: "hero" | "calculadora";
}): BrandedEmailInput {
  // **A esta persona no le hemos preguntado nada de su negocio**, así que aquí
  // no se diagnostica: se confirma que ha llegado, se dice qué pasa ahora y se
  // le devuelve el motivo por el que escribió, que es querer llenar la agenda.
  if (input.origen === "hero") {
    return {
      subject: "Ya has dado el primer paso",
      eyebrow: "Solicitud recibida",
      heading: "Un paso más cerca de llenar tu agenda",
      name: input.name,
      intro:
        "gracias por escribirnos. Ya tenemos tus datos y te llamaremos en menos de 24 horas laborables para contarte cómo vamos a llenar tu agenda.",
      preheader: "Te llamamos en menos de 24 horas laborables.",
      // **Sin lista de pasos.** Enumerar aquí lo que va a pasar en la llamada
      // es contar la película antes de verla: esta persona ha dejado su
      // teléfono, no ha pedido un proceso. Lo único que necesita saber es que
      // ha llegado y cuándo le llamamos — y el botón, por si no quiere
      // esperar.
      cta: WHATSAPP_CTA,
      // Viene de la landing de Growth, clara y turquesa: el correo se viste
      // igual, o el salto de una cosa a la otra se nota.
      theme: "growth",
    };
  }

  const intro =
    input.rama === "A" && input.costePorPaciente !== null
      ? `según los datos que nos has dado, cada paciente nuevo te está costando alrededor de **${formatEur(input.costePorPaciente)}**. Es un cálculo con tus medias: lo que todavía no sabes es **qué campaña** te trae los pacientes que de verdad se quedan.`
      : input.rama === "B"
        ? "con los datos que tienes hoy, tu coste por paciente **no se puede calcular** — y eso es justo el hallazgo. No es un problema de tu publicidad, es que nadie está midiendo qué trae cada anuncio."
        : "todavía no inviertes en publicidad, así que no hay un coste por paciente que medir. Lo que sí se puede ver es cuántos pacientes estás dejando de captar.";

  return {
    subject: "Tu coste por paciente",
    eyebrow: "Diagnóstico",
    heading: "Esto es lo que sale",
    name: input.name,
    intro,
    preheader: "Te contamos qué hemos visto y qué haríamos.",
    bulletsLabel: "Lo que medimos contigo",
    // Solo lo que miden las campañas. Hasta el 25 de septiembre de 2026 decía
    // también cuántos acuden y cuánto facturan, que se medía con el sistema de
    // pacientes; Growth ya no lo incluye y el correo no puede prometerlo.
    bullets: [
      "Cuánto inviertes y cuántas solicitudes entran, por canal",
      "Qué te cuesta cada solicitud, campaña a campaña",
      "Qué anuncios funcionan y cuáles hay que cambiar",
    ],
    cta: WHATSAPP_CTA,
    theme: "growth",
  };
}
