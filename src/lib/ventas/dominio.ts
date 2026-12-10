/**
 * Vocabulario del módulo de ventas B2B: fases del lead, resultados de llamada,
 * tipos de negocio, roles y orígenes, y las reglas que los relacionan. Módulo
 * puro (sin `server-only`): lo usan las pantallas y el servidor.
 *
 * Fases, resultados, tipos de actividad, roles y orígenes tienen además un
 * CHECK en la base de datos (docs/sql/2026-09-17-ventas-fase1.sql): si se
 * añade un valor aquí, hay que añadirlo también allí. Los tipos de negocio no
 * tienen CHECK, a propósito: se amplían sin migración.
 */

import { normalizeKey } from "../leads-csv";

export const FASES = [
  "nuevo",
  /** Solo el embudo «Web gratis»: el lead ha pedido cita; se le prepara la propuesta. */
  "cita_agendada",
  "contactado",
  "volver_a_llamar",
  /** Solo dinkbit: la propuesta de web está hecha y falta pedir cita para enseñarla. */
  "landing_lista",
  "interesado",
  /** Solo dinkbit: tras enseñarle la propuesta, el cliente la comenta desde un enlace con pines. */
  "revision_cliente",
  "muestras",
  /** El paso avanzado de dinkbit, que vende servicios: en vez de muestras, una propuesta. */
  "propuesta",
  "cliente",
  "perdido",
  "no_interesa",
  "ilocalizable",
  /** Nunca fue un lead válido: no es nuestro público. Se archiva y sale del
   *  embudo, a diferencia de `no_interesa`, que sí entendió y dijo que no. */
  "fuera_de_perfil",
  /** Solo el embudo «Web gratis»: descartado, con su motivo (extra.rechazo). */
  "rechazado",
] as const;
export type Fase = (typeof FASES)[number];

export const FASE_LABELS: Record<Fase, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  cita_agendada: "Cita agendada",
  landing_lista: "Propuesta lista",
  interesado: "Interesado",
  revision_cliente: "Presentación hecha",
  muestras: "Muestras enviadas",
  propuesta: "Propuesta enviada",
  cliente: "Cliente",
  volver_a_llamar: "Volver a llamar",
  fuera_de_perfil: "Fuera de perfil",
  perdido: "Perdido",
  no_interesa: "No le interesa",
  ilocalizable: "Ilocalizable",
  rechazado: "Rechazado",
};

export const FASE_COLORES: Record<Fase, { bg: string; text: string }> = {
  nuevo: { bg: "#e2e8f0", text: "#334155" },
  contactado: { bg: "#dbeafe", text: "#1e40af" },
  cita_agendada: { bg: "#e0f2fe", text: "#075985" },
  landing_lista: { bg: "#cffafe", text: "#155e75" },
  interesado: { bg: "#fef3c7", text: "#92400e" },
  revision_cliente: { bg: "#fce7f3", text: "#9d174d" },
  muestras: { bg: "#ede9fe", text: "#5b21b6" },
  propuesta: { bg: "#e0e7ff", text: "#3730a3" },
  cliente: { bg: "#dcfce7", text: "#166534" },
  volver_a_llamar: { bg: "#ffedd5", text: "#9a3412" },
  fuera_de_perfil: { bg: "#f1f5f9", text: "#64748b" },
  perdido: { bg: "#fee2e2", text: "#991b1b" },
  no_interesa: { bg: "#fee2e2", text: "#991b1b" },
  rechazado: { bg: "#fee2e2", text: "#991b1b" },
  ilocalizable: { bg: "#f1f5f9", text: "#64748b" },
};

/**
 * Fases en las que todavía se trabaja el lead: solo estas llevan seguimiento.
 * Es la unión de las de todas las marcas (ver `flujoDeMarca`), para lo que no
 * sabe de marca, como «Mi día».
 */
export const FASES_ACTIVAS: readonly Fase[] = [
  "nuevo",
  "cita_agendada",
  "contactado",
  "volver_a_llamar",
  "landing_lista",
  "interesado",
  "revision_cliente",
  "muestras",
  "propuesta",
];

