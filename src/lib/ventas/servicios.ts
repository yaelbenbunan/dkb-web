import "server-only";
import type { CsvRowError } from "../leads-csv";
import { secretMatches } from "../webhook-auth";
import { leadDesdeAnuncio, type ExtrasLead } from "./anuncios";
import { notaFormulario } from "./formulario-web";
import {
  actualizarDatosLead,
  actualizarExtrasLead,
  actualizarAtribucionLead,
  actualizarLeadWeb,
  actualizarSecuencia,
  buscarLeadPorContacto,
  crearLeads,
  crearSecuencia,
  getLead,
  getMarcaPorSlug,
  getSecuencia,
  listContactosLeads,
  listExclusiones,
  listSecuencias,
  registrarActividad,
  registrarImportacion,
  type Escritura,
  type Lead,
  type Marca,
  type Usuaria,
} from "./db";
import { conFicha, trasCambioDeFase, type EscrituraConFicha } from "./fichas";
import { esFase, faseDesdeOtraApp, flujoDeMarca, faseTrasLlamada, seguimientoTrasLlamada, type Fase } from "./dominio";
import { clasificarLeads, parseVentasLeadsCsv, type LeadNuevo } from "./leads-csv";
import type { ResultadoAccion } from "./resultado";
import { parsearSecuencia, validarSecuencia } from "./secuencias";
import type { CambioFase, Llamada, NotaSeguimiento } from "./validacion";

const CAMPANA_FORMULARIO_WEB = "landing-b2b";

export type ResultadoImportacion =
  | { ok: true; creados: number; duplicados: number; excluidos: number }
  | { ok: false; error: string; errores: { line: number; message: string }[] };

export interface PreviaImportacion {
  validas: number;
  errores: CsvRowError[];
  avisos: CsvRowError[];
  /** Nombres de negocio que ya están como lead de la marca (o repetidos en el fichero). */
  duplicados: string[];
  /** Nombres de negocio que están en la lista de exclusión de la marca. */
  excluidos: string[];
  cabecerasDesconocidas: string[];
}

/**
 * Previsualización de una lista antes de importarla: la misma lectura y
 * clasificación que la importación, pero sin guardar nada.
 */
export async function previsualizarImportacion(input: { marca: Marca; csv: string }): Promise<PreviaImportacion> {
  const parsed = parseVentasLeadsCsv(input.csv);
  const [existentes, exclusiones] = await Promise.all([listContactosLeads(input.marca.id), listExclusiones(input.marca.id)]);
  const clasificacion = clasificarLeads(parsed.filas, existentes, exclusiones);
  return {
    validas: parsed.filas.length,
    errores: parsed.errores,
    avisos: parsed.avisos,
    duplicados: clasificacion.duplicados.map((l) => l.negocio),
    excluidos: clasificacion.excluidos.map((l) => l.negocio),
    cabecerasDesconocidas: parsed.cabecerasDesconocidas,
  };
}

/**
 * Importa una lista de prospección. Todo o nada: con una sola fila errónea no
 * se guarda ninguna (se corrige el fichero y se vuelve a subir). Duplicados y
 * excluidos no se importan: un excluido ya es cliente de la marca.
 */
export async function importarLeadsCsv(input: {
  marca: Marca;
  usuaria: Usuaria;
  csv: string;
  nombreFichero: string;
  nombreLista: string;
}): Promise<ResultadoImportacion> {
  const nombreLista = input.nombreLista.trim();
  if (!nombreLista) {
    return { ok: false, error: "Ponle nombre a la lista (por ejemplo «Gimnasios Madrid septiembre»).", errores: [] };
  }

  const parsed = parseVentasLeadsCsv(input.csv);
  if (parsed.errores.length > 0) {
    return { ok: false, error: "El fichero tiene filas con errores. Corrígelas y vuelve a subirlo: no se ha guardado nada.", errores: parsed.errores };
  }
  if (parsed.filas.length === 0) {
    return { ok: false, error: "No hay ninguna fila que importar.", errores: [] };
  }

  const [existentes, exclusiones] = await Promise.all([listContactosLeads(input.marca.id), listExclusiones(input.marca.id)]);
  const clasificacion = clasificarLeads(parsed.filas, existentes, exclusiones);

  let creados = 0;
  if (clasificacion.nuevos.length > 0) {
    const res = await crearLeads({
      marcaId: input.marca.id,
      usuariaId: input.usuaria.id,
      origen: "lista",
      origenDetalle: nombreLista,
      leads: clasificacion.nuevos.map((l) => ({ ...l, excluido: false })),
    });
    if (!res.ok) {
      return { ok: false, error: "No se pudo guardar la importación. No se ha guardado ninguna fila.", errores: [] };
    }
    creados = res.creados;
  }

  // Lo que la base saltó por un duplicado que apareció entre la lectura y el insert.
  const duplicados = clasificacion.duplicados.length + (clasificacion.nuevos.length - creados);
  await registrarImportacion({
    marca_id: input.marca.id,
    tipo: "leads",
    nombre_fichero: input.nombreFichero,
    filas_totales: parsed.filas.length,
    filas_guardadas: creados,
    resumen: { lista: nombreLista, duplicados, excluidos: clasificacion.excluidos.length },
    usuaria_id: input.usuaria.id,
  });

  return { ok: true, creados, duplicados, excluidos: clasificacion.excluidos.length };
}

