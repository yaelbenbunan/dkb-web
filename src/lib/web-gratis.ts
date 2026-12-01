import { z } from "zod";
import { TIEMPO_MINIMO_MS, esIdEnvio, esTelefonoEspanol } from "./requisitos-web";

/**
 * Cuestionario de la landing «Hacemos tu web gratis» (/web-gratis). Las
 * preguntas cambian según lo que se contesta: con web, nos vale el enlace; sin
 * web pero con redes al día, los perfiles; sin nada, se pregunta lo necesario
 * para diseñar. Puro: lo usan la página (qué paso toca) y el servidor (qué se
 * guarda). Manda el servidor, que rehace el recorrido y descarta las
 * respuestas de las ramas por las que no se pasó.
 */

export const WEB_GRATIS_CAMPANA = "Tu web gratis";
export const WEB_GRATIS_ORIGEN = "web-gratis";

export const OPCIONES = {
  para_que: [
    { valor: "negocio", etiqueta: "Mi negocio" },
    { valor: "emprender", etiqueta: "Voy a emprender" },
    { valor: "personal", etiqueta: "Un proyecto personal" },
  ],
  tiene_web: [
    { valor: "si", etiqueta: "Sí, quiero mejorarla" },
    { valor: "no", etiqueta: "No, sería la primera" },
  ],
  mejorar: [
    { valor: "antigua", etiqueta: "Se ve antigua" },
    { valor: "no_contactan", etiqueta: "No me trae contactos" },
    { valor: "movil", etiqueta: "Va mal en el móvil" },
    { valor: "lenta", etiqueta: "Va lenta" },
    { valor: "editar", etiqueta: "No puedo cambiarla" },
  ],
  redes_al_dia: [
    { valor: "si", etiqueta: "Sí, están al día" },
    { valor: "no", etiqueta: "No tengo o están paradas" },
  ],
  estilo: [
    { valor: "moderno", etiqueta: "Moderno" },
    { valor: "elegante", etiqueta: "Elegante" },
    { valor: "cercano", etiqueta: "Cercano" },
    { valor: "atrevido", etiqueta: "Atrevido" },
    { valor: "recomendadme", etiqueta: "Lo que recomendéis" },
  ],
  objetivos: [
    { valor: "contactos", etiqueta: "Que me contacten" },
    { valor: "reservas", etiqueta: "Reservas o citas" },
    { valor: "vender", etiqueta: "Vender online" },
    { valor: "mostrar", etiqueta: "Enseñar mi trabajo" },
  ],
  cuando: [
    { valor: "ya", etiqueta: "Cuanto antes" },
    { valor: "1-3-meses", etiqueta: "En 1-3 meses" },
    { valor: "mirando", etiqueta: "Solo estoy mirando" },
  ],
  coste: [
    { valor: "si", etiqueta: "Entendido, seguimos adelante" },
    { valor: "no", etiqueta: "Prefiero dejarlo aquí" },
  ],
} as const;

export type CampoOpcion = keyof typeof OPCIONES;

export type PasoId =
  | "para_que"
  | "tiene_web"
  | "web"
  | "redes_al_dia"
  | "redes"
  | "negocio"
  | "imagen"
  | "objetivos"
  | "cuando"
  | "coste"
  | "contacto";

export const TITULOS: Record<PasoId, string> = {
  para_que: "¿Para qué es la web?",
  tiene_web: "¿Ya tienes web?",
  web: "¿Cuál es tu web?",
  redes_al_dia: "¿Tienes redes sociales al día?",
  redes: "¿Cuáles son tus redes?",
  negocio: "Cuéntanos qué haces",
  imagen: "¿Cómo te la imaginas?",
  objetivos: "¿Qué tiene que conseguir tu web?",
  cuando: "¿Para cuándo la quieres?",
  coste: "Te explicamos cómo funciona",
  contacto: "¿A quién se la enseñamos?",
};

export interface Respuestas {
  para_que: string;
  tiene_web: string;
  url_web: string;
  mejorar: string[];
  redes_al_dia: string;
  instagram: string;
  facebook: string;
  otra_red: string;
  que_haces: string;
  servicios: string;
  estilo: string;
  colores: string;
  objetivos: string[];
  cuando: string;
  coste: string;
}

export const RESPUESTAS_VACIAS: Respuestas = {
  para_que: "",
  tiene_web: "",
  url_web: "",
  mejorar: [],
  redes_al_dia: "",
  instagram: "",
  facebook: "",
  otra_red: "",
  que_haces: "",
  servicios: "",
  estilo: "",
  colores: "",
  objetivos: [],
  cuando: "",
  coste: "",
};