export function esFaseActiva(fase: string): boolean {
  return (FASES_ACTIVAS as readonly string[]).includes(fase);
}

/**
 * Fases en las que el lead queda CERRADO y nadie tiene que llamarle. No es lo
 * mismo que «no activa»: `cliente` también está fuera del embudo, pero por
 * haber ganado, no por descarte.
 *
 * Lo usa el canal de WhatsApp para distinguir un camino del guion que se cierra
 * A PROPÓSITO (el lead pulsa «No me llaméis» y se registra el descarte) de uno
 * que se cierra sin más, que es un lead pagado del que nadie se entera.
 */
export const FASES_DESCARTE: readonly Fase[] = ["perdido", "no_interesa", "ilocalizable", "fuera_de_perfil", "rechazado"];

export function esFaseDescarte(fase: string | null | undefined): boolean {
  return typeof fase === "string" && (FASES_DESCARTE as readonly string[]).includes(fase);
}

export function esFase(v: unknown): v is Fase {
  return typeof v === "string" && (FASES as readonly string[]).includes(v);
}

/* Fases por marca ---------------------------------------------------------- */

export interface FlujoMarca {
  /** Fases que existen en la marca (las que se ofrecen en desplegables y filtros). */
  fases: readonly Fase[];
  /** Fases en las que se trabaja el lead (llevan seguimiento). */
  activas: readonly Fase[];
  /** Camino principal: el botón «→» y el menú «Mover a…». */
  camino: readonly Fase[];
  /** Fases por las que solo pasan algunos leads: se eligen a mano («Mover a…» o
   *  arrastrando) y «→» se las salta. `antesDe` es la fase del camino que les sigue. */
  opcionales: readonly { fase: Fase; antesDe: Fase }[];
  /** El paso entre «Interesado» y «Cliente». */
  pasoAvanzado: "muestras" | "propuesta";
  /** Si la marca envía muestras (tarea automática, botón y resultado «Pide muestras»). */
  conMuestras: boolean;
}

/**
 * dinkbit vende servicios: entre «Interesado» y «Cliente» hay una propuesta, no
 * unas muestras. Las marcas de producto (Hydrup, proveedores deportivos) sí
 * envían muestras. Vive en código, como `TIPOS_POR_MARCA`: con tres marcas no
 * compensa una tabla.
 */
export function flujoDeMarca(slug: string): FlujoMarca {
  if (slug === EMBUDO_WEB_GRATIS) {
    const activas: Fase[] = ["nuevo", "cita_agendada", "landing_lista", "revision_cliente", "propuesta"];
    return { fases: [...activas, "cliente", "rechazado"], activas, camino: [...activas, "cliente"], opcionales: [], pasoAvanzado: "propuesta", conMuestras: false };
  }
  const paso = slug === MARCA_DINKBIT_SLUG ? "propuesta" : "muestras";
  const opcionales: { fase: Fase; antesDe: Fase }[] = [];
  // Cada opcional va justo antes de la fase del camino que le sigue.
  const base: Fase[] = ["nuevo", "contactado", "volver_a_llamar", "interesado", paso];
  const activas: Fase[] = base.flatMap((f) => [...opcionales.filter((o) => o.antesDe === f).map((o) => o.fase), f]);
  return {
    // «Rechazado» es solo del embudo «Web gratis».
    fases: [...activas, "cliente", ...FASES_DESCARTE.filter((f) => f !== "rechazado")],
    activas,
    camino: ["nuevo", "contactado", "interesado", paso, "cliente"],
    opcionales,
    pasoAvanzado: paso,
    conMuestras: paso === "muestras",
  };
}

/* Embudo «Web gratis» ----------------------------------------------------- */

/**
 * Los leads de la campaña «Web gratis» (dinkbit.es/web-gratis) tienen su propio
 * embudo y su propio tablero dentro de dinkbit. Se usa como clave de flujo en
 * lugar del slug de la marca (ver `flujoDeMarca` y `claveFlujo`).
 */