/**
 * Comprobación previa del webhook, antes de leer el cuerpo: la marca existe y
 * el secreto coincide. Marca desconocida y secreto incorrecto dan lo mismo.
 */
export async function autenticarWebhook(slug: string, secreto: string | null): Promise<boolean> {
  const marca = await getMarcaPorSlug(slug);
  return Boolean(marca && secretMatches(secreto, marca.webhook_secret));
}

/**
 * Lo que un lead repetido trae y a la ficha le faltaba: tipo de negocio,
 * contacto, teléfono, email, ciudad, CIF o web. Solo RELLENA huecos; nunca
 * pisa un dato que ya estaba, que pudo haberlo corregido una persona. El
 * nombre del negocio no se toca nunca. `null` si no hay nada que añadir.
 */
function completarDatos(existente: Lead, nuevo: LeadNuevo): LeadNuevo | null {
  const rellenar = (actual: string | null, llega: string) => actual || llega;
  const completo: LeadNuevo = {
    negocio: existente.negocio,
    tipo_negocio: existente.tipo_negocio ?? nuevo.tipo_negocio,
    contacto: rellenar(existente.contacto, nuevo.contacto),
    telefono: rellenar(existente.telefono, nuevo.telefono),
    email: rellenar(existente.email, nuevo.email),
    ciudad: rellenar(existente.ciudad, nuevo.ciudad),
    cif: rellenar(existente.cif, nuevo.cif),
    web: rellenar(existente.web, nuevo.web),
  };
  const cambia =
    completo.tipo_negocio !== existente.tipo_negocio ||
    (["contacto", "telefono", "email", "ciudad", "cif", "web"] as const).some((campo) => completo[campo] !== (existente[campo] ?? ""));
  return cambia ? completo : null;
}

/**
 * Webhook de anuncios. Marca desconocida y secreto incorrecto responden igual
 * (401), para no revelar qué marcas existen. Un lead repetido no se duplica:
 * se apunta en su historial que ha vuelto a llegar y se rellena lo que a su
 * ficha le faltaba (`completarDatos`). Un cliente previo se
 * guarda marcado como excluido, para que se vea que ha pedido información.
 */
/**
 * Socios y cargo que llegan con el lead. Como `completarDatos`, solo RELLENA
 * huecos: no pisa lo que ya hubiera en la ficha. Nunca lanza ni tumba la
 * respuesta del webhook: el lead ya está guardado cuando se llama.
 */
async function guardarExtras(leadId: string, actuales: { socios?: string | null; cargo?: string | null }, extras: ExtrasLead | undefined) {
  if (!extras) return;
  const nuevos: { socios?: string; cargo?: string } = {};
  if (extras.socios && !actuales.socios) nuevos.socios = extras.socios;
  if (extras.cargo && !actuales.cargo) nuevos.cargo = extras.cargo;
  if (Object.keys(nuevos).length === 0) return;
  try {
    const res = await actualizarExtrasLead(leadId, nuevos);
    if (!res.ok) console.error("guardarLeadEntrante: no se pudieron guardar socios y cargo:", res.error);
  } catch (error) {
    console.error("guardarLeadEntrante: no se pudieron guardar socios y cargo", error);
  }
}

/**
 * Canal, campaña, conjunto de anuncios y anuncio de Meta (Zapier). Como
 * `guardarExtras`, solo RELLENA huecos y nunca tumba la respuesta del webhook.
 */