/** Los pasos que tocan con lo contestado hasta ahora, en orden. */
export function pasosPara(r: Pick<Respuestas, "tiene_web" | "redes_al_dia">): PasoId[] {
  const pasos: PasoId[] = ["para_que", "tiene_web"];
  if (r.tiene_web === "si") pasos.push("web");
  else if (r.tiene_web === "no") {
    pasos.push("redes_al_dia");
    if (r.redes_al_dia === "si") pasos.push("redes");
    else if (r.redes_al_dia === "no") pasos.push("negocio", "imagen");
  }
  pasos.push("objetivos", "cuando", "coste", "contacto");
  return pasos;
}

export type Descarte = "mirando" | "coste";

/** Los dos filtros. Quien cae en uno no crea lead ni cuenta como conversión. */
export function motivoDescarte(r: Pick<Respuestas, "cuando" | "coste">): Descarte | null {
  if (r.cuando === "mirando") return "mirando";
  if (r.coste === "no") return "coste";
  return null;
}

/** «minegocio.es» → «https://minegocio.es/». Solo http(s) y con dominio: acaba siendo un enlace en el panel. */
export function normalizarUrlWeb(texto: string): string | null {
  const t = texto.trim();
  if (!t || t.length > 300 || /\s/.test(t)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    if (!/^[^.]+(\.[^.]+)*\.[a-z0-9-]{2,}$/i.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function esOpcion(campo: CampoOpcion, valor: string): boolean {
  return OPCIONES[campo].some((o) => o.valor === valor);
}

function etiquetaDe(campo: CampoOpcion, valor: string): string {
  return OPCIONES[campo].find((o) => o.valor === valor)?.etiqueta ?? valor;
}

/** Qué falta en un paso, o null si se puede seguir. `contacto` lo valida `leerSolicitud`. */
export function errorDePaso(paso: PasoId, r: Respuestas): string | null {
  switch (paso) {
    case "para_que":
    case "tiene_web":
    case "redes_al_dia":
    case "cuando":
    case "coste":
      return esOpcion(paso, r[paso]) ? null : "Elige una opción.";
    case "web":
      return normalizarUrlWeb(r.url_web) ? null : "Escribe la dirección de tu web, por ejemplo minegocio.es.";
    case "redes":
      return [r.instagram, r.facebook, r.otra_red].some((v) => v.trim().length >= 2) ? null : "Escribe al menos una de tus redes.";
    case "negocio":
      if (r.que_haces.trim().length < 5) return "Cuéntanos a qué te dedicas y dónde.";
      return r.servicios.trim().length < 3 ? "Escribe tus servicios o productos principales." : null;
    case "imagen":
      return esOpcion("estilo", r.estilo) ? null : "Elige un estilo.";
    case "objetivos":
      return r.objetivos.some((o) => esOpcion("objetivos", o)) ? null : "Elige al menos una opción.";
    case "contacto":
      return null;
  }
}

const contacto = z.object({
  nombre: z.string().trim().min(2, "Escribe tu nombre.").max(120, "Máximo 120 caracteres."),
  empresa: z.string().trim().min(2, "Escribe el nombre de tu negocio o proyecto.").max(120, "Máximo 120 caracteres."),
  telefono: z.string().trim().min(1, "Escribe tu WhatsApp.").refine(esTelefonoEspanol, "Escribe un teléfono español válido (9 cifras)."),
  email: z.string().trim().max(200, "Revisa tu email.").pipe(z.email("Revisa tu email.")),
  acepta: z.literal("on", { message: "Tienes que aceptar las condiciones y la política de privacidad." }),
  envioId: z.string().refine(esIdEnvio, "Recarga la página e inténtalo de nuevo."),
});

export interface Detalle {
  pregunta: string;
  respuesta: string;
}

export interface SolicitudWebGratis {
  nombre: string;
  empresa: string;
  telefono: string;
  email: string;
  envioId: string;
  web: string | null;
  redes: string | null;
  /** Los textos que ya usaba la ficha (vacíos si no tocaba preguntarlos). */
  queHaces: string;
  servicios: string;
  /** Solo quien pasa por «imagen» puede mandar logo y fotos. */
  admiteArchivos: boolean;
  detalles: Detalle[];
}

export type LecturaWebGratis =
  | { ok: true; datos: SolicitudWebGratis }
  | { ok: false; error: string; motivo: "trampa" | "datos" | "descartado"; campo?: string; paso?: PasoId };

const ERROR_GENERICO = "Revisa los campos y vuelve a intentarlo.";
const MAX_TEXTO = 600;

/** Las respuestas llegan como JSON del navegador: se queda solo lo conocido y con tope. */
function leerRespuestas(crudo: unknown): Respuestas | null {
  let v: unknown;
  try {
    v = JSON.parse(typeof crudo === "string" ? crudo : "");
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const texto = (k: keyof Respuestas) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, MAX_TEXTO) : "");
  const lista = (k: "mejorar" | "objetivos") => (Array.isArray(o[k]) ? OPCIONES[k].map((x) => x.valor as string).filter((x) => (o[k] as unknown[]).includes(x)) : []);
  return {
    para_que: texto("para_que"),
    tiene_web: texto("tiene_web"),
    url_web: texto("url_web"),
    mejorar: lista("mejorar"),
    redes_al_dia: texto("redes_al_dia"),
    instagram: texto("instagram"),
    facebook: texto("facebook"),
    otra_red: texto("otra_red"),
    que_haces: texto("que_haces"),
    servicios: texto("servicios"),
    estilo: texto("estilo"),
    colores: texto("colores"),
    objetivos: lista("objetivos"),
    cuando: texto("cuando"),
    coste: texto("coste"),
  };
}

export function leerSolicitud(entrada: Record<string, unknown>, ahora: number = Date.now()): LecturaWebGratis {
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const cargado = Number(texto(entrada.formLoadedAt));
  if (texto(entrada.website).trim() !== "" || !texto(entrada.formLoadedAt) || !Number.isFinite(cargado) || ahora - cargado < TIEMPO_MINIMO_MS) {
    return { ok: false, error: ERROR_GENERICO, motivo: "trampa" };
  }
  const r = leerRespuestas(entrada.respuestas);
  if (!r) return { ok: false, error: ERROR_GENERICO, motivo: "datos" };
  if (motivoDescarte(r)) return { ok: false, error: "Esta propuesta es para quien quiere hacer su web ahora.", motivo: "descartado" };

  const pasos = pasosPara(r);
  for (const paso of pasos) {
    const error = errorDePaso(paso, r);
    if (error) return { ok: false, error, motivo: "datos", paso };
  }
  const c = contacto.safeParse(
    Object.fromEntries(["nombre", "empresa", "telefono", "email", "acepta", "envioId"].map((k) => [k, texto(entrada[k])])),
  );
  if (!c.success) {
    const primero = c.error.issues[0];
    return { ok: false, error: primero?.message ?? ERROR_GENERICO, motivo: "datos", campo: String(primero?.path[0] ?? ""), paso: "contacto" };
  }

  const pasa = (p: PasoId) => pasos.includes(p);
  const web = pasa("web") ? normalizarUrlWeb(r.url_web) : null;
  const redes = pasa("redes")
    ? [
        ["Instagram", r.instagram],
        ["Facebook", r.facebook],
        ["Otra", r.otra_red],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join(" · ")
    : null;

  const detalles: Detalle[] = [{ pregunta: "Para qué es", respuesta: etiquetaDe("para_que", r.para_que) }];
  const anadir = (pregunta: string, respuesta: string) => {
    if (respuesta) detalles.push({ pregunta, respuesta });
  };
  anadir("Web actual", web ?? "No tiene");
  if (pasa("web")) anadir("Qué mejoraría", r.mejorar.map((v) => etiquetaDe("mejorar", v)).join(", "));
  if (pasa("redes_al_dia")) anadir("Redes", redes ?? "No tiene o están paradas");
  if (pasa("imagen")) {
    anadir("Estilo", etiquetaDe("estilo", r.estilo));
    anadir("Colores", r.colores);
  }
  anadir("Qué tiene que conseguir", r.objetivos.map((v) => etiquetaDe("objetivos", v)).join(", "));
  anadir("Para cuándo", etiquetaDe("cuando", r.cuando));
  anadir("Sabe que terminar la web tiene coste", "Sí");

  const { acepta: _a, ...datos } = c.data;
  void _a;
  return {
    ok: true,
    datos: {
      ...datos,
      web,
      redes,
      queHaces: pasa("negocio") ? r.que_haces : "",
      servicios: pasa("negocio") ? r.servicios : "",
      admiteArchivos: pasa("imagen"),
      detalles,
    },
  };
}