export const EMBUDO_WEB_GRATIS = "dinkbit/web-gratis";

/** En «Web gratis», «propuesta» es el presupuesto que se manda tras la presentación. */
const ETIQUETAS_WEB_GRATIS: Partial<Record<Fase, string>> = { propuesta: "Presupuesto enviado" };

/**
 * En «Web gratis», Presupuesto enviado (los datos del presupuesto), Cliente (la
 * facturación) y Rechazado (el motivo) solo se eligen desde su formulario de la ficha.
 */
export function conFormulario(fase: Fase, flujo: string): boolean {
  return flujo === EMBUDO_WEB_GRATIS && (fase === "propuesta" || fase === "cliente" || fase === "rechazado");
}

/** Nombre de la fase en el flujo del lead (`claveFlujo`). */
export function etiquetaFase(fase: Fase, flujo?: string | null): string {
  return (flujo === EMBUDO_WEB_GRATIS ? ETIQUETAS_WEB_GRATIS[fase] : undefined) ?? FASE_LABELS[fase];
}

/** Si el lead viene de dinkbit.es/web-gratis (no de /tu-web-gratis, la campaña de WhatsApp). */
export function esLeadWebGratis(lead: { origen_detalle?: string | null; extra?: Record<string, unknown> | null }): boolean {
  if (lead.origen_detalle === "web-gratis") return true;
  const req = lead.extra?.requisitos_web;
  return !!req && typeof req === "object" && (req as Record<string, unknown>).origen === "web-gratis";
}

/** La clave de flujo de un lead: el embudo «Web gratis» si es de dinkbit y de esa campaña; si no, el slug. */
export function claveFlujo(slug: string, lead: { origen_detalle?: string | null; extra?: Record<string, unknown> | null }): string {
  return slug === MARCA_DINKBIT_SLUG && esLeadWebGratis(lead) ? EMBUDO_WEB_GRATIS : slug;
}

/* Correspondencias del /panel viejo (migración y altas de la web) ---------- */

export const ETIQUETA_KIT_DIGITAL = "kit-digital";

/** Estado de `imagina_leads.status` → fase de ventas. Copiada en
 *  docs/sql/2026-10-15-crm-unificacion-datos.sql: si cambia aquí, cambia allí. */
export const ESTADO_PANEL_A_FASE: Record<string, Fase> = {
  nuevo: "nuevo",
  contactado: "contactado",
  seguimiento: "volver_a_llamar",
  "kit-digital": "interesado",
  propuesta: "propuesta",
  ganado: "cliente",
  "cliente-kit-digital": "cliente",
  perdido: "perdido",
  ilocalizable: "ilocalizable",
};

export function faseDesdeEstadoPanel(estado: string | null | undefined): Fase {
  return (estado && ESTADO_PANEL_A_FASE[estado]) || "nuevo";
}

/** `imagina_leads.account_manager` → email de su usuario en ventas. Copiada en el SQL de datos. */
export const RESPONSABLES_PANEL: Record<string, string> = {
  yael: "yael.benbunan@dinkbit.com",
  "paula g": "paula.garcia@dinkbit.com",
  "paula l": "paula.lopez@dinkbit.com",
  alicia: "alicia.ruiz@dinkbit.com",
};

export function emailDeResponsablePanel(texto: string | null | undefined): string | null {
  const clave = (texto ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return RESPONSABLES_PANEL[clave] ?? null;
}

export const RESULTADOS_LLAMADA = [
  "no_contesta",
  "volver_a_llamar",
  "interesado",
  "pide_muestras",
  "no_interesa",
  /** Se le localizó y se le explicó, pero no busca lo que ofrecemos. Distinto
   *  de `no_interesa`, que sí lo entendió y dijo que no: este nunca fue un lead
   *  válido, y por eso sale del embudo en vez de contar como oportunidad
   *  perdida. Existía como fase desde el 24-09 pero solo se podía poner desde
   *  el desplegable de la ficha; el momento en que se descubre es al teléfono. */
  "fuera_de_perfil",
  "numero_erroneo",
] as const;
export type ResultadoLlamada = (typeof RESULTADOS_LLAMADA)[number];

export const RESULTADO_LABELS: Record<ResultadoLlamada, string> = {
  no_contesta: "No contesta",
  volver_a_llamar: "Volver a llamar",
  interesado: "Interesado",
  pide_muestras: "Pide muestras",
  no_interesa: "No le interesa",
  fuera_de_perfil: "No busca lo que ofrecemos",
  numero_erroneo: "Número erróneo",
};

export const TIPOS_ACTIVIDAD = [
  "llamada",
  "nota",
  "cambio_fase",
  "muestras_enviadas",
  "pedido_vinculado",
  "lead_creado",
] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number];