async function guardarAtribucion(
  leadId: string,
  actuales: { canal?: string | null; campana?: string | null; extra?: Record<string, unknown> | null },
  campana: string,
  extras: ExtrasLead | undefined,
) {
  const cambios: { canal?: string; campana?: string; extra?: Record<string, unknown> } = {};
  if (extras?.canal && !actuales.canal) cambios.canal = extras.canal;
  if (campana && campana !== CAMPANA_FORMULARIO_WEB && !actuales.campana) cambios.campana = campana;
  const nuevosExtra: Record<string, string> = {};
  if (extras?.conjunto && !actuales.extra?.adset_name) nuevosExtra.adset_name = extras.conjunto;
  if (extras?.anuncio && !actuales.extra?.ad_name) nuevosExtra.ad_name = extras.anuncio;
  if (Object.keys(nuevosExtra).length > 0) cambios.extra = { ...(actuales.extra ?? {}), ...nuevosExtra };
  if (Object.keys(cambios).length === 0) return;
  try {
    const res = await actualizarAtribucionLead(leadId, cambios);
    if (!res.ok) console.error("guardarLeadEntrante: no se pudo guardar canal y campaña:", res.error);
  } catch (error) {
    console.error("guardarLeadEntrante: no se pudo guardar canal y campaña", error);
  }
}