export const TIPOS_NEGOCIO = [
  "clinica_dental",
  "psicologia",
  "estetica",
  "gimnasio",
  "box_crossfit",
  "club_deportivo",
  "estudio",
  "fisioterapia",
  "farmacia",
  "tienda_deporte",
  "herbolario",
  "empresa",
  "otro",
] as const;
export type TipoNegocio = (typeof TIPOS_NEGOCIO)[number];

export const TIPO_NEGOCIO_LABELS: Record<TipoNegocio, string> = {
  clinica_dental: "Clínica dental",
  psicologia: "Psicología",
  estetica: "Centro de estética",
  gimnasio: "Gimnasio / centro fitness",
  box_crossfit: "Box / CrossFit",
  club_deportivo: "Club de pádel / tenis / raqueta",
  estudio: "Estudio (yoga, pilates, boxeo)",
  fisioterapia: "Fisioterapia",
  farmacia: "Farmacia / parafarmacia",
  tienda_deporte: "Tienda de deporte",
  herbolario: "Herbolario",
  empresa: "Empresa",
  otro: "Otro",
};

/**
 * Tipos que se ofrecen al crear un lead, por marca.
 *
 * El catálogo `TIPOS_NEGOCIO` es común —la validación acepta cualquiera de
 * ellos y las etiquetas los cubren todos—, pero ofrecerlos todos en el
 * formulario no tiene sentido: a la marca de captación de clínicas no se le
 * pregunta si el lead es un herbolario. Una marca sin lista propia recibe el
 * catálogo entero, que es el comportamiento de siempre.
 *
 * Vive en código y no en la fila de la marca porque hoy son dos marcas. Cuando
 * sean muchas, esto quiere ser una columna configurable desde el panel.
 */
const TIPOS_POR_MARCA: Record<string, readonly TipoNegocio[]> = {
  // Los sectores de Growth (`growth-sectores.ts`).
  dinkbit: ["clinica_dental", "psicologia", "estetica", "fisioterapia", "otro"],
  // Primero las cuatro opciones del formulario «B2B - genérico» de Meta, en su
  // orden; después los otros puntos de venta que se trabajan por lista.
  hydrup: ["gimnasio", "box_crossfit", "club_deportivo", "estudio", "fisioterapia", "farmacia", "tienda_deporte", "herbolario", "otro"],
};

/**
 * `actual` es el tipo que ya tiene el lead que se está editando: si su marca
 * no lo ofrece (un lead antiguo, o uno importado), se añade a la lista. Sin
 * eso el desplegable lo enseñaría como «—» y guardar la ficha lo borraría.
 */
export function tiposNegocioDeMarca(slug: string, actual?: TipoNegocio | null): readonly TipoNegocio[] {
  const tipos = TIPOS_POR_MARCA[slug] ?? TIPOS_NEGOCIO;
  return actual && !tipos.includes(actual) ? [...tipos, actual] : tipos;
}

/** `agente`: atiende el WhatsApp de una marca y nada más (p. ej. el revisor de Meta). */
export const ROLES = ["admin", "comercial", "cliente", "agente"] as const;
export type Rol = (typeof ROLES)[number];
export const ROL_LABELS: Record<Rol, string> = { admin: "Admin", comercial: "Comercial", cliente: "Cliente", agente: "Agente (solo conversaciones)" };

/** `web`: formularios de dinkbit.es (antes iban al /panel viejo). */
export const ORIGENES = ["lista", "anuncio", "manual", "web", "whatsapp"] as const;
export type Origen = (typeof ORIGENES)[number];
export const ORIGEN_LABELS: Record<Origen, string> = {
  lista: "Lista",
  anuncio: "Anuncio",
  manual: "Alta manual",
  web: "Web",
  whatsapp: "WhatsApp",
};

export const ESTADOS_MARCA = ["activa", "pausada", "finalizada"] as const;
export type EstadoMarca = (typeof ESTADOS_MARCA)[number];

/** Slug de la marca de los leads de WhatsApp (anuncios CTWA). Es la única
 *  marca con botón «Pasar al embudo»: promociona un lead al CRM principal con
 *  `channel: "WhatsApp"`, así que no tiene sentido para leads de otras marcas
 *  del módulo de ventas. */
export const MARCA_DINKBIT_SLUG = "dinkbit";

/* -------------------------------------------------------------------------- */
/* Reglas de llamada                                                          */
/* -------------------------------------------------------------------------- */

const RANGO_ACTIVO: Record<string, number> = {
  nuevo: 0,
  cita_agendada: 2,
  contactado: 1,
  volver_a_llamar: 1,
  landing_lista: 1,
  interesado: 2,
  revision_cliente: 2,
  muestras: 3,
  propuesta: 3,
};

const DESTINO_LLAMADA: Record<ResultadoLlamada, Fase> = {
  no_contesta: "contactado",
  volver_a_llamar: "volver_a_llamar",
  interesado: "interesado",
  pide_muestras: "interesado",
  no_interesa: "no_interesa",
  fuera_de_perfil: "fuera_de_perfil",
  numero_erroneo: "ilocalizable",
};

/**
 * Fase en la que queda un lead tras una llamada. Dentro de las fases activas
 * solo se avanza (una llamada rutinaria no devuelve a «contactado» a quien ya
 * tiene muestras); los resultados negativos cierran el lead; un lead cerrado
 * que vuelve a interesarse se reactiva; un cliente no cambia por una llamada.
 * La fase «muestras» no la pone una llamada: la marca el botón Muestras enviadas.
 */
export function faseTrasLlamada(actual: Fase, resultado: ResultadoLlamada): Fase {
  if (actual === "cliente") return "cliente";
  const destino = DESTINO_LLAMADA[resultado];
  // «Volver a llamar» es un estado lateral, no un paso del embudo: gana
  // también sobre fases más avanzadas, para que el lead aparezca en su columna
  // pendiente de llamar. Sacarlo de ahí lo decide la comercial a mano.
  if (destino === "volver_a_llamar") return destino;
  if (!esFaseActiva(destino)) return destino;
  if (!esFaseActiva(actual)) return destino;
  return RANGO_ACTIVO[destino] > RANGO_ACTIVO[actual] ? destino : actual;
}

/**
 * Fase en la que queda un lead cuando OTRA aplicación (p. ej. colabs de
 * VitaPets) avisa de un paso. `null`: no se toca. Dentro del embudo solo se
 * avanza; «volver a llamar» es lateral, como en `faseTrasLlamada`; cliente y
 * descartes se aplican siempre, pero un cliente no se mueve; y un lead cerrado
 * solo se reabre si se interesa o se hace cliente.
 */
export function faseDesdeOtraApp(actual: Fase, destino: Fase): Fase | null {
  if (actual === destino || actual === "cliente") return null;
  if (!esFaseActiva(actual)) return destino === "interesado" || destino === "cliente" || !esFaseActiva(destino) ? destino : null;
  if (destino === "volver_a_llamar" || !esFaseActiva(destino)) return destino;
  return RANGO_ACTIVO[destino] > RANGO_ACTIVO[actual] ? destino : null;
}

/** Un resultado que cierra el lead no deja seguimiento pendiente. */
export function seguimientoTrasLlamada(
  resultado: ResultadoLlamada,
  fecha: string | null,
): string | null {
  return CIERRAN_EL_LEAD.includes(resultado) ? null : fecha;
}