async function guardarLeadEntrante(input: {
  marca: Marca;
  lead: LeadNuevo;
  campana: string;
  notaInicial: string | null;
  extras?: ExtrasLead;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const { marca, lead, campana } = input;
  const e = input.extras;
  const hayExtras = Boolean(e?.socios || e?.cargo || e?.canal || e?.conjunto || e?.anuncio || (campana && campana !== CAMPANA_FORMULARIO_WEB));
  const [existentes, exclusiones] = await Promise.all([listContactosLeads(marca.id), listExclusiones(marca.id)]);
  const clasificacion = clasificarLeads([lead], existentes, exclusiones);

  if (clasificacion.duplicados.length > 0) {
    const existente = await buscarLeadPorContacto(marca.id, lead);
    if (existente) {
      const archivado = existente.archivado === true;
      const vuelta =
        `Ha vuelto a llegar desde ${campana === CAMPANA_FORMULARIO_WEB ? "la web" : "anuncios"}${campana ? ` (${campana})` : ""}.` +
        (archivado ? " Estaba archivado: se recupera." : "");
      await registrarActividad({
        leadId: existente.id,
        usuariaId: null,
        tipo: "nota",
        nota: input.notaInicial ? `${vuelta}\n${input.notaInicial}` : vuelta,
      });
      // Sin que pueda tumbar la respuesta: la vuelta ya quedó apuntada.
      try {
        const completo = completarDatos(existente, lead);
        if (completo) {
          const res = await actualizarDatosLead(existente.id, completo);
          if (!res.ok) console.error("guardarLeadEntrante: no se pudo completar la ficha del lead repetido:", res.error);
        }
      } catch (error) {
        console.error("guardarLeadEntrante: no se pudo completar la ficha del lead repetido", error);
      }
      await guardarExtras(existente.id, existente, input.extras);
      await guardarAtribucion(existente.id, existente, campana, input.extras);
      // Quien vuelve a pedir información vuelve a ser una oportunidad: si estaba
      // archivado, sale del archivo (con su fase e historial) para que se vea.
      if (archivado) {
        try {
          const res = await actualizarLeadWeb(existente.id, { archivado: false });
          if (!res.ok) console.error("guardarLeadEntrante: no se pudo recuperar el lead archivado:", res.error);
        } catch (error) {
          console.error("guardarLeadEntrante: no se pudo recuperar el lead archivado", error);
        }
      }
    }
    return { status: 200, body: { ok: true, duplicado: true } };
  }

  const res = await crearLeads({
    marcaId: marca.id,
    usuariaId: null,
    origen: "anuncio",
    origenDetalle: campana || null,
    leads: [{ ...lead, excluido: clasificacion.excluidos.length > 0 }],
  });
  if (!res.ok) return { status: 500, body: { ok: false, error: "not_saved" } };

  if ((input.notaInicial || hayExtras) && res.creados > 0) {
    // Sin que pueda tumbar la respuesta: el lead ya está guardado.
    try {
      const creado = await buscarLeadPorContacto(marca.id, lead);
      if (creado) {
        if (input.notaInicial) await registrarActividad({ leadId: creado.id, usuariaId: null, tipo: "nota", nota: input.notaInicial });
        await guardarExtras(creado.id, creado, input.extras);
        await guardarAtribucion(creado.id, creado, campana, input.extras);
      }
    } catch (error) {
      console.error("guardarLeadEntrante: no se pudo apuntar la nota inicial ni los datos del centro", error);
    }
  }
  return { status: 200, body: { ok: true, duplicado: res.creados === 0 } };
}

export async function recibirLeadAnuncio(input: {
  slug: string;
  secreto: string | null;
  datos: unknown;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const marca = await getMarcaPorSlug(input.slug);
  if (!marca || !secretMatches(input.secreto, marca.webhook_secret)) {
    return { status: 401, body: { ok: false, error: "unauthorized" } };
  }
  if (typeof input.datos !== "object" || input.datos === null || Array.isArray(input.datos)) {
    return { status: 400, body: { ok: false, error: "invalid_body" } };
  }
  const leido = leadDesdeAnuncio(input.datos as Record<string, unknown>);
  if (!leido.ok) return { status: 400, body: { ok: false, error: leido.error } };
  return guardarLeadEntrante({ marca, lead: leido.lead, campana: leido.campana, notaInicial: leido.nota || null, extras: leido.extras });
}

/**
 * Otra aplicación (colabs de VitaPets) avisa de que un lead ha dado un paso:
 * se busca por email o teléfono dentro de la marca y se mueve según
 * `faseDesdeOtraApp`, apuntado en el historial como «Sistema».
 */
export async function cambiarFaseExterna(input: {
  slug: string;
  secreto: string | null;
  datos: unknown;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const marca = await getMarcaPorSlug(input.slug);
  if (!marca || !secretMatches(input.secreto, marca.webhook_secret)) {
    return { status: 401, body: { ok: false, error: "unauthorized" } };
  }
  const d = typeof input.datos === "object" && input.datos !== null && !Array.isArray(input.datos) ? (input.datos as Record<string, unknown>) : null;
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const email = texto(d?.email);
  const telefono = texto(d?.telefono);
  if (!d || (!email && !telefono) || !esFase(d.fase) || !flujoDeMarca(marca.slug).fases.includes(d.fase)) {
    return { status: 400, body: { ok: false, error: "invalid_body" } };
  }
  // Misma respuesta exista o no el lead y cambie o no: no sirve para saber quién está ni en qué fase.
  const hecho = { status: 200, body: { ok: true } };
  const lead = await buscarLeadPorContacto(marca.id, { email, telefono });
  if (!lead) return hecho;
  const nueva = faseDesdeOtraApp(lead.fase, d.fase);
  if (!nueva) return hecho;
  const res = await registrarYAsegurarFicha(
    { leadId: lead.id, usuariaId: null, tipo: "cambio_fase", nota: texto(d.nota)?.slice(0, 300) ?? null, faseNueva: nueva },
    null,
  );
  if (!res.ok) return { status: 500, body: { ok: false, error: "no_guardado" } };
  return hecho;
}

// Formularios web públicos: la ruta ya ha comprobado origen, trampa y límite.
export async function recibirLeadFormulario(input: {
  slug: string;
  datos: unknown;
  /** Nota inicial ya montada por quien llama (p. ej. la landing de proveedores
   *  deportivos). Sin ella se monta con los campos del formulario de Hydrup. */
  nota?: string | null;
  /** Campaña y canal propios del formulario (p. ej. una landing de una campaña
   *  de dinkbit). Sin ellos, el lead llega como «landing-b2b». */
  campana?: string;
  canal?: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const marca = await getMarcaPorSlug(input.slug);
  if (!marca || marca.estado !== "activa") return { status: 404, body: { ok: false, error: "unknown_brand" } };
  if (typeof input.datos !== "object" || input.datos === null || Array.isArray(input.datos)) {
    return { status: 400, body: { ok: false, error: "invalid_body" } };
  }
  const datos = input.datos as Record<string, unknown>;
  const campana = input.campana?.trim() || CAMPANA_FORMULARIO_WEB;
  const leido = leadDesdeAnuncio({ ...datos, campana, canal: input.canal ?? "" });
  if (!leido.ok) return { status: 400, body: { ok: false, error: leido.error } };
  return guardarLeadEntrante({ marca, lead: leido.lead, campana, notaInicial: input.nota ?? notaFormulario(datos), extras: leido.extras });
}

export async function crearLeadManual(input: {
  marca: Marca;
  usuaria: Usuaria;
  datos: LeadNuevo;
  nota?: string;
}): Promise<{ ok: true; leadId: string } | { ok: false; error: string }> {
  const [existentes, exclusiones] = await Promise.all([listContactosLeads(input.marca.id), listExclusiones(input.marca.id)]);
  const clasificacion = clasificarLeads([input.datos], existentes, exclusiones);
  if (clasificacion.excluidos.length > 0) {
    return { ok: false, error: "Este negocio está en la lista de exclusión: ya era cliente de la marca." };
  }
  if (clasificacion.duplicados.length > 0) {
    return { ok: false, error: "Ya existe un lead de esta marca con ese email o teléfono." };
  }
  const res = await crearLeads({
    marcaId: input.marca.id,
    usuariaId: input.usuaria.id,
    origen: "manual",
    origenDetalle: null,
    leads: [{ ...input.datos, excluido: false }],
  });
  if (!res.ok || res.creados === 0) return { ok: false, error: "No se pudo crear el lead." };
  const lead = await buscarLeadPorContacto(input.marca.id, input.datos);
  if (!lead) return { ok: false, error: "Lead creado, pero no se ha podido abrir. Búscalo en la lista." };
  if (input.nota) {
    // Sin que pueda tumbar el alta: el lead ya está guardado.
    try {
      await registrarActividad({ leadId: lead.id, usuariaId: input.usuaria.id, tipo: "nota", nota: input.nota });
    } catch (error) {
      console.error("crearLeadManual: no se pudo apuntar la nota inicial", error);
    }
  }
  return { ok: true, leadId: lead.id };
}

/**
 * Registra el cambio y, si deja al lead en Cliente, le asegura su ficha. El
 * cambio de fase manda: si la ficha falla, solo se añade un `aviso`.
 */
async function registrarYAsegurarFicha(
  input: Parameters<typeof registrarActividad>[0],
  usuaria: Usuaria | null,
): Promise<EscrituraConFicha> {
  const res = await registrarActividad(input);
  if (!res.ok) return res;
  return conFicha(res, await trasCambioDeFase(input.leadId, input.faseNueva, usuaria));
}

export async function registrarLlamada(input: { usuaria: Usuaria; leadId: string; llamada: Llamada }): Promise<EscrituraConFicha> {
  const lead = await getLead(input.leadId);
  if (!lead) return { ok: false, error: "Lead no encontrado." };
  const fase = faseTrasLlamada(lead.fase, input.llamada.resultado);
  // La hora solo viaja si el seguimiento sobrevive al resultado de la llamada.
  const proximo = seguimientoTrasLlamada(input.llamada.resultado, input.llamada.proximo_seguimiento);
  return registrarYAsegurarFicha(
    {
      leadId: lead.id,
      usuariaId: input.usuaria.id,
      tipo: "llamada",
      resultado: input.llamada.resultado,
      nota: input.llamada.nota,
      faseNueva: fase === lead.fase ? null : fase,
      proximoSeguimiento: proximo,
      proximoSeguimientoHora: proximo ? input.llamada.proximo_seguimiento_hora : null,
    },
    input.usuaria,
  );
}

export async function marcarMuestrasEnviadas(input: { usuaria: Usuaria; leadId: string; datos: NotaSeguimiento }): Promise<Escritura> {
  const lead = await getLead(input.leadId);
  if (!lead) return { ok: false, error: "Lead no encontrado." };
  return registrarActividad({
    leadId: lead.id,
    usuariaId: input.usuaria.id,
    tipo: "muestras_enviadas",
    nota: input.datos.nota,
    faseNueva: lead.fase === "cliente" || lead.fase === "muestras" ? null : "muestras",
    proximoSeguimiento: input.datos.proximo_seguimiento,
    proximoSeguimientoHora: input.datos.proximo_seguimiento_hora,
  });
}

export async function anadirNota(input: { usuaria: Usuaria; leadId: string; datos: NotaSeguimiento }): Promise<Escritura> {
  const lead = await getLead(input.leadId);
  if (!lead) return { ok: false, error: "Lead no encontrado." };
  if (!input.datos.nota) return { ok: false, error: "Escribe la nota." };
  return registrarActividad({
    leadId: lead.id,
    usuariaId: input.usuaria.id,
    tipo: "nota",
    nota: input.datos.nota,
    proximoSeguimiento: input.datos.proximo_seguimiento,
    proximoSeguimientoHora: input.datos.proximo_seguimiento_hora,
  });
}

export async function cambiarFaseManual(input: { usuaria: Usuaria; leadId: string; cambio: CambioFase }): Promise<EscrituraConFicha> {
  const lead = await getLead(input.leadId);
  if (!lead) return { ok: false, error: "Lead no encontrado." };
  if (lead.fase === input.cambio.fase) return { ok: true };
  return registrarYAsegurarFicha(
    { leadId: lead.id, usuariaId: input.usuaria.id, tipo: "cambio_fase", nota: input.cambio.nota, faseNueva: input.cambio.fase },
    input.usuaria,
  );
}

/**
 * Movimiento desde el tablero (arrastrar o «→»). Pasar a Muestras enviadas se
 * apunta como envío de muestras, para que cuente en las métricas del mes; no
 * toca el próximo seguimiento: eso se decide en la ficha.
 */
export async function moverLead(input: { usuaria: Usuaria; leadId: string; fase: Fase }): Promise<EscrituraConFicha> {
  const lead = await getLead(input.leadId);
  if (!lead) return { ok: false, error: "Lead no encontrado." };
  if (lead.fase === input.fase) return { ok: true };
  if (input.fase === "muestras") {
    return registrarActividad({ leadId: lead.id, usuariaId: input.usuaria.id, tipo: "muestras_enviadas", faseNueva: "muestras" });
  }
  return registrarYAsegurarFicha({ leadId: lead.id, usuariaId: input.usuaria.id, tipo: "cambio_fase", faseNueva: input.fase }, input.usuaria);
}


/* Secuencias de WhatsApp ----------------------------------------------------- */

const ERROR_SECUENCIA_NO_ENCONTRADA = "Secuencia no encontrada.";
const ERROR_ACTIVAR_CON_AVISOS_GRAVES = "La secuencia tiene errores que hay que corregir antes de activarla.";

/** La secuencia existe y es de la marca dada; si no, null. */
async function secuenciaDeMarca(marcaId: string, secuenciaId: string) {
  const secuencia = await getSecuencia(secuenciaId);
  return secuencia && secuencia.marca_id === marcaId ? secuencia : null;
}

/**
 * Guarda el nombre y los pasos de una secuencia ya existente. Los pasos se
 * validan SIEMPRE con zod antes de guardar (nunca se fía de lo que mande el
 * cliente); si tienen avisos graves se guardan igualmente —para no perder el
 * trabajo— pero la secuencia nunca queda `activa` con un error grave.
 */
export async function guardarSecuencia(input: {
  marca: Marca;
  usuaria: Usuaria;
  secuenciaId: string;
  nombre: string;
  pasosJson: unknown;
  /** Los anuncios que sirve; `undefined` los deja como estaban. */
  anuncios?: string[];
}): Promise<Escritura> {
  const nombre = input.nombre.trim();
  if (!nombre) return { ok: false, error: "Ponle nombre a la secuencia." };

  const existente = await secuenciaDeMarca(input.marca.id, input.secuenciaId);
  if (!existente) return { ok: false, error: ERROR_SECUENCIA_NO_ENCONTRADA };

  const parsed = parsearSecuencia(input.pasosJson);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const avisos = validarSecuencia(parsed.secuencia);
  const grave = avisos.some((a) => a.grave);

  const patch: { nombre: string; pasos: unknown; estado?: "borrador"; anuncios?: string[] } = {
    nombre,
    pasos: parsed.secuencia,
  };
  if (grave && existente.estado === "activa") patch.estado = "borrador";

  const anunciosCambian =
    input.anuncios !== undefined && input.anuncios.join(",") !== (existente.anuncios ?? []).join(",");
  if (anunciosCambian) {
    // En una activa, cambiar sus anuncios no puede dejar dos activas sirviendo
    // al mismo lead: `activarSecuencia` archiva a la otra al activar, pero
    // aquí nadie la archivaría y ganaría la que caiga primera en el array.
    if (existente.estado === "activa" && !patch.estado) {
      const otras = await listSecuencias(input.marca.id);
      const choca = otras.find(
        (o) => o.id !== input.secuenciaId && o.estado === "activa" && compitenPorAnuncios(input.anuncios, o.anuncios),
      );
      if (choca) {
        return {
          ok: false,
          error:
            input.anuncios!.length === 0
              ? `«${choca.nombre}» ya es la secuencia por defecto (sin anuncios): asígnale anuncios a esta, o archiva aquella.`
              : `«${choca.nombre}» está activa y ya sirve a uno de esos anuncios: quítalo de allí primero.`,
        };
      }
    }
    patch.anuncios = input.anuncios;
  }

  return actualizarSecuencia(input.secuenciaId, patch);
}

/**
 * Dos secuencias activas de la misma marca «compiten» cuando `elegirSecuencia`
 * (src/lib/whatsapp/eleccion.ts) podría servir cualquiera de las dos al mismo
 * lead. Esta función y esa tienen que decir lo mismo: allí gana la que declara
 * el anuncio del lead, y la que no declara ninguno (el comodín) es el respaldo.
 *
 * - Dos comodines compiten: los dos son respaldo de toda la marca y
 *   `elegirSecuencia` se quedaría con el primero del array, y cuál es «el
 *   primero» no lo decide nadie de forma predecible.
 * - Dos que declaran el mismo anuncio compiten: gana la primera del array, otra
 *   vez sin criterio.
 * - Una específica y un comodín NO compiten, ni dos específicas sin anuncios en
 *   común: cada lead encuentra la suya, que es justo para lo que se añadió la
 *   columna `anuncios`.
 *
 * Las migraciones de este proyecto se aplican a mano, así que una fila leída de
 * una base donde `anuncios` todavía no existe llega sin el campo: se trata como
 * comodín (lo que era antes de la columna) en vez de reventar la activación.
 */
function compitenPorAnuncios(a: string[] | undefined, b: string[] | undefined): boolean {
  const unos = a ?? [];
  const otros = b ?? [];
  if (unos.length === 0 && otros.length === 0) return true;
  return unos.some((anuncio) => otros.includes(anuncio));
}

/**
 * Activa una secuencia: falla si tiene avisos graves. Al activarla, archiva las
 * demás activas de la marca que COMPITAN por los mismos anuncios, no todas.
 *
 * Archivarlas todas era caro con dos campañas vivas bajo `dinkbit`: con
 * «Captación consultas de psicología» activa y su `anuncios` del anuncio que
 * está corriendo, activar «Captación clínicas dentales» —que llega sin
 * anuncios, o sea comodín— archivaba psicología, y entonces el comodín dental
 * pasaba a servir su guion a los leads que venían del anuncio de psicología:
 * campaña viva, copy cruzado, y pagado en Meta.
 */
export async function activarSecuencia(input: { marca: Marca; secuenciaId: string }): Promise<Escritura> {
  const secuencia = await secuenciaDeMarca(input.marca.id, input.secuenciaId);
  if (!secuencia) return { ok: false, error: ERROR_SECUENCIA_NO_ENCONTRADA };

  const parsed = parsearSecuencia(secuencia.pasos);
  const avisos = parsed.ok ? validarSecuencia(parsed.secuencia) : [{ paso: "", mensaje: parsed.error, grave: true }];
  if (avisos.some((a) => a.grave)) return { ok: false, error: ERROR_ACTIVAR_CON_AVISOS_GRAVES };

  const otras = await listSecuencias(input.marca.id);
  for (const otra of otras) {
    if (otra.id === input.secuenciaId || otra.estado !== "activa") continue;
    if (!compitenPorAnuncios(secuencia.anuncios, otra.anuncios)) continue;
    const res = await actualizarSecuencia(otra.id, { estado: "archivada" });
    if (!res.ok) return res;
  }

  return actualizarSecuencia(input.secuenciaId, { estado: "activa" });
}

/** Duplica una secuencia con los mismos pasos y un nombre nuevo; queda en borrador. */
export async function duplicarSecuencia(input: {
  marca: Marca;
  usuaria: Usuaria;
  secuenciaId: string;
  nombre: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const nombre = input.nombre.trim();
  if (!nombre) return { ok: false, error: "Ponle nombre a la secuencia." };

  const original = await secuenciaDeMarca(input.marca.id, input.secuenciaId);
  if (!original) return { ok: false, error: ERROR_SECUENCIA_NO_ENCONTRADA };

  return crearSecuencia({ marcaId: input.marca.id, nombre, pasos: original.pasos, creadaPor: input.usuaria.id });
}