/** Resultados tras los que no queda nada que hacer con el lead, así que tampoco
 *  puede quedarle un seguimiento pendiente: seguiría saliendo en la lista de
 *  llamadas del día, que es justo de lo que se le quería sacar. */
const CIERRAN_EL_LEAD: readonly ResultadoLlamada[] = [
  "no_interesa",
  "fuera_de_perfil",
  "numero_erroneo",
];

/* -------------------------------------------------------------------------- */
/* Normalización (idéntica a las columnas *_norm de la base de datos)         */
/* -------------------------------------------------------------------------- */

export function normalizarEmail(raw?: string | null): string | null {
  const email = (raw ?? "").trim().toLowerCase();
  return email || null;
}

/** Últimos 9 dígitos: «+34 600 11 22 33» y «600112233» son el mismo teléfono.
 *  Con menos de 6 dígitos no es un teléfono, es ruido. */
export function normalizarTelefono(raw?: string | null): string | null {
  const digitos = (raw ?? "").replace(/\D/g, "");
  return digitos.length >= 6 ? digitos.slice(-9) : null;
}

export function normalizarCif(raw?: string | null): string | null {
  const cif = (raw ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return cif || null;
}

const SINONIMOS_TIPO: Record<string, TipoNegocio> = {
  gym: "gimnasio",
  gimnasios: "gimnasio",
  crossfit: "box_crossfit",
  box: "box_crossfit",
  club: "club_deportivo",
  fisio: "fisioterapia",
  fisioterapeuta: "fisioterapia",
  farmacia: "farmacia",
  parafarmacia: "farmacia",
  tiendadedeportes: "tienda_deporte",
  tienda: "tienda_deporte",
  herboristeria: "herbolario",
  dental: "clinica_dental",
  dentista: "clinica_dental",
  odontologia: "clinica_dental",
  psicologo: "psicologia",
  psicologa: "psicologia",
  estudio: "estudio",
};

/**
 * Para lo que no es una etiqueta exacta: la respuesta de un formulario de
 * Meta llega con el texto entero de la opción («gimnasio/centro_fitness»,
 * «estudio_(yoga,_pilates,_boxeo,_etc.)»), y ese texto lo redacta quien monta
 * el formulario. Se mira por lo que CONTIENE la clave ya normalizada (sin
 * tildes, espacios ni signos), en orden: «crossfit» va antes que «gimnasio»
 * para que un «gimnasio de crossfit» caiga en el box.
 */
const TIPO_POR_FRAGMENTO: ReadonlyArray<[string, TipoNegocio]> = [
  ["crossfit", "box_crossfit"],
  ["funcional", "box_crossfit"],
  ["padel", "club_deportivo"],
  ["tenis", "club_deportivo"],
  ["raqueta", "club_deportivo"],
  ["clubdeportivo", "club_deportivo"],
  ["yoga", "estudio"],
  ["pilates", "estudio"],
  ["estudio", "estudio"],
  ["gimnasio", "gimnasio"],
  ["fitness", "gimnasio"],
  ["dental", "clinica_dental"],
  ["dentista", "clinica_dental"],
  ["psicolog", "psicologia"],
  ["fisio", "fisioterapia"],
  ["estetica", "estetica"],
  ["farmacia", "farmacia"],
  ["herbol", "herbolario"],
];

const ALIAS_TIPO: Record<string, TipoNegocio> = (() => {
  const mapa: Record<string, TipoNegocio> = { ...SINONIMOS_TIPO };
  for (const tipo of TIPOS_NEGOCIO) {
    mapa[normalizeKey(tipo)] = tipo;
    mapa[normalizeKey(TIPO_NEGOCIO_LABELS[tipo])] = tipo;
  }
  return mapa;
})();

export function parseTipoNegocio(raw: string): TipoNegocio | null {
  const clave = normalizeKey(raw);
  if (!clave) return null;
  return ALIAS_TIPO[clave] ?? TIPO_POR_FRAGMENTO.find(([fragmento]) => clave.includes(fragmento))?.[1] ?? null;
}

export function slugify(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
