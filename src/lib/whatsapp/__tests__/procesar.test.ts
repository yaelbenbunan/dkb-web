import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Conversacion } from "../db";
import type { MensajeroWhatsApp, ResultadoEnvio } from "../mensajero";
import type { Marca, SecuenciaRow } from "../../ventas/db";
import type { Secuencia } from "../../ventas/secuencias";
import type { Fase, TipoNegocio } from "../../ventas/dominio";
import { SECUENCIA_DENTAL, SECUENCIA_PSICOLOGIA, SECUENCIA_QUIZ_SALUD_A } from "../../ventas/secuencias-plantilla";
import { SECUENCIA_WEB_GRATIS } from "../../ventas/secuencia-web-gratis";

// `procesar.ts` llama directamente (fuera de `Deps`) a `getMarcaPorSlug` y
// `registrarActividad` de `ventas/db.ts` — son wiring de dominio, no del
// canal (ver task-7-brief.md). Se mockea el módulo entero para que nada de
// esto toque Supabase ni la red; el resto de dependencias las pasan los
// tests como `Deps` falsas.
const getMarcaPorSlugMock = vi.fn();
const registrarActividadMock = vi.fn();
// `buscarLeadPorContacto`/`crearLeads` solo los usa la fábrica de
// dependencias REALES (no ejercitada por estos tests, que siempre pasan su
// propio `deps`), pero el módulo los importa, así que necesitan un doble.
const buscarLeadPorContactoMock = vi.fn();
const crearLeadsMock = vi.fn();
const listExclusionesMock = vi.fn();

const avisosEmail = vi.hoisted(() => [] as Array<{ leadId: string; nota: string | null }>);
vi.mock("../aviso-email", () => ({
  enviarAvisoLead: async (leadId: string, nota: string | null) => {
    avisosEmail.push({ leadId, nota });
  },
}));
vi.mock("../../ventas/db", () => ({
  getMarcaPorSlug: (...args: unknown[]) => getMarcaPorSlugMock(...args),
  registrarActividad: (...args: unknown[]) => registrarActividadMock(...args),
  buscarLeadPorContacto: (...args: unknown[]) => buscarLeadPorContactoMock(...args),
  crearLeads: (...args: unknown[]) => crearLeadsMock(...args),
  listExclusiones: (...args: unknown[]) => listExclusionesMock(...args),
  FALTA_EN_LA_BASE: new Set<string>(),
}));

import { crearLeadDeWhatsApp, procesarWebhook, type Deps } from "../procesar";

const MARCA = { id: "marca-1", slug: "dinkbit", nombre: "Dinkbit" } as Marca;
/** Marca con número propio (coexistencia, tarea 5 del plan por marca). */
const HYDRUP = { id: "marca-hydrup", slug: "hydrup", nombre: "Hydrup", whatsapp_phone_number_id: "PN-HYDRUP" } as Marca;
/** El número de WhatsApp de entorno (el de Dinkbit) en los tests. */
const NUMERO_ENTORNO = "PN-ENTORNO";

beforeEach(() => {
  getMarcaPorSlugMock.mockReset().mockResolvedValue(MARCA);
  registrarActividadMock.mockReset().mockResolvedValue({ ok: true });
  buscarLeadPorContactoMock.mockReset();
  crearLeadsMock.mockReset();
  listExclusionesMock.mockReset().mockResolvedValue([]);
});

/* Sobres de Meta ------------------------------------------------------------ */

function sobreConMensajes(mensajes: Record<string, unknown>[]) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1058918150452294",
        changes: [{ field: "messages", value: { messaging_product: "whatsapp", messages: mensajes } }],
      },
    ],
  };
}

function sobreConStatuses(statuses: Record<string, unknown>[]) {
  return {
    object: "whatsapp_business_account",
    entry: [{ id: "1058918150452294", changes: [{ field: "messages", value: { statuses } }] }],
  };
}

const mensajeDeAnuncio = (overrides: Record<string, unknown> = {}) => ({
  id: "wamid.ANUNCIO",
  from: "34660415514",
  timestamp: "1790000000",
  type: "text",
  text: { body: "Hola, quiero información" },
  referral: { source_id: "120200000000", headline: "Tu web en 7 días" },
  ...overrides,
});

// Función (no constante) para poder variar el anuncio: la elección de
// secuencia (`elegirSecuencia`) decide por `referral.anuncio`, así que los
// tests de la tarea 7 necesitan poder fijarlo. El valor por defecto conserva
// el que usaban las llamadas antiguas de este fichero (`sobreDeAnuncio`, sin
// argumento) para no tener que tocar sus aserciones.
const sobreDeAnuncio = (anuncio = "120200000000") =>
  sobreConMensajes([mensajeDeAnuncio({ referral: { source_id: anuncio, headline: "Tu web en 7 días" } })]);

/* Sobres de respuesta del lead (tarea 8) ------------------------------------ */

// Sin `referral`: `decidir()` los clasifica como "guardar_respuesta" cuando
// la conversación ya está en "bot" (que es justo el caso que arranca la
// secuencia). `wamid` incorpora el id del botón y el texto para que dos
// llamadas a `sobrePulsacion`/`sobreTexto` con distinto contenido no choquen
// por idempotencia sin querer, y para que reusar la MISMA llamada (el test
// del reintento) sí produzca el mismo wamid a propósito.
const sobrePulsacion = (botonId: string, tituloTexto: string, waId = "34660415514") =>
  sobreConMensajes([
    {
      id: `wamid.BOTON.${botonId}.${tituloTexto}`,
      from: waId,
      timestamp: "1790000100",
      type: "interactive",
      interactive: { type: "button_reply", button_reply: { id: botonId, title: tituloTexto } },
    },
  ]);

// Igual que `sobrePulsacion` pero con el wamid a mano: la ronda B1 necesita DOS
// entregas del MISMO botón que no se anulen por idempotencia (dos wamid
// distintos), que es justo lo que `sobrePulsacion` no puede dar porque deriva
// el wamid del botón y del rótulo.
const sobrePulsacionConWamid = (wamid: string, botonId: string, tituloTexto: string, waId = "34660415514") =>
  sobreConMensajes([
    {
      id: wamid,
      from: waId,
      timestamp: "1790000100",
      type: "interactive",
      interactive: { type: "button_reply", button_reply: { id: botonId, title: tituloTexto } },
    },
  ]);

const sobreTexto = (texto: string, waId = "34660415514") =>
  sobreConMensajes([
    { id: `wamid.TEXTO.${texto}`, from: waId, timestamp: "1790000100", type: "text", text: { body: texto } },
  ]);

/* Secuencias de prueba (tarea 7) --------------------------------------------- */

/** Un paso con tres botones que cierran la conversación: basta para
 *  comprobar que `mensajesAEnviar(null, estado)` manda el primer paso. */
const SECUENCIA_MINIMA: Secuencia = {
  version: 1,
  inicio: "problemas",
  pasos: {
    problemas: {
      tipo: "mensaje",
      texto: "¿Qué te pasa?",
      botones: [
        { texto: "Faltan pacientes", ruta: { terminar: true } },
        { texto: "No vuelven", ruta: { terminar: true } },
        { texto: "Boca a boca", ruta: { terminar: true } },
      ],
    },
  },
};

/** Usa `{{ciudad}}`, variable que un lead de WhatsApp nunca trae: sirve para
 *  comprobar que el hueco se deja visible y el envío no se bloquea. */
const SECUENCIA_CON_CIUDAD: Secuencia = {
  version: 1,
  inicio: "saludo",
  pasos: {
    saludo: {
      tipo: "mensaje",
      texto: "Hola desde {{ciudad}}",
      botones: [],
      ruta: { terminar: true },
    },
  },
};

/** Usa `{{contacto}}`: sirve para comprobar (ronda de arreglos 1, Hallazgo 1)
 *  que un lead ya conocido por teléfono rellena la variable con su nombre en
 *  vez de dejar el hueco. */
const SECUENCIA_CON_CONTACTO: Secuencia = {
  version: 1,
  inicio: "saludo",
  pasos: {
    saludo: {
      tipo: "mensaje",
      texto: "Hola {{contacto}}",
      botones: [],
      ruta: { terminar: true },
    },
  },
};

/* Deps falsas ---------------------------------------------------------------- */

/** Lo mínimo que le importa a `elegirSecuencia`/`parsearSecuencia`; el resto
 *  de columnas de `SecuenciaRow` no influyen en este módulo, así que
 *  `depsFalsas` las rellena con valores de relleno para que el tipo cuadre
 *  sin obligar a cada test a escribirlas. */
type SecuenciaFalsa = Pick<SecuenciaRow, "id" | "estado" | "anuncios" | "pasos">;

/* Secuencias de prueba (tarea 8) --------------------------------------------- */

/** Un paso inicial con dos botones que llevan cada uno a su propio cierre:
 *  sirve para comprobar que el botón pulsado lleva a SU rama y no a otra. */
const SECUENCIA_ACTIVA_PASOS: Secuencia = {
  version: 1,
  inicio: "inicio",
  pasos: {
    inicio: {
      tipo: "mensaje",
      texto: "¿Cuántas veces vienen tus clientes?",
      botones: [
        // Como en una secuencia real (tarea 9): el botón que lleva al cierre
        // también avisa a la comercial y mueve la fase del lead a
        // "interesado", además de entrar en el mensaje de cierre con `ir_a`.
        // El SEGUNDO botón (abajo) se deja SIN avisar/fase a propósito: sirve
        // para comprobar, en los tests de la tarea 8 que ya usan esta
        // secuencia, que un cierre sin aviso no dispara nada de esto.
        { texto: "Vienen bastante", ruta: { avisar: true, fase: "interesado", ir_a: "cierre_uno" } },
        { texto: "Vienen 1 vez y ya", ruta: { ir_a: "cierre_dos" } },
      ],
    },
    cierre_uno: {
      tipo: "mensaje",
      texto: "Vale, aquí el mensaje del cierre uno",
      botones: [],
      ruta: { terminar: true },
    },
    cierre_dos: {
      tipo: "mensaje",
      texto: "Vale, aquí el mensaje del cierre dos",
      botones: [],
      ruta: { terminar: true },
    },
  },
};

const SECUENCIA_ACTIVA: SecuenciaFalsa = {
  id: "s1",
  estado: "activa",
  anuncios: ["AD1"],
  pasos: SECUENCIA_ACTIVA_PASOS,
};

/** Igual que `SECUENCIA_ACTIVA_PASOS` pero sin el paso «cierre_uno»: simula
 *  que alguien editó la secuencia con esta conversación en vuelo, así que su
 *  `paso_actual` guardado ("inicio") sigue existiendo pero la ruta de uno de
 *  sus botones ya no lleva a ningún sitio. */
const SECUENCIA_SIN_ESE_PASO: Secuencia = {
  version: 1,
  inicio: "inicio",
  pasos: {
    inicio: SECUENCIA_ACTIVA_PASOS.pasos.inicio,
    cierre_dos: SECUENCIA_ACTIVA_PASOS.pasos.cierre_dos,
  },
};

/** Igual que `SECUENCIA_ACTIVA_PASOS` pero el paso «inicio» se quedó con un
 *  solo botón: simula editar la secuencia con la conversación en vuelo de
 *  forma que el botón que el lead ya tiene delante (el segundo) deja de
 *  existir. `indiceDeBoton` sigue traduciendo su id igual (el formato no
 *  cambia), así que `responderBoton` recibe un índice fuera de rango
 *  (ronda de arreglos 1, Hallazgo 1 Critical). */
const SECUENCIA_MENOS_BOTONES: Secuencia = {
  version: 1,
  inicio: "inicio",
  pasos: {
    inicio: {
      ...SECUENCIA_ACTIVA_PASOS.pasos.inicio,
      botones: [SECUENCIA_ACTIVA_PASOS.pasos.inicio.botones[0]],
    },
    cierre_uno: SECUENCIA_ACTIVA_PASOS.pasos.cierre_uno,
  },
};

/** Ronda de arreglos 1 de la tarea 9, Hallazgo 1: una ruta que SOLO cambia de
 *  fase, sin `avisar` — a diferencia del botón "Vienen bastante" de
 *  `SECUENCIA_ACTIVA_PASOS`, que lleva avisar y fase juntos. Sirve para
 *  comprobar que `avisarComercial` no llama con `tipo: "nota"` cuando no hay
 *  motivo que contar. */
const SECUENCIA_SOLO_FASE: SecuenciaFalsa = {
  id: "s-solo-fase",
  estado: "activa",
  anuncios: ["AD1"],
  pasos: {
    version: 1,
    inicio: "inicio",
    pasos: {
      inicio: {
        tipo: "mensaje",
        texto: "¿Cuántas veces vienen tus clientes?",
        botones: [{ texto: "Vienen bastante", ruta: { fase: "interesado", terminar: true } }],
      },
    },
  },
};

/** Ronda B1, arreglo 2: una ruta con `esperar_dias` (las secuencias sembradas
 *  las tienen y el editor del panel las admite). `aplicarRuta` entra por su
 *  rama: ni manda mensaje ni entra en `ir_a`, solo deja la espera apuntada —
 *  así que sin el arreglo la conversación se quedaba en `bot`, sin
 *  `reanudar_en`, sin nota y para siempre. */
const SECUENCIA_CON_ESPERA: SecuenciaFalsa = {
  id: "s-espera",
  estado: "activa",
  anuncios: ["AD1"],
  pasos: {
    version: 1,
    inicio: "inicio",
    pasos: {
      inicio: {
        tipo: "mensaje",
        texto: "¿Lo vemos ahora?",
        botones: [{ texto: "Ahora no", ruta: { esperar_dias: 7, ir_a: "reintento" } }],
      },
      reintento: {
        tipo: "mensaje",
        texto: "¿Y ahora lo vemos?",
        botones: [],
        ruta: { terminar: true },
      },
    },
  },
};

/** Lo que un lead falso puede traer para rellenar `ContextoSimulacion`. Todo
 *  opcional: la mayoría de tests no necesitan estos datos, así que
 *  `depsFalsas` los rellena con relleno neutro (negocio genérico, sin
 *  contacto ni ciudad) cuando el test no los da. */
type LeadFalso = {
  id: string;
  negocio?: string;
  contacto?: string | null;
  ciudad?: string | null;
  /** Por defecto `false` y `"nuevo"`: un lead recién llegado. */
  excluido?: boolean;
  fase?: Fase;
  /** Lo que el filtro de WhatsApp puede completar (lead tras el filtro). */
  tipo_negocio?: TipoNegocio | null;
  cargo?: string | null;
  web?: string | null;
  redes?: string;
};

function depsFalsas(
  opts: {
    enviar?: (waId: string, texto: string) => Promise<ResultadoEnvio>;
    secuencias?: Array<SecuenciaFalsa & { marca_id?: string }>;
  } = {},
) {
  const conversaciones = new Map<string, Conversacion>();
  const wamidsGuardados = new Set<string>();
  const salientes: Array<{
    conversacionId: string;
    wamid: string | null;
    texto: string;
    error?: string;
    botones?: readonly string[];
    origen?: string | null;
  }> = [];
  const entrantes: Array<{ conversacionId: string; wamid: string; origen?: string | null }> = [];
  /** Los ecos del móvil guardados (tarea 6 del plan por marca). Comparten
   *  `wamidsGuardados` con los entrantes: en la base es el mismo índice único. */
  const ecos: Array<{ conversacionId: string; wamid: string; texto: string | null; enviadoEn: Date }> = [];
  const leadsPorTelefono = new Map<string, LeadFalso>();
  const estadosSeteados: Array<{ wamid: string; estado: string }> = [];
  const secuencias: SecuenciaRow[] = (opts.secuencias ?? []).map((s) => ({
    marca_id: s.marca_id ?? MARCA.id,
    nombre: s.id,
    creada_por: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...s,
  }));
  let contadorConv = 0;
  let contadorLead = 0;

  // `registrarActividad` no vive en `Deps` (es wiring de dominio, ver la
  // cabecera del fichero): se mockea a nivel de módulo. Aquí se le da una
  // implementación que además deja rastro en `actividades`, para que los
  // tests de la tarea 8 puedan comprobar que se avisó a la comercial sin
  // acoplarse a cuántas veces se llama ni en qué orden.
  const actividades: Array<{ leadId: string; tipo: string; nota: string }> = [];
  // Tarea 9: mover la fase del lead va en la MISMA llamada a
  // `registrarActividad` que el aviso (pasa `faseNueva`), no en una llamada
  // aparte — así un cierre que avisa Y cambia de fase deja una sola nota en
  // la ficha, no dos (ver el comentario sobre duplicar actividad en el brief).
  // `fases` deja rastro de esas llamadas por separado de `actividades` para
  // que los tests puedan comprobar el movimiento sin acoplarse al texto de la nota.
  const fases: Array<{ leadId: string; fase: string }> = [];
  // `actividades` modela FILAS DE LA FICHA, no llamadas a la RPC. La diferencia
  // es lo que hace el test honesto, y hay que copiar las DOS condiciones de
  // `ventas_registrar_actividad` (docs/sql/2026-09-17-ventas-fase1.sql, sobre la
  // línea 270), porque cada una esconde un fallo distinto:
  //
  //   if p_tipo <> 'cambio_fase' then          → inserta la fila de su tipo
  //   if p_fase_nueva is not null
  //      and p_fase_nueva <> v_lead.fase then  → inserta la de cambio de fase
  //
  // Sin la primera, contando llamadas, un `toHaveLength(1)` daba verde con dos
  // apuntes en la ficha. Sin la segunda —que exige que la fase CAMBIE de verdad—
  // el doble era ciego a lo contrario y peor: con `tipo: "cambio_fase"` sobre un
  // lead que ya está en la fase destino, la RPC no escribe NADA y la nota se
  // pierde. Por eso el doble lleva la fase de cada lead.
  const faseDeLead = new Map<string, string>();
  registrarActividadMock.mockReset().mockImplementation(
    async (input: { leadId: string; tipo: string; nota: string; faseNueva?: string | null }) => {
      if (input.tipo !== "cambio_fase") {
        actividades.push({ leadId: input.leadId, tipo: input.tipo, nota: input.nota });
      }
      const faseActual = faseDeLead.get(input.leadId) ?? "nuevo";
      if (input.faseNueva && input.faseNueva !== faseActual) {
        fases.push({ leadId: input.leadId, fase: input.faseNueva });
        faseDeLead.set(input.leadId, input.faseNueva);
        actividades.push({
          leadId: input.leadId,
          tipo: "cambio_fase",
          // La RPC solo guarda la nota en esta fila cuando el tipo ES
          // `cambio_fase`; con cualquier otro tipo la nota va en la fila de
          // arriba y esta se pinta como «Fase: X → Y».
          nota: input.tipo === "cambio_fase" ? input.nota : "",
        });
      }
      return { ok: true };
    },
  );

  const clave = (marcaId: string, waId: string) => `${marcaId}:${waId}`;
  /** Completa un `LeadFalso` con relleno neutro, para que el resto del
   *  módulo (que exige `negocio`/`contacto`/`ciudad`, ronda de arreglos 1)
   *  no obligue a cada test a escribirlos si no le importan. */
  const conDatosCompletos = (lead: LeadFalso) => ({
    negocio: lead.negocio ?? "Lead de prueba",
    contacto: lead.contacto ?? null,
    ciudad: lead.ciudad ?? null,
    excluido: lead.excluido ?? false,
    fase: lead.fase ?? ("nuevo" as const),
    tipo_negocio: lead.tipo_negocio ?? null,
    cargo: lead.cargo ?? null,
    web: lead.web ?? null,
    id: lead.id,
  });

  const enviar = opts.enviar ?? (async () => ({ ok: true, wamid: `wamid.saliente.${salientes.length + 1}` }));
  // Registra CADA envío con qué método se llamó (texto o botones) y con qué
  // opciones: sin esto (ronda de arreglos 1, Hallazgo 3) un test podía pasar
  // aunque el código llamara siempre a `enviarTexto`, porque ambos métodos
  // delegaban en el mismo `enviar` sin dejar rastro de cuál se usó.
  // `marcaId` dice con el mensajero de QUÉ marca salió cada envío (tarea 5 del
  // plan por marca): en un lote mixto, cada mensaje tiene que salir por el
  // número de su marca, nunca por el de otra.
  const enviosMensajero: Array<{
    marcaId: string;
    metodo: "texto" | "botones";
    waId: string;
    texto: string;
    opciones?: readonly string[];
  }> = [];
  const mensajeroPara = (marcaId: string): MensajeroWhatsApp => ({
    async enviarTexto(waId, texto) {
      enviosMensajero.push({ marcaId, metodo: "texto", waId, texto });
      return enviar(waId, texto);
    },
    async enviarBotones(waId, texto, opciones) {
      enviosMensajero.push({ marcaId, metodo: "botones", waId, texto, opciones });
      return enviar(waId, texto);
    },
  });
  const marcasConNumero = new Map<string, Marca>([[HYDRUP.whatsapp_phone_number_id as string, HYDRUP]]);
  const leadsCreados: Array<Omit<Parameters<Deps["crearLeadDeWhatsApp"]>[0], "exclusiones">> = [];
  const exclusionesRecibidas: unknown[] = [];
  /** Tarea 7 del plan por marca: historial, contactos y avisos de cuenta. */
  const marcasPorWaba = new Map<string, Marca[]>([["WABA-HYDRUP", [HYDRUP]]]);
  const historial: Array<{ conversacionId: string; wamid: string; deNegocio: boolean; texto: string | null }> = [];
  const contactos = new Map<string, string>();
  const contactosDeLead: Array<{ leadId: string; nombre: string }> = [];
  const desconexiones: Array<{ marcaId: string; motivo: string | null }> = [];
  const estadosHistorial: Array<{ marcaId: string; estado: string }> = [];
  /** Lead tras el filtro: qué campos vacíos se completaron en cada lead. */
  const leadsCompletados: Array<{ leadId: string; cambios: Parameters<Deps["completarLead"]>[1] }> = [];

  const deps: Deps = {
    numeroEntorno: NUMERO_ENTORNO,
    async marcaDeNumero(numeroId) {
      return marcasConNumero.get(numeroId) ?? null;
    },
    // Delega en el mock de `getMarcaPorSlug` para que los tests de siempre
    // (p.ej. «si la marca no existe») sigan controlando la marca Dinkbit.
    async marcaDinkbit() {
      return getMarcaPorSlugMock("dinkbit");
    },
    async mensajeroDeMarca(marca) {
      return mensajeroPara(marca.id);
    },
    async getConversacion(marcaId, waId) {
      return conversaciones.get(clave(marcaId, waId)) ?? null;
    },
    async crearConversacion({ marcaId, waId, leadId, estado, ventanaHasta, nombreContacto }) {
      contadorConv += 1;
      const conv: Conversacion = {
        id: `conv-${contadorConv}`,
        marca_id: marcaId,
        lead_id: leadId,
        wa_id: waId,
        estado,
        ventana_hasta: ventanaHasta ? ventanaHasta.toISOString() : null,
        ultimo_mensaje_at: new Date().toISOString(),
        // Campos de la secuencia (tarea 5): sin uso en este test, se dejan en
        // su estado "todavía no ha empezado".
        secuencia_id: null,
        paso_actual: null,
        datos: {},
        reanudar_en: null,
        nombre_contacto: nombreContacto ?? null,
      };
      conversaciones.set(clave(marcaId, waId), conv);
      return conv;
    },
    async actualizarConversacion(id, cambios) {
      for (const conv of conversaciones.values()) {
        if (conv.id !== id) continue;
        if (cambios.estado !== undefined) conv.estado = cambios.estado;
        if (cambios.leadId !== undefined) conv.lead_id = cambios.leadId;
        if (cambios.ventanaHasta !== undefined) conv.ventana_hasta = cambios.ventanaHasta.toISOString();
        if (cambios.secuenciaId !== undefined) conv.secuencia_id = cambios.secuenciaId;
        if (cambios.pasoActual !== undefined) conv.paso_actual = cambios.pasoActual;
        if (cambios.datos !== undefined) conv.datos = cambios.datos;
        if (cambios.reanudarEn !== undefined) {
          conv.reanudar_en = cambios.reanudarEn ? cambios.reanudarEn.toISOString() : null;
        }
        if (cambios.nombreContacto !== undefined) conv.nombre_contacto = cambios.nombreContacto;
      }
    },
    // Doble del `update ... where lead_id is null`: sin ceder el control entre
    // la comprobación y la escritura, como el update atómico de Postgres.
    async vincularLead(id, leadId) {
      for (const conv of conversaciones.values()) {
        if (conv.id !== id) continue;
        if (conv.lead_id !== null) return false;
        conv.lead_id = leadId;
        return true;
      }
      return false;
    },
    // Doble del update CONDICIONAL de la ronda B1 (arreglo 1): comprueba el
    // paso esperado y escribe SIN ceder el control en medio (ningún `await`
    // entre la comprobación y la escritura), igual que el `update ... where
    // paso_actual = ...` de Postgres es atómico. Si cediera, el doble no
    // serviría para nada: las dos entregas concurrentes del test pasarían las
    // dos la comprobación.
    async reclamarPaso(id, cambios) {
      for (const conv of conversaciones.values()) {
        if (conv.id !== id) continue;
        // `pasoEsperado: null` reclama el ARRANQUE, y en la base eso es un
        // `is null`: aquí sale gratis porque la comparación con `null` ya hace
        // lo mismo, pero conviene tenerlo dicho.
        if (conv.paso_actual !== cambios.pasoEsperado) return false;
        if (cambios.estadoEsperado !== undefined && conv.estado !== cambios.estadoEsperado) return false;
        conv.paso_actual = cambios.pasoActual;
        conv.datos = cambios.datos;
        if (cambios.secuenciaId !== undefined) conv.secuencia_id = cambios.secuenciaId;
        if (cambios.estado !== undefined) conv.estado = cambios.estado;
        if (cambios.reanudarEn !== undefined) {
          conv.reanudar_en = cambios.reanudarEn ? cambios.reanudarEn.toISOString() : null;
        }
        return true;
      }
      return false;
    },
    async guardarEntrante({ conversacionId, wamid, origen }) {
      if (wamidsGuardados.has(wamid)) return { nuevo: false };
      wamidsGuardados.add(wamid);
      entrantes.push({ conversacionId, wamid, origen });
      return { nuevo: true };
    },
    async guardarEco({ conversacionId, wamid, texto, enviadoEn }) {
      if (wamidsGuardados.has(wamid)) return { nuevo: false };
      wamidsGuardados.add(wamid);
      ecos.push({ conversacionId, wamid, texto, enviadoEn });
      return { nuevo: true };
    },
    async guardarSaliente(input) {
      salientes.push({
        conversacionId: input.conversacionId,
        wamid: input.wamid,
        texto: input.texto,
        error: input.error,
        botones: input.botones,
        origen: input.origen,
      });
    },
    async setEstadoMensaje(wamid, estado) {
      estadosSeteados.push({ wamid, estado });
    },
    // Como la consulta real: recorre los salientes de la conversación del más
    // nuevo al más viejo y se para en el primero que no es del bot.
    async ultimaPreguntaDelBot(conversacionId) {
      for (const m of [...salientes].reverse()) {
        if (m.conversacionId !== conversacionId) continue;
        if (m.origen !== "bot") return null;
        if (m.botones && m.botones.length > 0) return m.wamid ? { wamid: m.wamid, botones: [...m.botones] } : null;
      }
      return null;
    },
    async buscarLeadPorTelefono(_marcaId, telefono) {
      const lead = leadsPorTelefono.get(telefono);
      return lead ? conDatosCompletos(lead) : null;
    },
    async crearLeadDeWhatsApp({ exclusiones, ...input }) {
      contadorLead += 1;
      const lead: LeadFalso = {
        id: `lead-${contadorLead}`,
        contacto: input.nombre,
        ...(input.negocio ? { negocio: input.negocio } : {}),
        tipo_negocio: input.tipoNegocio ?? null,
        // Como la RPC: un teléfono de las exclusiones nace excluido.
        excluido: !!exclusiones?.some((x) => x.telefono === (input.telefono ?? input.waId)),
      };
      leadsPorTelefono.set(input.telefono ?? input.waId, lead);
      // `exclusiones` se registra aparte: los tests de siempre comparan la
      // entrada del lead sin ellas.
      leadsCreados.push(input);
      exclusionesRecibidas.push(exclusiones);
      return conDatosCompletos(lead);
    },
    async listExclusiones() {
      return [];
    },
    async listSecuencias(marcaId) {
      return secuencias.filter((s) => s.marca_id === marcaId);
    },
    async marcasPorWaba(wabaId) {
      return marcasPorWaba.get(wabaId) ?? [];
    },
    async marcarDesconectada(marcaId, motivo) {
      desconexiones.push({ marcaId, motivo });
    },
    async setHistorialMarca(marcaId, estado) {
      estadosHistorial.push({ marcaId, estado });
    },
    // Comparte `wamidsGuardados` con entrantes y ecos: en la base es el mismo
    // índice único de `wamid`, así que un eco ya guardado no se duplica.
    async guardarHistorial({ conversacionId, mensajes }) {
      let nuevos = 0;
      for (const m of mensajes) {
        if (wamidsGuardados.has(m.wamid)) continue;
        wamidsGuardados.add(m.wamid);
        historial.push({ conversacionId, wamid: m.wamid, deNegocio: m.deNegocio, texto: m.texto });
        nuevos += 1;
      }
      return nuevos;
    },
    async guardarContactos(marcaId, lista) {
      for (const c of lista) contactos.set(clave(marcaId, c.waId), c.nombre);
    },
    async nombreDeContacto(marcaId, waId) {
      return contactos.get(clave(marcaId, waId)) ?? null;
    },
    async completarLead(leadId, cambios) {
      leadsCompletados.push({ leadId, cambios });
      for (const lead of leadsPorTelefono.values()) if (lead.id === leadId) Object.assign(lead, cambios);
    },
    async rellenarContactoLead(leadId, nombre) {
      contactosDeLead.push({ leadId, nombre });
      for (const lead of leadsPorTelefono.values()) if (lead.id === leadId) lead.contacto = nombre;
    },
  };

  return {
    deps,
    conversaciones,
    salientes,
    entrantes,
    ecos,
    leadsPorTelefono,
    leadsCreados,
    estadosSeteados,
    enviosMensajero,
    secuencias,
    actividades,
    fases,
    historial,
    exclusionesRecibidas,
    contactos,
    contactosDeLead,
    desconexiones,
    marcasPorWaba,
    estadosHistorial,
    leadsCompletados,
  };
}

/* Tests ------------------------------------------------------------------ */

describe("procesarWebhook", () => {
  it("un mensaje de anuncio crea lead, deja la conversación en bot y envía un texto", async () => {
    const { deps, conversaciones, salientes } = depsFalsas({ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] });

    const resultado = await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });

    expect(resultado).toEqual({ procesados: 1 });
    const conv = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(conv?.estado).toBe("bot");
    expect(conv?.lead_id).toBeTruthy();
    expect(salientes).toHaveLength(1);
    expect(salientes[0].error).toBeUndefined();
    expect(salientes[0].texto.length).toBeGreaterThan(0);
  });

  it("un reintento con el mismo wamid no envía una segunda vez", async () => {
    const { deps, salientes } = depsFalsas({ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });
    const segundo = await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });

    expect(segundo).toEqual({ procesados: 0 });
    expect(salientes).toHaveLength(1);
  });

  it("un cuerpo solo con statuses no escribe mensajes ni envía nada", async () => {
    const { deps, salientes, conversaciones, estadosSeteados } = depsFalsas();
    const cuerpo = sobreConStatuses([{ id: "wamid.SALIENTE", status: "delivered" }]);

    const resultado = await procesarWebhook({ cuerpo, deps });

    expect(resultado).toEqual({ procesados: 0 });
    expect(salientes).toHaveLength(0);
    expect(conversaciones.size).toBe(0);
    expect(estadosSeteados).toEqual([{ wamid: "wamid.SALIENTE", estado: "entregado" }]);
  });

  it("un fallo de envío no rompe el procesado", async () => {
    const { deps, salientes } = depsFalsas({ ...{ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] }, enviar: async () => ({ ok: false, error: "Authorization Error" }) });

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio(), deps })).resolves.toEqual({ procesados: 1 });
    expect(salientes[0].error).toBe("Authorization Error");
  });

  it("un mensaje sin referral y sin conversación previa no dispara ninguna autorespuesta", async () => {
    const { deps, salientes, conversaciones } = depsFalsas();
    const cuerpo = sobreConMensajes([
      { id: "wamid.LIBRE", from: "34660415514", timestamp: "1790000000", type: "text", text: { body: "hola" } },
    ]);

    const resultado = await procesarWebhook({ cuerpo, deps });

    expect(resultado).toEqual({ procesados: 1 });
    expect(salientes).toHaveLength(0);
    const conv = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(conv?.estado).toBe("humana");
  });

  // Cobertura extra del caso "responder": el teléfono ya es un lead (p.ej.
  // vino de otro canal) y llega un mensaje de anuncio sin conversación
  // previa. No debe crear un lead nuevo, y sí debe dejar rastro en su ficha
  // (Hallazgo 2 de la ronda de arreglos 1: "responder" no registraba nada).
  it("responder reutiliza el lead existente, no crea uno nuevo y registra actividad", async () => {
    const { deps, leadsPorTelefono, conversaciones } = depsFalsas({ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] });
    leadsPorTelefono.set("660415514", { id: "lead-preexistente" });
    const crearLeadDeWhatsAppSpy = vi.spyOn(deps, "crearLeadDeWhatsApp");

    await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });

    expect(crearLeadDeWhatsAppSpy).not.toHaveBeenCalled();
    const conv = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(conv?.lead_id).toBe("lead-preexistente");
    expect(conv?.estado).toBe("bot");
    expect(registrarActividadMock).toHaveBeenCalledWith(
      expect.objectContaining({ leadId: "lead-preexistente", tipo: "nota" }),
    );
  });

  // Cobertura extra de "guardar_respuesta": conversación en bot que recibe
  // una respuesta sin referral pasa a humana y queda como actividad del lead.
  it("guardar_respuesta pasa la conversación a humana y registra la nota en el lead", async () => {
    const { deps, conversaciones } = depsFalsas();
    await deps.crearConversacion({
      marcaId: MARCA.id,
      waId: "34660415514",
      leadId: "lead-1",
      estado: "bot",
      ventanaHasta: new Date(Date.now() + 1000 * 60 * 60),
    });

    const cuerpo = sobreConMensajes([
      { id: "wamid.RESPUESTA", from: "34660415514", timestamp: "1790000000", type: "text", text: { body: "Tengo un gimnasio" } },
    ]);
    const resultado = await procesarWebhook({ cuerpo, deps });

    expect(resultado).toEqual({ procesados: 1 });
    const conv = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(conv?.estado).toBe("humana");
    expect(registrarActividadMock).toHaveBeenCalledWith(
      expect.objectContaining({ leadId: "lead-1", tipo: "nota", nota: "Tengo un gimnasio" }),
    );
  });

  // Hallazgo I2 (Important) de la ronda de arreglos 2: si la marca no existe
  // (las migraciones son manuales, así que es el estado más probable el día
  // del despliegue) el fallo se PROPAGA para que la ruta responda 500 y Meta
  // reintente — antes se tragaba con un `{ procesados: 0 }` y un 200, y el
  // mensaje se perdía para siempre.
  it("si la marca no existe, propaga el fallo en vez de tragárselo", async () => {
    getMarcaPorSlugMock.mockResolvedValue(null);
    const { deps, salientes } = depsFalsas();

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio(), deps })).rejects.toThrow('no existe la marca "dinkbit"');
    expect(salientes).toHaveLength(0);
  });

  it("primer contacto sin anuncio de un lead conocido por teléfono registra actividad", async () => {
    const { deps, leadsPorTelefono } = depsFalsas();
    leadsPorTelefono.set("660415514", { id: "lead-conocido" });
    const cuerpo = sobreConMensajes([
      { id: "wamid.LIBRE2", from: "34660415514", timestamp: "1790000000", type: "text", text: { body: "hola, ya hablamos antes" } },
    ]);

    const resultado = await procesarWebhook({ cuerpo, deps });

    expect(resultado).toEqual({ procesados: 1 });
    expect(registrarActividadMock).toHaveBeenCalledWith(
      expect.objectContaining({ leadId: "lead-conocido", tipo: "nota", nota: "hola, ya hablamos antes" }),
    );
  });

  it("solo_guardar con conversación ya en humana no registra actividad otra vez", async () => {
    const { deps } = depsFalsas();
    await deps.crearConversacion({
      marcaId: MARCA.id,
      waId: "34660415514",
      leadId: "lead-1",
      estado: "humana",
      ventanaHasta: new Date(Date.now() + 1000 * 60 * 60),
    });
    registrarActividadMock.mockClear();

    const cuerpo = sobreConMensajes([
      { id: "wamid.OTRA", from: "34660415514", timestamp: "1790000000", type: "text", text: { body: "sigo aquí" } },
    ]);
    await procesarWebhook({ cuerpo, deps });

    expect(registrarActividadMock).not.toHaveBeenCalled();
  });

  // Hallazgo 1 (Critical) de la ronda de arreglos 1: un fallo ANTES de
  // guardar el mensaje (fase A) es reintentable y debe propagar, no
  // tragarse. `getConversacion` es lo primero que se llama.
  it("si getConversacion lanza, procesarWebhook propaga el fallo en vez de tragarlo", async () => {
    const { deps } = depsFalsas();
    deps.getConversacion = async () => {
      throw new Error("timeout de Supabase");
    };

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio(), deps })).rejects.toThrow("timeout de Supabase");
  });

  // Hallazgo 3 (Important): un fallo DESPUÉS de haber persistido el mensaje
  // (guardar el saliente, tras un envío que sí pudo tener éxito) es fase B:
  // nunca debe tumbar el procesado, solo queda registrado.
  it("si guardarSaliente lanza tras un envío con éxito, procesarWebhook no lanza y queda logueado", async () => {
    const { deps } = depsFalsas({ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] });
    deps.guardarSaliente = async () => {
      throw new Error("fallo guardando el saliente");
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio(), deps })).resolves.toEqual({ procesados: 1 });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // Hallazgo 4 (Important): dos entregas concurrentes del mismo mensaje de
  // anuncio no deben producir dos leads. El índice único (marca_id, wa_id)
  // de ventas_conversaciones es el mutex real: se simula la colisión en la
  // primera llamada a crearConversacion (como si la otra entrega ya hubiera
  // ganado la carrera e insertado la fila) y se comprueba que solo se crea
  // un lead y que la conversación reutilizada es la que "ganó".
  it("si crearConversacion choca con el índice único, relee la existente y no duplica el lead", async () => {
    const { deps, conversaciones, leadsPorTelefono } = depsFalsas();
    const crearConversacionOriginal = deps.crearConversacion;
    let primeraLlamada = true;
    deps.crearConversacion = async (input) => {
      if (primeraLlamada) {
        primeraLlamada = false;
        const conv: Conversacion = {
          id: "conv-ganadora",
          marca_id: input.marcaId,
          lead_id: null,
          wa_id: input.waId,
          estado: input.estado,
          ventana_hasta: input.ventanaHasta?.toISOString() ?? null,
          ultimo_mensaje_at: new Date().toISOString(),
          // Campos de la secuencia (tarea 5): sin uso en este test, se dejan en
          // su estado "todavía no ha empezado".
          secuencia_id: null,
          paso_actual: null,
          datos: {},
          reanudar_en: null,
        };
        conversaciones.set(`${input.marcaId}:${input.waId}`, conv);
        throw new Error("duplicate key value violates unique constraint");
      }
      return crearConversacionOriginal(input);
    };

    const resultado = await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });

    expect(resultado).toEqual({ procesados: 1 });
    expect(leadsPorTelefono.size).toBe(1);
    const conv = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(conv?.id).toBe("conv-ganadora");
    expect(conv?.lead_id).toBeTruthy();
  });

  // Hallazgo I1 (Important) de la ronda de arreglos 2: la ventana nunca se
  // encoge. Secuencia exacta del hallazgo: mensaje de anuncio en T (ventana a
  // T+72h), luego una respuesta en T+2h que ya NO trae `referral` (se
  // recalcularía a T+26h sin el arreglo). La ventana debe seguir siendo la
  // de 72h ganada por el anuncio.
  it("la ventana no se encoge: una respuesta sin referral no reduce la ventana de 72h ganada por el anuncio", async () => {
    const { deps, conversaciones } = depsFalsas();
    const inicioSegundos = 1790000000;

    const cuerpoAnuncio = sobreConMensajes([mensajeDeAnuncio({ timestamp: String(inicioSegundos) })]);
    await procesarWebhook({ cuerpo: cuerpoAnuncio, deps });

    const trasAnuncio = conversaciones.get(`${MARCA.id}:34660415514`);
    const ventanaTrasAnuncio = new Date(trasAnuncio!.ventana_hasta!).getTime();
    expect(ventanaTrasAnuncio).toBe((inicioSegundos + 72 * 60 * 60) * 1000);
    // Copia por valor ANTES del segundo webhook: `actualizarConversacion` de
    // `depsFalsas()` muta el objeto almacenado EN SITIO, así que
    // `conversaciones.get(...)` tras la segunda llamada devolvería la MISMA
    // referencia que `trasAnuncio`. Comparar contra esa referencia mutada
    // haría que la aserción de más abajo compare un campo consigo mismo y
    // pase siempre, sin vigilar nada. `esperado` congela el string tal como
    // quedó tras el anuncio.
    const esperado = trasAnuncio!.ventana_hasta;

    // Respuesta 2h más tarde, sin referral: la conversación está en "bot" y
    // trae texto, así que decidir() la clasifica como "guardar_respuesta".
    const cuerpoRespuesta = sobreConMensajes([
      {
        id: "wamid.RESPUESTA_SIN_REFERRAL",
        from: "34660415514",
        timestamp: String(inicioSegundos + 2 * 60 * 60),
        type: "text",
        text: { body: "Tengo un gimnasio" },
      },
    ]);
    await procesarWebhook({ cuerpo: cuerpoRespuesta, deps });

    const trasRespuesta = conversaciones.get(`${MARCA.id}:34660415514`);
    expect(trasRespuesta?.estado).toBe("humana");
    expect(trasRespuesta?.ventana_hasta).toBe(esperado);
  });

  /* Tarea 7: arrancar la secuencia con un lead de anuncio ------------------ */

  it("arranca la secuencia que sirve al anuncio y manda su primer paso", async () => {
    const { deps, salientes, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: ["AD1"], pasos: SECUENCIA_MINIMA }],
    });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    expect(salientes[0].texto).toContain("¿Qué te pasa?");
    const conv = [...conversaciones.values()][0];
    expect(conv.secuencia_id).toBe("s1");
    expect(conv.paso_actual).toBe("problemas");
    // Hallazgo 3 (ronda de arreglos 1): un paso CON botones se manda con
    // `enviarBotones`, con los mismos rótulos que declara el paso — no con
    // `enviarTexto`, que perdería los botones sin que ningún test lo notara.
    expect(enviosMensajero).toHaveLength(1);
    expect(enviosMensajero[0].metodo).toBe("botones");
    expect(enviosMensajero[0].opciones).toEqual(["Faltan pacientes", "No vuelven", "Boca a boca"]);
    // Y se guardan con el saliente: la bandeja solo puede enseñar lo que
    // quedó en la base, y sin esto no había forma de saber qué opciones vio.
    expect(salientes[0].botones).toEqual(["Faltan pacientes", "No vuelven", "Boca a boca"]);
  });

  it("sin secuencia que sirva al anuncio, pasa a humana sin mandar nada (también en Dinkbit)", async () => {
    // Hasta el 27-10-2026 aquí salía un respaldo fijo (el saludo de Growth
    // para clínicas) y le llegó a un distribuidor que venía de otro anuncio.
    const { deps, salientes, conversaciones } = depsFalsas({ secuencias: [] });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    expect(salientes).toHaveLength(0);
    expect(conversaciones.get(`${MARCA.id}:34660415514`)?.estado).toBe("humana");
    warnSpy.mockRestore();
  });

  it("un clic de otro anuncio sin secuencia no avanza el guion anterior ni manda nada", async () => {
    // El mismo teléfono clicó el anuncio de psicología (quedó el puntero) y
    // hoy clica otro que ninguna secuencia sirve: pasa a una persona, y la
    // pulsación siguiente de un botón viejo no avanza el guion de psicología.
    const { deps, conversaciones, salientes } = depsFalsas({
      secuencias: [{ id: "s-psico", estado: "activa", anuncios: ["AD-PSICO"], pasos: SECUENCIA_PSICOLOGIA }],
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD-PSICO"), deps });
    const conv = [...conversaciones.values()][0];
    expect(conv.secuencia_id).toBe("s-psico");

    const segundoClic = sobreConMensajes([
      mensajeDeAnuncio({ id: "wamid.ANUNCIO.2", referral: { source_id: "AD-SIN-MAPEAR", headline: "Otra campaña" } }),
    ]);
    await procesarWebhook({ cuerpo: segundoClic, deps });
    expect(salientes).toHaveLength(1);
    expect(conv.estado).toBe("humana");

    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_2", "Vienen 1 vez y ya"), deps });
    expect(salientes).toHaveLength(1);
    expect(conv.datos.problema_principal).toBeUndefined();
    warnSpy.mockRestore();
  });

  it("una variable sin valor deja el hueco visible y sigue", async () => {
    // El lead de WhatsApp no trae ciudad. El mensaje debe salir igual.
    const { deps, salientes, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: [], pasos: SECUENCIA_CON_CIUDAD }],
    });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    expect(salientes).toHaveLength(1);
    expect(salientes[0].texto).toContain("{{ciudad}}");
    // Hallazgo 3 (ronda de arreglos 1): la otra mitad de la decisión — un
    // paso SIN botones se manda con `enviarTexto`, no con `enviarBotones`.
    expect(enviosMensajero[0].metodo).toBe("texto");
  });

  // Hallazgo 1 (Important, ronda de arreglos 1): el contexto del motor debe
  // llevar los datos del lead cuando existen, no solo marca/remitente — si
  // no, `{{contacto}}` saldría en blanco para siempre incluso para un lead
  // que ya tiene su nombre en la base.
  it("un lead con contacto conocido renderiza su nombre en vez del hueco", async () => {
    const { deps, leadsPorTelefono, salientes } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: [], pasos: SECUENCIA_CON_CONTACTO }],
    });
    leadsPorTelefono.set("660415514", { id: "lead-conocido", contacto: "Ana" });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    expect(salientes[0].texto).toBe("Hola Ana");
    expect(salientes[0].texto).not.toContain("{{contacto}}");
  });

  // Hallazgo 2 (Important, ronda de arreglos 1): si el mensaje SÍ se envía
  // pero guardar dónde quedó la secuencia falla, `paso_actual` se queda en
  // null — que es exactamente "secuencia terminada" — y la idempotencia por
  // wamid impide que un reintento de Meta lo repare nunca. La conversación
  // debe pasar a `humana` para que se note en la bandeja, no desaparecer.
  // Desde la ronda C el arranque RECLAMA antes de enviar, así que este fallo
  // ocurre ANTES de que el lead reciba nada: no hay mensaje que no se pueda
  // deshacer, pero tampoco lo va a haber nunca (la idempotencia por wamid
  // impide que un reintento de Meta lo repare). La conversación pasa a `humana`
  // para que se note en la bandeja, no desaparecer.
  it("si falla reclamar el arranque de la secuencia, la conversación pasa a humana sin enviar nada", async () => {
    const { deps, conversaciones, salientes } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: ["AD1"], pasos: SECUENCIA_MINIMA }],
    });
    // Falla SOLO el reclamo; el intento de recuperación (que también usa
    // `reclamarPaso`, condicionado al mismo puntero) sí funciona. Es lo que pasa
    // con un hipo puntual, que es el caso realista.
    //
    // RELAJACIÓN CONSCIENTE respecto a la versión anterior de este test, que
    // hacía lanzar `reclamarPaso` SIEMPRE: desde que el recovery va también por
    // `reclamarPaso` (para no pisar el avance de la entrega ganadora), un
    // `reclamarPaso` roto de forma DURADERA deja la conversación en `bot` en vez
    // de en `humana`, y ningún test lo cubre. Es el precio de condicionar el
    // recovery, y se acepta porque ese caso significa que la base no responde
    // —`actualizarConversacion` tampoco funcionaría— y el mensaje siguiente del
    // lead lo recoge: sin puntero nuevo, cae por el camino que pasa a `humana`.
    const reclamarOriginal = deps.reclamarPaso;
    let intentos = 0;
    deps.reclamarPaso = async (id, cambios) => {
      intentos += 1;
      if (intentos === 1) throw new Error("fallo reclamando el arranque de la secuencia");
      return reclamarOriginal(id, cambios);
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps })).resolves.toEqual({ procesados: 1 });

    expect(salientes).toHaveLength(0);
    const conv = [...conversaciones.values()][0];
    expect(conv.secuencia_id).toBeNull();
    expect(conv.estado).toBe("humana");
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // La otra mitad del reordenado: si el envío falla DESPUÉS de reclamar, el
  // puntero ya está escrito y nadie lo va a reintentar, así que la conversación
  // tiene que acabar en manos de una persona igualmente.
  it("si falla el envío del primer paso ya reclamado, la conversación pasa a humana", async () => {
    const { deps, conversaciones } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: ["AD1"], pasos: SECUENCIA_MINIMA }],
    });
    deps.guardarSaliente = async () => {
      throw new Error("fallo guardando el saliente");
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps })).resolves.toEqual({ procesados: 1 });

    const conv = [...conversaciones.values()][0];
    expect(conv.estado).toBe("humana");
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  /* Tarea 8: la respuesta del lead avanza la secuencia --------------------- */

  it("el botón pulsado lleva a su rama", async () => {
    const { deps, salientes } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_2", "Vienen 1 vez y ya"), deps });

    expect(salientes[1].texto).toContain("cierre dos");
  });

  it("un reintento de Meta no avanza la secuencia dos veces", async () => {
    const { deps, salientes } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    const pulsacion = sobrePulsacion("opcion_2", "Vienen 1 vez y ya");
    await procesarWebhook({ cuerpo: pulsacion, deps });
    await procesarWebhook({ cuerpo: pulsacion, deps });

    expect(salientes).toHaveLength(2);
  });

  it("texto libre con botones delante para la secuencia y avisa", async () => {
    const { deps, conversaciones, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobreTexto("prefiero que me llaméis"), deps });

    const conv = [...conversaciones.values()][0];
    expect(conv.estado).toBe("humana");
    // "Respuesta libre" (no "Avisar"): este aviso es la frase completa que
    // ya redacta `simulador.ts` (ronda de arreglos 2 sobre 3ce8299) — ver
    // `fraseDeAviso` en procesar.ts.
    expect(actividades.some((a) => a.nota.includes("Respuesta libre"))).toBe(true);
  });

  it("si el paso guardado ya no existe, termina con aviso en vez de romper", async () => {
    // Pasa cuando alguien edita la secuencia con conversaciones en vuelo.
    const { deps, conversaciones, secuencias } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    secuencias[0].pasos = SECUENCIA_SIN_ESE_PASO;

    await expect(
      procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps }),
    ).resolves.toBeDefined();
    expect([...conversaciones.values()][0].estado).toBe("humana");
  });

  /* Ronda de arreglos 1 de la tarea 8 ---------------------------------------- */

  // Hallazgo 1 (Critical): un botón fuera de rango (la secuencia se editó
  // con menos botones que los que el lead tiene delante) dejaba la
  // conversación en "bot" para siempre, sin mensaje, sin aviso y sin ni un
  // log — el lead se quedaba esperando una respuesta que no iba a llegar.
  it("un botón fuera de rango pasa a humana y avisa en la ficha, no deja la conversación muda", async () => {
    const { deps, conversaciones, secuencias, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    // La secuencia se edita con menos botones mientras la conversación sigue
    // en vuelo: el lead tiene delante un mensaje con dos botones, pero ahora
    // el paso solo tiene uno.
    secuencias[0].pasos = SECUENCIA_MENOS_BOTONES;

    await expect(
      procesarWebhook({ cuerpo: sobrePulsacion("opcion_2", "Vienen 1 vez y ya"), deps }),
    ).resolves.toBeDefined();

    expect([...conversaciones.values()][0].estado).toBe("humana");
    // "La secuencia se detuvo" (no "Avisar"): `avanzada.motivo` es la frase
    // de continuación de `avanzarSecuencia`, no un aviso completo (ronda de
    // arreglos 2 sobre 3ce8299) — ver `fraseDeAviso` en procesar.ts.
    expect(actividades.some((a) => a.nota.includes("La secuencia se detuvo"))).toBe(true);
  });

  // Hallazgo 2 (Important): cuando no hay nada que avanzar porque la
  // secuencia ya no existe o no parsea, antes solo quedaba un
  // `console.error` — la comercial abría la ficha sin saber qué había
  // pasado. Ahora tiene que quedar una nota.
  it("si la secuencia ya no está entre las de la marca, pasa a humana y deja el motivo en la ficha", async () => {
    const { deps, conversaciones, secuencias, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    // La fila desaparece de la lista de secuencias de la marca (borrada),
    // como si `listSecuencias` ya no la trajera.
    secuencias.length = 0;

    await expect(
      procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps }),
    ).resolves.toBeDefined();

    expect([...conversaciones.values()][0].estado).toBe("humana");
    expect(actividades.some((a) => a.nota.includes("La secuencia se detuvo"))).toBe(true);
  });

  it("si la secuencia guardada no parsea, pasa a humana y deja el motivo en la ficha", async () => {
    const { deps, conversaciones, secuencias, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    // Forma inválida: le falta "pasos". `parsearSecuencia` la rechaza.
    secuencias[0].pasos = { version: 1, inicio: "inicio" };

    await expect(
      procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps }),
    ).resolves.toBeDefined();

    expect([...conversaciones.values()][0].estado).toBe("humana");
    expect(actividades.some((a) => a.nota.includes("La secuencia se detuvo"))).toBe(true);
  });

  /* Tarea 9: avisos, fases y fin de conversación --------------------------- */

  it("un aviso del guion registra actividad y pasa la conversación a humana", async () => {
    const { deps, conversaciones, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps });
    expect(actividades.filter((a) => a.tipo === "nota")).toHaveLength(1);
    expect([...conversaciones.values()][0].estado).toBe("humana");
  });

  it("una ruta que cambia de fase mueve el lead", async () => {
    const { deps, fases } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps });
    expect(fases).toContainEqual({ leadId: "lead-1", fase: "interesado" });
  });

  it("una conversación terminada no vuelve a responder", async () => {
    const { deps, salientes } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps });
    const antes = salientes.length;
    await procesarWebhook({ cuerpo: sobreTexto("¿hola?"), deps });
    expect(salientes).toHaveLength(antes);
  });

  // Cobertura extra (no está en el brief, pero es el mismo bug con otra
  // causa): igual que un aviso, una secuencia rota/borrada también deja la
  // conversación en "humana" con `paso_actual` sin limpiar antes de esta
  // tarea. Sin limpiarlo, un segundo mensaje suelto del lead volvía a
  // clasificar la conversación como "bot" (el switch de `procesarMensaje`
  // solo mira `secuencia_id && paso_actual`) y volvía a intentar avanzar la
  // MISMA secuencia rota, duplicando el aviso en la ficha del lead.
  it("una secuencia rota no reintenta ni duplica el aviso en un segundo mensaje suelto", async () => {
    const { deps, conversaciones, secuencias, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    secuencias.length = 0;
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps });
    expect(actividades.filter((a) => a.nota.includes("La secuencia se detuvo")).length).toBe(1);

    await procesarWebhook({ cuerpo: sobreTexto("¿hola?"), deps });

    expect([...conversaciones.values()][0].estado).toBe("humana");
    expect(actividades.filter((a) => a.nota.includes("La secuencia se detuvo")).length).toBe(1);
  });

  /* Ronda de arreglos 1 de la tarea 9 --------------------------------------- */

  // Hallazgo 1 (Important): una ruta que SOLO cambia de fase (sin `avisar`)
  // llamaba a `avisarComercial` con `tipo: "nota"` y `nota: null` — la RPC
  // (`ventas_registrar_actividad`) inserta esa nota vacía Y, por separado, la
  // entrada `cambio_fase` que le corresponde por la fase, así que la ficha
  // del lead acababa con dos apuntes para un único cambio. Un apunte, nunca
  // dos, y nunca uno en blanco.
  //
  // El tipo lo decide LA FASE, no si hay frase (ronda D, hallazgo 3): con
  // `tipo: "nota"` y `faseNueva`, la RPC insertaba la nota Y ADEMÁS una
  // `cambio_fase` en blanco, o sea dos apuntes para un solo cierre de guion. El
  // doble de `registrarActividad` de este fichero modela ese doble insert, así
  // que `actividades` cuenta FILAS DE LA FICHA y esta aserción sí lo detecta.
  it("una ruta que solo cambia de fase deja UNA nota, nunca una en blanco", async () => {
    const { deps, actividades } = depsFalsas({ secuencias: [SECUENCIA_SOLO_FASE] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps });

    expect(registrarActividadMock).toHaveBeenCalledTimes(1);
    const notas = actividades.filter((a) => a.tipo === "nota");
    expect(notas).toHaveLength(1);
    expect(notas[0].nota).toBe(
      "El lead respondió: «Vienen bastante». El guion no contestó a esa opción: revisa ese camino.",
    );
    // Ninguna fila de nota vacía: es lo que arregló la tarea 9.
    expect(actividades.some((a) => a.tipo === "nota" && !a.nota)).toBe(false);
  });

  // Hallazgo 2 (Important): la nota de `avisarComercial` explicaba POR QUÉ
  // se avisa o a qué fase se movió el lead, pero no QUÉ contestó — el dato
  // que más le importa a una comercial que abre la ficha para llamar.
  it("la nota que avisa a la comercial incluye qué respondió el lead", async () => {
    const { deps, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps });

    const nota = actividades.find((a) => a.nota.includes("Avisar"))?.nota;
    expect(nota).toContain("Huecos en la agenda");
  });

  // Mismo hallazgo, pero para una ruta que solo mueve la fase: aunque no hay
  // motivo que avisar, la nota de `cambio_fase` tiene que dejar igualmente
  // constancia de qué contestó el lead (decisión del brief: el hallazgo 2 se
  // cierra también para "solo se mueve la fase", no solo para "se avisa").
  it("la nota de un cambio de fase sin aviso también incluye qué respondió el lead", async () => {
    const { deps, actividades } = depsFalsas({ secuencias: [SECUENCIA_SOLO_FASE] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps });

    expect(actividades[0]?.nota).toContain("Vienen bastante");
  });

  /* Ronda de arreglos 2 sobre el commit 3ce8299 ------------------------------ */

  // Hallazgo Important: `motivo` servía a dos lectores con formas
  // incompatibles — los `avisos` de `simulador.ts` son frases COMPLETAS
  // («Avisar a la comercial»), y `notaAvisoComercial` les anteponía OTRA VEZ
  // "Avisar a la comercial: " como si fueran una frase de continuación. En
  // el camino más común (una ruta que cierra con `avisar: true`, sin más
  // texto) eso deja la frase duplicada literalmente. Es EL camino, no un
  // caso raro: todo cierre de una secuencia real pasa por aquí.
  it("un cierre con avisar no duplica «Avisar a la comercial» en la nota", async () => {
    const { deps, actividades } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Huecos en la agenda"), deps });

    const nota = actividades.find((a) => a.nota.includes("Avisar"))?.nota ?? "";
    expect(nota.match(/Avisar a la comercial/g)).toHaveLength(1);
  });

  // Mismo hallazgo, la otra mitad: los `motivo` de `avanzarSecuencia` son
  // frases de CONTINUACIÓN en minúscula, pensadas para encajar detrás de
  // `[whatsapp] ${motivo}, se pasa a humana` en un log — no frases
  // independientes. La nota tiene que introducirlas con un cierre propio en
  // vez de heredar el prefijo "Avisar a la comercial:", que dejaría una
  // minúscula justo tras un punto.
  it("un botón fuera de rango redacta la nota como una frase propia, no con el prefijo de avisar", async () => {
    const { deps, actividades, secuencias } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    secuencias[0].pasos = SECUENCIA_MENOS_BOTONES;

    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_2", "Vienen 1 vez y ya"), deps });

    expect(actividades[0]?.nota).toBe(
      'El lead respondió: «Vienen 1 vez y ya». La secuencia se detuvo: el lead pulsó una opción que ya no existe en el paso actual de la secuencia.',
    );
  });

  /* Ronda B1 ---------------------------------------------------------------- */

  // Arreglo 1 (Important): el gate por wamid cubre el REINTENTO del mismo
  // mensaje, pero no dos mensajes DISTINTOS del lead entregados a la vez (toca
  // el mismo botón dos veces en un segundo y Meta manda los dos POST en
  // paralelo). Ambas entregas leen el mismo `paso_actual` y ambas avanzan
  // desde él: el lead recibe el mensaje de cierre DOS veces, y además se
  // duplican la nota en la ficha y el cambio de fase. La segunda entrega tiene
  // que perder la carrera al reclamar el paso y cortar sin enviar nada.
  it("dos entregas concurrentes del mismo botón solo mandan un cierre y una nota", async () => {
    const { deps, salientes, actividades, fases } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    expect(salientes).toHaveLength(1);

    // En vuelo a la vez, dos wamid distintos, el mismo botón: es lo que hace
    // Meta cuando el lead pulsa dos veces seguidas.
    await Promise.all([
      procesarWebhook({ cuerpo: sobrePulsacionConWamid("wamid.CARRERA.1", "opcion_1", "Vienen bastante"), deps }),
      procesarWebhook({ cuerpo: sobrePulsacionConWamid("wamid.CARRERA.2", "opcion_1", "Vienen bastante"), deps }),
    ]);

    expect(salientes.filter((s) => s.texto.includes("cierre uno"))).toHaveLength(1);
    expect(actividades.filter((a) => a.tipo === "nota")).toHaveLength(1);
    expect(fases).toEqual([{ leadId: "lead-1", fase: "interesado" }]);
  });

  // Arreglo 2 (Important): el spec define `reanudar_en` como «solo se escribe
  // si una ruta usa `esperar_dias`… sirve para que una persona vea que hay una
  // conversación parada esperando», y esa escritura no existía. Sin cron que
  // reanude nada, una espera dejaba la conversación en `bot`, sin mensaje, sin
  // nota y sin `reanudar_en`: el lead se quedaba mudo para siempre.
  it("una ruta con esperar_dias anota reanudar_en, entrega la conversación y deja nota", async () => {
    const { deps, conversaciones, actividades, salientes } = depsFalsas({ secuencias: [SECUENCIA_CON_ESPERA] });
    const ahora = new Date("2026-09-25T10:00:00.000Z");

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps, ahora });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Ahora no"), deps, ahora });

    const conv = [...conversaciones.values()][0];
    // Los 7 días contados desde `ahora`: es lo que una comercial ve en el
    // panel para saber desde cuándo está parada.
    expect(conv.reanudar_en).toBe("2026-10-02T10:00:00.000Z");
    expect(conv.estado).toBe("humana");
    expect(conv.paso_actual).toBeNull();
    // La espera no manda nada: sigue estando solo el primer paso de la secuencia.
    expect(salientes).toHaveLength(1);
    expect(actividades).toHaveLength(1);
    expect(actividades[0].nota).toBe(
      "El lead respondió: «Ahora no». La secuencia quedó esperando 7 días: no hay envío automático que la reanude, la retoma una persona.",
    );
  });

  /* Ronda C: lo que encontró la review de la ronda B --------------------- */

  // La RED DE SEGURIDAD contra el cierre en silencio. `validarSecuencia` no
  // marca este guion (su regla 10 solo aplica a secuencias que avisan en algún
  // camino, para no poner en rojo cada secuencia nueva del editor), así que se
  // puede activar desde el panel. Sin la red, el lead pulsaba el botón y NO
  // PASABA NADA: ni respuesta, ni apunte en la ficha, ni nadie a quien
  // llamarle — el mismo silencio del Critical de esta rama.
  it("un cierre que no manda nada ni avisa se entrega a una persona con su nota", async () => {
    const SECUENCIA_MUDA: SecuenciaFalsa = {
      id: "s-muda",
      estado: "activa",
      anuncios: ["AD1"],
      pasos: {
        version: 1,
        inicio: "inicio",
        pasos: {
          inicio: {
            tipo: "mensaje",
            texto: "¿Te interesa?",
            botones: [{ texto: "No, gracias", ruta: { terminar: true } }],
          },
        },
      },
    };
    const { deps, conversaciones, actividades, salientes } = depsFalsas({ secuencias: [SECUENCIA_MUDA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "No, gracias"), deps });

    const conv = [...conversaciones.values()][0];
    expect(conv.estado).toBe("humana");
    expect(conv.paso_actual).toBeNull();
    // La pulsación no manda nada: sigue estando solo el primer paso.
    expect(salientes).toHaveLength(1);
    expect(actividades).toHaveLength(1);
    expect(actividades[0].nota).toBe(
      "El lead respondió: «No, gracias». El guion no contestó a esa opción: revisa ese camino.",
    );
  });

  // Un cierre CON fase de descarte sí puede terminar en silencio: el lead dijo
  // que no y queda registrado. Entregarlo a una persona sería mandarle a llamar
  // a quien acaba de pedir que no le llamen.
  it("un cierre con fase de descarte termina sin traspaso, solo registrando la fase", async () => {
    const SECUENCIA_DESCARTE: SecuenciaFalsa = {
      id: "s-descarte",
      estado: "activa",
      anuncios: ["AD1"],
      pasos: {
        version: 1,
        inicio: "inicio",
        pasos: {
          inicio: {
            tipo: "mensaje",
            texto: "¿Te interesa?",
            botones: [{ texto: "No me llaméis", ruta: { fase: "no_interesa", terminar: true } }],
          },
        },
      },
    };
    const { deps, conversaciones, actividades, fases } = depsFalsas({ secuencias: [SECUENCIA_DESCARTE] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "No me llaméis"), deps });

    const conv = [...conversaciones.values()][0];
    expect(conv.estado).toBe("bot");
    expect(fases).toEqual([{ leadId: "lead-1", fase: "no_interesa" }]);
    expect(actividades).toHaveLength(1);
    // Sin la frase de «se cerró sin contestar nada»: no hay hueco que revisar.
    expect(actividades[0].nota).toBe("El lead respondió: «No me llaméis».");
    // Y como no hay frase de aviso, el apunte va como `cambio_fase`: así la RPC
    // deja UNA entrada en la ficha en vez de una nota más su cambio de fase.
    expect(registrarActividadMock).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: "cambio_fase", faseNueva: "no_interesa" }),
    );
  });

  // El arranque tenía el mismo agujero que el avance: enviaba y luego guardaba
  // el puntero con un update ciego. Dos entregas concurrentes (el lead toca
  // «Enviar» dos veces sobre el mensaje prerrellenado del anuncio) mandaban el
  // primer paso DOS veces y el lead se quedaba con dos juegos de botones.
  it("dos entregas concurrentes del mismo clic de anuncio solo mandan un primer paso", async () => {
    const { deps, salientes, conversaciones } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await Promise.all([
      procesarWebhook({ cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.AD.1", referral: { source_id: "AD1" } })]), deps }),
      procesarWebhook({ cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.AD.2", referral: { source_id: "AD1" } })]), deps }),
    ]);

    expect(salientes).toHaveLength(1);
    expect(conversaciones.size).toBe(1);
    expect([...conversaciones.values()][0].paso_actual).toBe("inicio");
    warnSpy.mockRestore();
  });

  // Ronda D, hallazgo 1: el reclamo del arranque condicionaba a `paso_actual is
  // null`, y este camino se recorre SIEMPRE que el mensaje trae `referral`
  // (`decidir` no mira el puntero). Un lead que clicó un anuncio y no pulsó
  // ningún botón tiene el puntero puesto, así que al volver a clicar el reclamo
  // no encajaba y NO SE ENVIABA NADA: ni el guion ni el respaldo. Un clic pagado
  // contestado con silencio, y peor que antes del arreglo.
  it("un re-clic de anuncio sobre una conversación con puntero arranca su secuencia", async () => {
    const DENTAL: SecuenciaFalsa = { id: "s-dental", estado: "activa", anuncios: ["AD-DENTAL"], pasos: SECUENCIA_MINIMA };
    const PSICO: SecuenciaFalsa = {
      id: "s-psico",
      estado: "activa",
      anuncios: ["AD-PSICO"],
      pasos: {
        version: 1,
        inicio: "inicio",
        pasos: {
          inicio: {
            tipo: "mensaje",
            texto: "Hola, soy de psicología",
            botones: [{ texto: "Huecos en la agenda", ruta: { avisar: true, fase: "interesado", ir_a: "fin" } }],
          },
          fin: { tipo: "mensaje", texto: "Te escribe mi compañera.", botones: [], ruta: { terminar: true } },
        },
      },
    };
    const { deps, salientes, conversaciones } = depsFalsas({ secuencias: [DENTAL, PSICO] });

    await procesarWebhook({
      cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.C1", referral: { source_id: "AD-DENTAL" } })]),
      deps,
    });
    expect(salientes).toHaveLength(1);
    // El puntero queda puesto: es la condición que hacía fallar el reclamo.
    expect([...conversaciones.values()][0].paso_actual).not.toBeNull();

    // El lead no pulsa nada y clica otro anuncio. Tiene que recibir el primer
    // paso de LA SECUENCIA NUEVA, y la conversación queda colgada de esa.
    await procesarWebhook({
      cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.C2", referral: { source_id: "AD-PSICO" } })]),
      deps,
    });

    expect(salientes).toHaveLength(2);
    expect(salientes[1].texto).toBe("Hola, soy de psicología");
    const conv = [...conversaciones.values()][0];
    expect(conv.secuencia_id).toBe("s-psico");
    expect(conv.paso_actual).toBe("inicio");
  });

  // Ronda E, Important 3: condicionar el reclamo al puntero leído arregló el
  // silencio del re-clic, pero dejó de serializar el DOBLE ENVÍO — el lead toca
  // «Enviar» dos veces sobre el mensaje prerrellenado del anuncio, con dos
  // wamid distintos, y recibía el primer paso dos veces: dos juegos de botones
  // idénticos y indistinguibles. Ni siquiera hacía falta concurrencia.
  it("dos envíos del mismo clic de anuncio no repiten el primer paso", async () => {
    const { deps, salientes, conversaciones } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await procesarWebhook({
      cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.E1", referral: { source_id: "AD1" } })]),
      deps,
    });
    await procesarWebhook({
      cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.E2", referral: { source_id: "AD1" } })]),
      deps,
    });

    expect(salientes).toHaveLength(1);
    expect(conversaciones.size).toBe(1);
    warnSpy.mockRestore();
  });

  // Ronda E, bloqueante 1: con `tipo: "cambio_fase"` la RPC se salta la fila de
  // la nota SIEMPRE y solo escribe la de fase `if p_fase_nueva <> v_lead.fase`,
  // así que sobre un lead que YA está en la fase destino no escribía NADA y la
  // frase se tiraba. Le pasa a la secuencia sembrada sin que nadie escriba nada
  // raro: basta que el lead vuelva a clicar el anuncio y a pulsar su botón.
  it("un lead que ya está en la fase destino sigue dejando su apunte en la ficha", async () => {
    const { deps, actividades, conversaciones } = depsFalsas({ secuencias: [SECUENCIA_ACTIVA] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Vienen bastante"), deps });
    const apuntesPrimeraVuelta = actividades.length;
    expect(actividades.some((a) => a.nota.includes("Vienen bastante"))).toBe(true);

    // Segunda vuelta: el lead ya es `interesado`. Se le deja volver a arrancar
    // (conversación en `humana` y puntero limpio tras el aviso anterior).
    await deps.actualizarConversacion([...conversaciones.values()][0].id, { estado: "bot", datos: {} });
    await procesarWebhook({
      cuerpo: sobreConMensajes([mensajeDeAnuncio({ id: "wamid.VUELTA", referral: { source_id: "AD1" } })]),
      deps,
    });
    await procesarWebhook({ cuerpo: sobrePulsacionConWamid("wamid.B2", "opcion_1", "Vienen bastante"), deps });

    // Lo que importa: el segundo paso por el guion TAMBIÉN deja rastro, aunque
    // la fase no se mueva porque ya estaba donde tenía que estar.
    expect(actividades.length).toBeGreaterThan(apuntesPrimeraVuelta);
    expect(actividades.filter((a) => a.nota.includes("Vienen bastante"))).toHaveLength(2);
  });

  // Ronda D, hallazgo 7: la espera de la secuencia anterior no puede sobrevivir
  // a un re-arranque, o `reanudar_en` señalaría como «parada esperando» una
  // conversación que está corriendo.
  it("un re-arranque borra el reanudar_en de la secuencia anterior", async () => {
    const { deps, conversaciones } = depsFalsas({
      secuencias: [{ id: "s1", estado: "activa", anuncios: ["AD1"], pasos: SECUENCIA_MINIMA }],
    });
    const conv = await deps.crearConversacion({
      marcaId: MARCA.id,
      waId: "34660415514",
      leadId: "lead-viejo",
      estado: "humana",
      ventanaHasta: new Date(Date.now() + 1000 * 60 * 60),
    });
    await deps.actualizarConversacion(conv.id, { reanudarEn: new Date("2026-10-02T10:00:00.000Z"), datos: {} });
    expect(conversaciones.get(`${MARCA.id}:34660415514`)?.reanudar_en).toBe("2026-10-02T10:00:00.000Z");

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    expect(conversaciones.get(`${MARCA.id}:34660415514`)?.reanudar_en).toBeNull();
  });

  // Hallazgo 2 de la review de la ronda B: cuando `reclamarPaso` LANZA, el
  // recovery pasaba la conversación a `humana` con un update CIEGO. Si la otra
  // entrega concurrente ya había reclamado y avanzado, ese update le borraba el
  // puntero: el lead acababa de recibir un paso con botones, los pulsaba, y con
  // `paso_actual` en `null` no se avanzaba nada ni quedaba nota. O sea que un
  // hipo de red en la entrega PERDEDORA se llevaba por delante a la ganadora.
  it("un fallo al reclamar en la entrega perdedora no borra el avance de la ganadora", async () => {
    const SECUENCIA_DOS_PASOS: SecuenciaFalsa = {
      id: "s-dos",
      estado: "activa",
      anuncios: ["AD1"],
      pasos: {
        version: 1,
        inicio: "inicio",
        pasos: {
          inicio: {
            tipo: "mensaje",
            texto: "¿Cuál es tu problema?",
            botones: [{ texto: "Faltan pacientes", ruta: { ir_a: "p2" } }],
          },
          p2: {
            tipo: "mensaje",
            texto: "¿Y cuántos al mes?",
            botones: [{ texto: "Menos de 10", ruta: { avisar: true, terminar: true } }],
          },
        },
      },
    };
    const { deps, conversaciones, salientes } = depsFalsas({ secuencias: [SECUENCIA_DOS_PASOS] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });

    // La primera pulsación que llegue gana; la segunda falla al reclamar.
    const reclamarOriginal = deps.reclamarPaso;
    let intentos = 0;
    deps.reclamarPaso = async (id, cambios) => {
      intentos += 1;
      if (intentos === 2) throw new Error("hipo de red al reclamar");
      return reclamarOriginal(id, cambios);
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await Promise.all([
      procesarWebhook({ cuerpo: sobrePulsacionConWamid("wamid.P.1", "opcion_1", "Faltan pacientes"), deps }),
      procesarWebhook({ cuerpo: sobrePulsacionConWamid("wamid.P.2", "opcion_1", "Faltan pacientes"), deps }),
    ]);

    const conv = [...conversaciones.values()][0];
    // El avance de la ganadora sigue en pie: el lead puede pulsar el botón de
    // `p2` y la secuencia continúa.
    expect(conv.paso_actual).toBe("p2");
    expect(conv.estado).toBe("bot");
    expect(salientes.map((s) => s.texto)).toEqual(["¿Cuál es tu problema?", "¿Y cuántos al mes?"]);
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  // La rama viva del ternario `pasoActual: entregaAPersona ? null : ...`: un
  // avance que NO traspasa tiene que escribir el paso nuevo y dejar la
  // conversación en `bot` para que el lead pueda seguir el guion.
  it("un avance que no traspasa escribe el paso nuevo y sigue en bot", async () => {
    const SECUENCIA_DOS_PREGUNTAS: SecuenciaFalsa = {
      id: "s-dos",
      estado: "activa",
      anuncios: ["AD1"],
      pasos: {
        version: 1,
        inicio: "inicio",
        pasos: {
          inicio: {
            tipo: "mensaje",
            texto: "¿Cuál es tu problema?",
            botones: [{ texto: "Faltan pacientes", ruta: { ir_a: "p2" } }],
          },
          p2: {
            tipo: "mensaje",
            texto: "¿Y cuántos al mes?",
            botones: [{ texto: "Menos de 10", ruta: { avisar: true, ir_a: "cierre" } }],
          },
          cierre: { tipo: "mensaje", texto: "Te escribe mi compañera.", botones: [], ruta: { terminar: true } },
        },
      },
    };
    const { deps, conversaciones, salientes, actividades } = depsFalsas({ secuencias: [SECUENCIA_DOS_PREGUNTAS] });

    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
    await procesarWebhook({ cuerpo: sobrePulsacion("opcion_1", "Faltan pacientes"), deps });

    const conv = [...conversaciones.values()][0];
    expect(conv.estado).toBe("bot");
    expect(conv.paso_actual).toBe("p2");
    expect(salientes.map((s) => s.texto)).toEqual(["¿Cuál es tu problema?", "¿Y cuántos al mes?"]);
    // Un paso normal del guion no deja apunte en la ficha: eso es deliberado.
    expect(actividades).toHaveLength(0);
  });
});

/* Extremo a extremo con las secuencias REALES ------------------------------ */

// Ninguno de los tests de arriba pasa `SECUENCIA_DENTAL` ni
// `SECUENCIA_PSICOLOGIA` por `procesarWebhook`: todos usan dobles escritos a
// mano, y esos dobles resultaron tener una forma que ninguna secuencia real
// usaba. Así se colaron 20 commits con el camino feliz roto —el lead pulsaba
// un botón, recibía el cierre que le prometía «Le digo a mi compañera que te
// escriba», y la conversación se quedaba viva en `bot` sin aviso ni nota ni
// cambio de fase, porque `avisar`/`fase` vivían en el paso de cierre y
// `aplicarRuta` NO aplica la ruta del paso al que entra con `ir_a`.
//
// Por eso este bloque no inventa nada: recorre las dos secuencias que están
// en producción, pulsando CADA uno de sus tres botones, y afirma sobre el
// resultado que le importa a la comercial —qué recibe el lead, dónde queda la
// conversación y qué queda en su ficha—, no sobre la forma declarada del JSON.
describe.each<[string, Secuencia]>([
  ["dental", SECUENCIA_DENTAL],
  ["psicología", SECUENCIA_PSICOLOGIA],
])("secuencia real de %s por procesarWebhook", (_nombre, secuencia) => {
  const inicio = secuencia.pasos[secuencia.inicio];

  it.each(inicio.botones.map((b, i) => [b.texto, i] as const))(
    "pulsar «%s» manda su cierre, entrega la conversación y deja el rótulo en la ficha",
    async (rotulo, indice) => {
      const { deps, salientes, conversaciones, actividades, fases } = depsFalsas({
        secuencias: [{ id: "s-real", estado: "activa", anuncios: ["AD1"], pasos: secuencia }],
      });

      // Clic de anuncio + primer mensaje del lead: arranca la secuencia.
      await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps });
      expect(salientes[0].texto).toBe(inicio.texto);

      // Y ahora el lead pulsa el botón. `opcion_N` es el id que manda Meta
      // para el botón N (ver `indiceDeBoton` en guion.ts).
      await procesarWebhook({ cuerpo: sobrePulsacion(`opcion_${indice + 1}`, rotulo), deps });

      const destino = inicio.botones[indice].ruta.ir_a as string;
      expect(salientes[1].texto).toBe(secuencia.pasos[destino].texto);

      const conv = [...conversaciones.values()][0];
      expect(conv.estado).toBe("humana");
      // A `null` a propósito: con un paso guardado, un mensaje suelto
      // posterior reactivaría el bot sobre una conversación ya entregada.
      expect(conv.paso_actual).toBeNull();

      expect(fases).toContainEqual({ leadId: "lead-1", fase: "interesado" });
      // UNA sola actividad con la nota EXACTA, no un `toContain` sobre todas
      // unidas (ronda B1, arreglo 4): unidas, la aserción pasaba igual si la
      // nota se partía en DOS actividades —el rótulo en una, el aviso en
      // otra—, que es justo la regresión que arreglaron 3ce8299 y 279e594.
      // En el camino feliz la comercial tiene que ver un único apunte.
      const notas = actividades.filter((a) => a.tipo === "nota");
      expect(notas).toHaveLength(1);
      expect(notas[0].nota).toBe(`El lead respondió: «${rotulo}». Avisar a la comercial.`);
    },
  );
});

/* Coexistencia: cada mensaje a su marca (tarea 5 del plan por marca) ---------- */

/** Sobre con un `entry` por número, como lo manda Meta cuando el webhook de la
 *  app recibe a la vez mensajes de varios números. */
function sobrePorNumeros(entradas: Array<{ numeroId: string; mensajes: Record<string, unknown>[]; nombre?: string }>) {
  return {
    object: "whatsapp_business_account",
    entry: entradas.map((e, i) => ({
      id: `waba-${i}`,
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { phone_number_id: e.numeroId, display_phone_number: "34900000000" },
            ...(e.nombre
              ? { contacts: e.mensajes.map((m) => ({ wa_id: m.from, profile: { name: e.nombre } })) }
              : {}),
            messages: e.mensajes,
          },
        },
      ],
    })),
  };
}

const textoLibre = (id: string, from = "34611222333", body = "Hola, ¿tenéis agua sin gas?") => ({
  id,
  from,
  timestamp: "1790000000",
  type: "text",
  text: { body },
});

describe("procesarWebhook por marca", () => {
  it("un anuncio que entra por el número de Hydrup va a Hydrup y sale con su mensajero", async () => {
    const { deps, conversaciones, enviosMensajero, leadsCreados } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: ["AD-H"], pasos: SECUENCIA_MINIMA }],
    });
    const mensajeroSpy = vi.spyOn(deps, "mensajeroDeMarca");
    const cuerpo = sobrePorNumeros([
      {
        numeroId: "PN-HYDRUP",
        nombre: "Marta",
        mensajes: [mensajeDeAnuncio({ referral: { source_id: "AD-H", headline: "Agua" } })],
      },
    ]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(conversaciones.get(`${HYDRUP.id}:34660415514`)?.estado).toBe("bot");
    expect(conversaciones.get(`${MARCA.id}:34660415514`)).toBeUndefined();
    expect(mensajeroSpy).toHaveBeenCalledWith(HYDRUP);
    expect(enviosMensajero.map((e) => e.marcaId)).toEqual([HYDRUP.id]);
    expect(leadsCreados).toEqual([
      expect.objectContaining({ marcaId: HYDRUP.id, origen: "anuncio", anuncio: "AD-H", nombre: "Marta" }),
    ]);
    // Sin Dinkbit en el lote no hace falta ni buscarla.
    expect(getMarcaPorSlugMock).not.toHaveBeenCalled();
  });

  // Review Focus 2: en un lote mixto, cada mensaje con SU marca y SU mensajero.
  it("un cuerpo con dos entry (Dinkbit por entorno y Hydrup) lleva cada mensaje a su marca", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [
        { id: "s-dinkbit", estado: "activa", anuncios: ["AD-D"], pasos: SECUENCIA_MINIMA },
        { id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: ["AD-H"], pasos: SECUENCIA_MINIMA },
      ],
    });
    const cuerpo = sobrePorNumeros([
      {
        numeroId: NUMERO_ENTORNO,
        mensajes: [mensajeDeAnuncio({ id: "wamid.D", from: "34600000001", referral: { source_id: "AD-D", headline: "Web" } })],
      },
      {
        numeroId: "PN-HYDRUP",
        mensajes: [mensajeDeAnuncio({ id: "wamid.H", from: "34600000002", referral: { source_id: "AD-H", headline: "Agua" } })],
      },
    ]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 2 });

    expect(conversaciones.get(`${MARCA.id}:34600000001`)).toBeDefined();
    expect(conversaciones.get(`${HYDRUP.id}:34600000002`)).toBeDefined();
    expect(conversaciones.get(`${HYDRUP.id}:34600000001`)).toBeUndefined();
    expect(conversaciones.get(`${MARCA.id}:34600000002`)).toBeUndefined();
    expect(enviosMensajero.map((e) => [e.waId, e.marcaId])).toEqual([
      ["34600000001", MARCA.id],
      ["34600000002", HYDRUP.id],
    ]);
  });

  it("un número que no es de ninguna marca ni el de entorno no guarda nada y no lanza", async () => {
    const { deps, conversaciones, entrantes, enviosMensajero } = depsFalsas();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-AJENO", mensajes: [mensajeDeAnuncio()] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 0 });

    expect(conversaciones.size).toBe(0);
    expect(entrantes).toHaveLength(0);
    expect(enviosMensajero).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("número desconocido"), "PN-AJENO", "wamid.ANUNCIO");
    errorSpy.mockRestore();
  });

  it("Hydrup sin referral de un teléfono nuevo crea lead de WhatsApp con el nombre del perfil y no envía nada", async () => {
    const { deps, conversaciones, enviosMensajero, leadsCreados, entrantes } = depsFalsas();
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", nombre: "Marta López", mensajes: [textoLibre("wamid.L1")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toEqual([
      {
        marcaId: HYDRUP.id,
        waId: "34611222333",
        telefono: "611222333",
        nombre: "Marta López",
        origen: "whatsapp",
        anuncio: null,
      },
    ]);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.lead_id).toBe("lead-1");
    expect(conv?.nombre_contacto).toBe("Marta López");
    expect(enviosMensajero).toHaveLength(0);
    expect(entrantes).toEqual([expect.objectContaining({ wamid: "wamid.L1", origen: "cliente" })]);
  });

  it("Hydrup no vuelve a crear el lead si la conversación ya lo tiene", async () => {
    const { deps, leadsCreados } = depsFalsas();
    await procesarWebhook({ cuerpo: sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.L1")] }]), deps });
    await procesarWebhook({
      cuerpo: sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.L2", undefined, "¿Y con gas?")] }]),
      deps,
    });

    expect(leadsCreados).toHaveLength(1);
  });

  it("Hydrup con referral y sin secuencia que sirva pasa a humana sin autorespuesta", async () => {
    const { deps, conversaciones, enviosMensajero, salientes, leadsCreados } = depsFalsas({
      // Una secuencia de OTRA marca que sí serviría al anuncio: no cuenta.
      secuencias: [{ id: "s-dinkbit", estado: "activa", anuncios: ["AD-H"], pasos: SECUENCIA_MINIMA }],
    });
    const cuerpo = sobrePorNumeros([
      { numeroId: "PN-HYDRUP", mensajes: [mensajeDeAnuncio({ referral: { source_id: "AD-H", headline: "Agua" } })] },
    ]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(conversaciones.get(`${HYDRUP.id}:34660415514`)?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
    expect(salientes).toHaveLength(0);
    expect(leadsCreados).toEqual([expect.objectContaining({ origen: "anuncio", anuncio: "AD-H" })]);
  });

  // Antes «Dinkbit sin referral sigue sin crear lead». Desde la regla del
  // primer contacto, quien escribe por primera vez a Dinkbit sin anuncio
  // también es un lead (origen whatsapp), como en cualquier otra marca.
  it("Dinkbit sin referral de un teléfono nuevo crea lead de WhatsApp aunque no tenga secuencia", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas();
    const cuerpo = sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, nombre: "Ana", mensajes: [textoLibre("wamid.D1")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toEqual([expect.objectContaining({ marcaId: MARCA.id, origen: "whatsapp", anuncio: null })]);
    const conv = conversaciones.get(`${MARCA.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.lead_id).toBe("lead-1");
    expect(conv?.nombre_contacto).toBe("Ana");
    expect(enviosMensajero).toHaveLength(0);
  });

  it("guarda el nombre del perfil en una conversación que todavía no lo tenía", async () => {
    const { deps, conversaciones } = depsFalsas();
    await procesarWebhook({ cuerpo: sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.D1")] }]), deps });
    expect(conversaciones.get(`${MARCA.id}:34611222333`)?.nombre_contacto).toBeNull();

    await procesarWebhook({
      cuerpo: sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, nombre: "Ana", mensajes: [textoLibre("wamid.D2")] }]),
      deps,
    });
    expect(conversaciones.get(`${MARCA.id}:34611222333`)?.nombre_contacto).toBe("Ana");
  });

  it("los salientes del bot se guardan con origen bot", async () => {
    const { deps, salientes } = depsFalsas({ secuencias: [{ id: "s-general", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio(), deps });
    expect(salientes.map((s) => s.origen)).toEqual(["bot"]);
  });

  it("si Dinkbit hace falta y no existe, lanza aunque el lote traiga también mensajes de otra marca", async () => {
    getMarcaPorSlugMock.mockResolvedValue(null);
    const { deps, entrantes } = depsFalsas();
    const cuerpo = sobrePorNumeros([
      { numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.H1")] },
      { numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.D1", "34600000009")] },
    ]);

    await expect(procesarWebhook({ cuerpo, deps })).rejects.toThrow('no existe la marca "dinkbit"');
    // Se lanza antes de guardar nada: el reintento de Meta no duplica.
    expect(entrantes).toHaveLength(0);
  });
});

/* Primer contacto sin anuncio: también arranca la secuencia ---------------- */

describe("primer contacto sin anuncio", () => {
  it("en una marca con secuencia general crea lead whatsapp, deja la conversación en bot y manda el primer paso", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero, salientes } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", nombre: "Marta", mensajes: [textoLibre("wamid.P1")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toEqual([
      expect.objectContaining({ marcaId: HYDRUP.id, origen: "whatsapp", anuncio: null, nombre: "Marta" }),
    ]);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("bot");
    expect(conv?.lead_id).toBe("lead-1");
    expect(conv?.secuencia_id).toBe("s-hydrup");
    expect(conv?.paso_actual).toBe("problemas");
    expect(enviosMensajero.map((e) => [e.marcaId, e.metodo])).toEqual([[HYDRUP.id, "botones"]]);
    expect(salientes[0].texto).toContain("¿Qué te pasa?");
    expect(salientes[0].origen).toBe("bot");
  });

  it("en Dinkbit (número de entorno) también arranca su secuencia general", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s-dinkbit", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    const cuerpo = sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.P2")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toEqual([expect.objectContaining({ marcaId: MARCA.id, origen: "whatsapp", anuncio: null })]);
    const conv = conversaciones.get(`${MARCA.id}:34611222333`);
    expect(conv?.estado).toBe("bot");
    expect(conv?.secuencia_id).toBe("s-dinkbit");
    expect(enviosMensajero.map((e) => e.marcaId)).toEqual([MARCA.id]);
  });

  it("solo sirve la secuencia general: una que declara anuncios no arranca sin anuncio", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s-ad", estado: "activa", anuncios: ["AD1"], pasos: SECUENCIA_MINIMA }],
    });
    const cuerpo = sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.P3")] }]);

    await procesarWebhook({ cuerpo, deps });

    expect(conversaciones.get(`${MARCA.id}:34611222333`)?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
  });

  it("sin secuencia general pasa a humana y no manda nada, tampoco la autorespuesta de Dinkbit", async () => {
    const { deps, conversaciones, enviosMensajero, salientes } = depsFalsas({ secuencias: [] });
    const cuerpo = sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.P4")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    const conv = conversaciones.get(`${MARCA.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.secuencia_id ?? null).toBeNull();
    expect(enviosMensajero).toHaveLength(0);
    expect(salientes).toHaveLength(0);
  });

  it("un teléfono que ya era lead se vincula en vez de crear otro y arranca la secuencia", async () => {
    const { deps, conversaciones, leadsCreados, leadsPorTelefono, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    leadsPorTelefono.set("611222333", { id: "lead-conocido" });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.P5")] }]);

    await procesarWebhook({ cuerpo, deps });

    expect(leadsCreados).toHaveLength(0);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.lead_id).toBe("lead-conocido");
    expect(conv?.estado).toBe("bot");
    expect(enviosMensajero).toHaveLength(1);
  });

  it("la ventana del primer contacto sin anuncio es la normal de 24h, no la de 72h del anuncio", async () => {
    const { deps, conversaciones } = depsFalsas({
      secuencias: [{ id: "s-dinkbit", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    const cuerpo = sobrePorNumeros([{ numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.P6")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${MARCA.id}:34611222333`);
    expect(conv?.ventana_hasta).toBe(new Date((1790000000 + 24 * 3600) * 1000).toISOString());
  });

  /* Fix round 1 ------------------------------------------------------------ */

  const GENERAL_HYDRUP: SecuenciaFalsa & { marca_id: string } = {
    id: "s-hydrup",
    marca_id: HYDRUP.id,
    estado: "activa",
    anuncios: [],
    pasos: SECUENCIA_MINIMA,
  };

  it("si crear el lead falla tras crear la conversación, el reintento de Meta arranca la secuencia con un solo lead", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    const original = deps.crearLeadDeWhatsApp;
    let fallos = 0;
    deps.crearLeadDeWhatsApp = async (input) => {
      if (fallos === 0) {
        fallos += 1;
        throw new Error("hipo de Supabase");
      }
      return original(input);
    };
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.R1")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).rejects.toThrow("hipo de Supabase");
    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toHaveLength(1);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.lead_id).toBe("lead-1");
    expect(conv?.estado).toBe("bot");
    expect(conv?.secuencia_id).toBe("s-hydrup");
    expect(enviosMensajero).toHaveLength(1);
  });

  it("ráfaga: un segundo mensaje sobre la conversación recién creada (bot, con lead, sin arrancar) no pasa a humana ni crea lead", async () => {
    const { deps, conversaciones, leadsCreados, leadsPorTelefono, enviosMensajero } = depsFalsas({
      secuencias: [GENERAL_HYDRUP],
    });
    // Lo que deja la entrega ganadora al terminar su fase A.
    leadsPorTelefono.set("611222333", { id: "lead-ganador" });
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "34611222333", leadId: "lead-ganador", estado: "bot", ventanaHasta: null });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.R2", undefined, "quería info")] }]);

    await procesarWebhook({ cuerpo, deps });

    expect(leadsCreados).toHaveLength(0);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("bot");
    expect(conv?.lead_id).toBe("lead-ganador");
    // Como mucho un primer paso entre las dos entregas: aquí la ganadora
    // todavía no lo había reclamado, así que lo manda esta.
    expect(enviosMensajero).toHaveLength(1);
  });

  it("ráfaga: si la ganadora ya creó el lead pero no lo vinculó, se reutiliza por teléfono en vez de crear otro", async () => {
    const { deps, conversaciones, leadsCreados, leadsPorTelefono } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "34611222333", leadId: null, estado: "bot", ventanaHasta: null });
    // La primera lectura (al principio de la fase A) no lo ve; justo antes de
    // crear, ya existe.
    let lecturas = 0;
    deps.buscarLeadPorTelefono = async () => {
      lecturas += 1;
      return lecturas === 1
        ? null
        : { id: "lead-ganador", negocio: "x", contacto: null, ciudad: null, excluido: false, fase: "nuevo" };
    };
    leadsPorTelefono.clear();
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.R3")] }]);

    await procesarWebhook({ cuerpo, deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.lead_id).toBe("lead-ganador");
  });

  it("ráfaga: si otra entrega vincula su lead mientras se crea el nuestro, no se pisa", async () => {
    const { deps, conversaciones } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    const original = deps.crearLeadDeWhatsApp;
    deps.crearLeadDeWhatsApp = async (input) => {
      const creado = await original(input);
      // La otra entrega gana el vínculo justo ahora.
      const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
      if (conv) conv.lead_id = "lead-ganador";
      return creado;
    };
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.R4")] }]);

    await procesarWebhook({ cuerpo, deps });

    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.lead_id).toBe("lead-ganador");
  });

  it.each<[string, Partial<LeadFalso>]>([
    ["excluido", { excluido: true }],
    ["ya trabajado (fase contactado)", { fase: "contactado" }],
  ])("un lead %s que escribe por primera vez sin anuncio no arranca la secuencia: humana, nada enviado y nota", async (_caso, extra) => {
    const { deps, conversaciones, enviosMensajero, actividades } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    const lead = { id: "lead-conocido", ...extra };
    deps.buscarLeadPorTelefono = async () => ({
      id: lead.id,
      negocio: "x",
      contacto: null,
      ciudad: null,
      excluido: lead.excluido ?? false,
      fase: lead.fase ?? "nuevo",
    });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.X1", undefined, "hola de nuevo")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.lead_id).toBe("lead-conocido");
    expect(conv?.secuencia_id ?? null).toBeNull();
    expect(enviosMensajero).toHaveLength(0);
    expect(actividades).toHaveLength(1);
    expect(actividades[0]).toMatchObject({ leadId: "lead-conocido", tipo: "nota" });
    expect(actividades[0].nota).toContain("hola de nuevo");
    expect(actividades[0].nota).toContain("secuencia");
  });

  it("un lead excluido que llega desde un anuncio sigue arrancando la secuencia (sin cambios)", async () => {
    const { deps, conversaciones, enviosMensajero, leadsPorTelefono } = depsFalsas({
      secuencias: [{ id: "s-ad", marca_id: HYDRUP.id, estado: "activa", anuncios: ["AD-H"], pasos: SECUENCIA_MINIMA }],
    });
    leadsPorTelefono.set("660415514", { id: "lead-excluido", excluido: true, fase: "contactado" });
    const cuerpo = sobrePorNumeros([
      { numeroId: "PN-HYDRUP", mensajes: [mensajeDeAnuncio({ referral: { source_id: "AD-H", headline: "Agua" } })] },
    ]);

    await procesarWebhook({ cuerpo, deps });

    expect(conversaciones.get(`${HYDRUP.id}:34660415514`)?.secuencia_id).toBe("s-ad");
    expect(enviosMensajero).toHaveLength(1);
  });

  it("primer contacto de un lead conocido: si la conversación ya la creó otra entrega, la relee y la vincula", async () => {
    const { deps, conversaciones, leadsPorTelefono } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    leadsPorTelefono.set("611222333", { id: "lead-conocido" });
    const original = deps.crearConversacion;
    let primera = true;
    deps.crearConversacion = async (input) => {
      if (primera) {
        primera = false;
        // La otra entrega la crea antes (sin lead todavía) y la nuestra choca.
        await original({ ...input, leadId: null });
        throw new Error("duplicate key value violates unique constraint");
      }
      return original(input);
    };
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.O1")] }]);

    await expect(procesarWebhook({ cuerpo, deps })).resolves.toEqual({ procesados: 1 });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.lead_id).toBe("lead-conocido");
    expect(conv?.estado).toBe("bot");
  });

  /* Fix round 2 ------------------------------------------------------------ */

  it("ráfaga: si se adopta el lead de la ganadora y está excluido, la perdedora no manda nada", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "34611222333", leadId: null, estado: "bot", ventanaHasta: null });
    const ganador = { id: "lead-ganador", negocio: "x", contacto: null, ciudad: null, excluido: true, fase: "nuevo" as const };
    let ganadoraTermino = false;
    // Las dos primeras lecturas no lo ven; la que se hace al adoptar, sí.
    deps.buscarLeadPorTelefono = async () => (ganadoraTermino ? ganador : null);
    const original = deps.crearLeadDeWhatsApp;
    deps.crearLeadDeWhatsApp = async (input) => {
      const creado = await original(input);
      // La ganadora vincula su lead excluido y ya pasó la conversación a humana.
      const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
      if (conv) {
        conv.lead_id = "lead-ganador";
        conv.estado = "humana";
      }
      ganadoraTermino = true;
      return creado;
    };
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.Z1")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.lead_id).toBe("lead-ganador");
    expect(conv?.estado).toBe("humana");
    expect(conv?.paso_actual).toBeNull();
    expect(enviosMensajero).toHaveLength(0);
  });

  it("el arranque de la secuencia no se reclama sobre una conversación que ya pasó a humana", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    const original = deps.listSecuencias;
    deps.listSecuencias = async (marcaId) => {
      // Otra entrega la entrega a una persona entre la fase A y el reclamo.
      const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
      if (conv) conv.estado = "humana";
      return original(marcaId);
    };
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.Z2")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.paso_actual).toBeNull();
    expect(enviosMensajero).toHaveLength(0);
  });

  it("si el lead vinculado no es el que da el teléfono, el primer contacto sin anuncio pasa a humana sin enviar", async () => {
    const { deps, conversaciones, enviosMensajero, leadsPorTelefono } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "34611222333", leadId: "lead-A", estado: "bot", ventanaHasta: null });
    leadsPorTelefono.set("611222333", { id: "lead-B" });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.Z3")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.lead_id).toBe("lead-A");
    expect(conv?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
  });

  it("sin teléfono con el que comprobar el lead vinculado, el primer contacto sin anuncio pasa a humana sin enviar", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({ secuencias: [GENERAL_HYDRUP] });
    // Un wa_id tan corto que `telefonoDeWaId` no saca teléfono de él.
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "12345", leadId: "lead-A", estado: "bot", ventanaHasta: null });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.Z4", "12345")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:12345`);
    expect(conv?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
  });

  it("una conversación humana que ya existía no arranca la secuencia sin anuncio", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    await deps.crearConversacion({
      marcaId: HYDRUP.id,
      waId: "34611222333",
      leadId: "lead-previo",
      estado: "humana",
      ventanaHasta: null,
    });
    const cuerpo = sobrePorNumeros([{ numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.P7")] }]);

    await procesarWebhook({ cuerpo, deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.secuencia_id ?? null).toBeNull();
    expect(enviosMensajero).toHaveLength(0);
  });

  it("una conversación que ya existía sin lead no arranca la secuencia al recibir un mensaje", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [
        { id: "s-dinkbit", estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA },
        { id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA },
      ],
    });
    // Las crea, p.ej., un envío desde el panel antes de que el lead escriba.
    await deps.crearConversacion({ marcaId: MARCA.id, waId: "34611222333", leadId: null, estado: "humana", ventanaHasta: null });
    await deps.crearConversacion({ marcaId: HYDRUP.id, waId: "34611222333", leadId: null, estado: "humana", ventanaHasta: null });
    const cuerpo = sobrePorNumeros([
      { numeroId: NUMERO_ENTORNO, mensajes: [textoLibre("wamid.P8")] },
      { numeroId: "PN-HYDRUP", mensajes: [textoLibre("wamid.P9")] },
    ]);

    await procesarWebhook({ cuerpo, deps });

    expect(conversaciones.get(`${MARCA.id}:34611222333`)?.estado).toBe("humana");
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
  });
});

/* Ecos del móvil (tarea 6 del plan por marca) ------------------------------- */

/** Sobre `smb_message_echoes`: lo que manda Meta cuando alguien escribe desde
 *  la app de WhatsApp Business del móvil en un número en coexistencia. */
function sobreConEcos(numeroId: string, ecos: Array<{ id: string; to?: string; texto?: string }>) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-eco",
        changes: [
          {
            field: "smb_message_echoes",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: numeroId, display_phone_number: "34900000000" },
              message_echoes: ecos.map((e) => ({
                from: "34900000000",
                to: e.to ?? "34611222333",
                id: e.id,
                timestamp: "1790000200",
                type: "text",
                text: { body: e.texto ?? "Te llamo en cinco minutos" },
              })),
            },
          },
        ],
      },
    ],
  };
}

const ENVIADO_EN = new Date(1790000200 * 1000);

/** Una conversación de Hydrup con el bot a mitad de secuencia. */
function conversacionEnBot(overrides: Partial<Conversacion> = {}): Conversacion {
  return {
    id: "conv-bot",
    marca_id: HYDRUP.id,
    lead_id: "lead-previo",
    wa_id: "34611222333",
    estado: "bot",
    ventana_hasta: "2026-09-22T10:00:00.000Z",
    ultimo_mensaje_at: "2026-09-21T10:00:00.000Z",
    secuencia_id: "s-hydrup",
    paso_actual: "inicio",
    datos: {},
    reanudar_en: null,
    nombre_contacto: null,
    ...overrides,
  };
}

describe("ecos del móvil", () => {
  it("un eco en una conversación del bot la pasa a humana, para la secuencia y no toca la ventana", async () => {
    const { deps, conversaciones, ecos, leadsCreados, enviosMensajero } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());

    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]), deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.paso_actual).toBeNull();
    expect(conv?.ventana_hasta).toBe("2026-09-22T10:00:00.000Z");
    expect(ecos).toEqual([
      { conversacionId: "conv-bot", wamid: "wamid.ECO1", texto: "Te llamo en cinco minutos", enviadoEn: ENVIADO_EN },
    ]);
    expect(leadsCreados).toHaveLength(0);
    expect(enviosMensajero).toHaveLength(0);
  });

  // Review Focus 3: la comercial escribe desde el móvil a alguien que nunca
  // escribió al número: la conversación tiene que aparecer en el panel, con su lead.
  it("un eco a un waId sin conversación crea la conversación en humana y un lead de WhatsApp", async () => {
    const { deps, conversaciones, ecos, leadsCreados } = depsFalsas();

    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]), deps });

    expect(leadsCreados).toEqual([
      { marcaId: HYDRUP.id, waId: "34611222333", telefono: "611222333", nombre: null, origen: "whatsapp", anuncio: null },
    ]);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.lead_id).toBe("lead-1");
    // Un mensaje de la empresa no abre la ventana de servicio: nace cerrada.
    expect(conv?.ventana_hasta).toBe(ENVIADO_EN.toISOString());
    expect(ecos).toEqual([expect.objectContaining({ conversacionId: conv?.id, wamid: "wamid.ECO1" })]);
  });

  it("un eco a un teléfono que ya es lead lo vincula en vez de crear otro", async () => {
    const { deps, conversaciones, leadsPorTelefono, leadsCreados } = depsFalsas();
    leadsPorTelefono.set("611222333", { id: "lead-conocido" });

    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.lead_id).toBe("lead-conocido");
  });

  it("un eco repetido (mismo wamid) no vuelve a escribir nada", async () => {
    const { deps, conversaciones, ecos, leadsCreados } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());
    const cuerpo = sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]);
    await procesarWebhook({ cuerpo, deps });

    const actualizarSpy = vi.spyOn(deps, "actualizarConversacion");
    const crearSpy = vi.spyOn(deps, "crearConversacion");
    await procesarWebhook({ cuerpo, deps });

    expect(ecos).toHaveLength(1);
    expect(leadsCreados).toHaveLength(0);
    // La conversación ya quedó en humana y sin paso: no hay nada que reaplicar.
    expect(actualizarSpy).not.toHaveBeenCalled();
    expect(crearSpy).not.toHaveBeenCalled();
  });

  it("en Dinkbit un eco sin conversación la crea en humana pero sin lead", async () => {
    const { deps, conversaciones, ecos, leadsCreados } = depsFalsas();

    await procesarWebhook({ cuerpo: sobreConEcos(NUMERO_ENTORNO, [{ id: "wamid.ECO1" }]), deps });

    expect(leadsCreados).toHaveLength(0);
    const conv = conversaciones.get(`${MARCA.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.lead_id).toBeNull();
    expect(ecos).toHaveLength(1);
  });

  it("un eco de un número desconocido se ignora sin lanzar", async () => {
    const { deps, conversaciones, ecos } = depsFalsas();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(procesarWebhook({ cuerpo: sobreConEcos("PN-AJENO", [{ id: "wamid.ECO1" }]), deps })).resolves.toEqual({
      procesados: 0,
    });

    expect(conversaciones.size).toBe(0);
    expect(ecos).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("número desconocido"), "PN-AJENO", "wamid.ECO1");
    errorSpy.mockRestore();
  });

  it("los ecos se procesan después de los mensajes del mismo lote", async () => {
    const { deps, conversaciones, enviosMensajero } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: ["AD-H"], pasos: SECUENCIA_MINIMA }],
    });
    const mensajes = sobrePorNumeros([
      {
        numeroId: "PN-HYDRUP",
        mensajes: [mensajeDeAnuncio({ from: "34611222333", referral: { source_id: "AD-H", headline: "Agua" } })],
      },
    ]);
    const cuerpo = { ...mensajes, entry: [...mensajes.entry, ...sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]).entry] };

    await procesarWebhook({ cuerpo, deps });

    // El anuncio arrancó la secuencia y el eco, que va detrás, la paró.
    expect(enviosMensajero).toHaveLength(1);
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    expect(conv?.paso_actual).toBeNull();
  });

  it("un fallo antes de guardar el eco se propaga para que Meta reintente", async () => {
    const { deps } = depsFalsas();
    deps.guardarEco = async () => {
      throw new Error("supabase caído");
    };

    await expect(procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]), deps })).rejects.toThrow(
      "supabase caído",
    );
  });

  // Bot y persona nunca en paralelo: si no se puede parar la secuencia, el eco
  // no se guarda y el 500 deja que el reintento de Meta lo vuelva a intentar.
  it("si falla parar la secuencia, lanza sin guardar el eco y el reintento la para", async () => {
    const { deps, conversaciones, ecos } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());
    const actualizar = deps.actualizarConversacion;
    deps.actualizarConversacion = async () => {
      throw new Error("boom");
    };
    const cuerpo = sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO1" }]);

    await expect(procesarWebhook({ cuerpo, deps })).rejects.toThrow("boom");
    expect(ecos).toHaveLength(0);
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.estado).toBe("bot");

    deps.actualizarConversacion = actualizar;
    await procesarWebhook({ cuerpo, deps });
    expect(ecos).toHaveLength(1);
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.estado).toBe("humana");
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.paso_actual).toBeNull();
  });
});

/* Historial, contactos y avisos de cuenta (tarea 7 del plan por marca) ------ */

function sobreCampo(field: string, value: Record<string, unknown>, numeroId = "PN-HYDRUP") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-x",
        changes: [{ field, value: { messaging_product: "whatsapp", metadata: { phone_number_id: numeroId }, ...value } }],
      },
    ],
  };
}

/** Un lote de historial con un hilo de dos mensajes, uno de cada lado. */
const sobreHistorial = (opts: { numeroId?: string; progreso?: number; mensajes?: Record<string, unknown>[] } = {}) =>
  sobreCampo(
    "history",
    {
      history: [
        {
          metadata: { phase: 0, chunk_order: 1, progress: opts.progreso ?? 50 },
          threads: [
            {
              id: "34611222333",
              messages: opts.mensajes ?? [
                { from: "34611222333", id: "wamid.H1", timestamp: "1790000000", type: "text", text: { body: "hola" } },
                { from: "34900000000", id: "wamid.H2", timestamp: "1790000100", type: "text", text: { body: "qué tal" } },
              ],
            },
          ],
        },
      ],
    },
    opts.numeroId,
  );

const sobreContacto = (nombre: string, accion: "add" | "remove" = "add", numeroId = "PN-HYDRUP") =>
  sobreCampo(
    "smb_app_state_sync",
    {
      state_sync: [
        { type: "contact", contact: { full_name: nombre, phone_number: "+34 611 222 333" }, action: accion, metadata: { timestamp: "1790000000" } },
      ],
    },
    numeroId,
  );

describe("historial de WhatsApp", () => {
  // Review Focus 5: importar el historial es solo guardar. Ni ventana abierta,
  // ni secuencia, ni envíos, ni notas en la ficha del lead.
  it("un lote crea la conversación en humana con sus dos mensajes y un lead, sin abrir ventana ni arrancar nada", async () => {
    const { deps, conversaciones, historial, leadsCreados, enviosMensajero, salientes, actividades, contactos } = depsFalsas({
      secuencias: [{ id: "s-hydrup", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SECUENCIA_MINIMA }],
    });
    contactos.set(`${HYDRUP.id}:34611222333`, "Marta");
    const mensajeroSpy = vi.spyOn(deps, "mensajeroDeMarca");

    await expect(procesarWebhook({ cuerpo: sobreHistorial(), deps })).resolves.toEqual({ procesados: 0 });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("humana");
    // Abre con el último mensaje del cliente (H1), no con el del negocio (H2).
    expect(conv?.ventana_hasta).toBe(new Date(1790000000 * 1000 + 24 * 3600 * 1000).toISOString());
    expect(conv?.paso_actual).toBeNull();
    expect(conv?.nombre_contacto).toBe("Marta");
    expect(conv?.lead_id).toBe("lead-1");
    expect(leadsCreados).toEqual([
      { marcaId: HYDRUP.id, waId: "34611222333", telefono: "611222333", nombre: "Marta", origen: "whatsapp", anuncio: null },
    ]);
    expect(historial).toEqual([
      { conversacionId: conv?.id, wamid: "wamid.H1", deNegocio: false, texto: "hola" },
      { conversacionId: conv?.id, wamid: "wamid.H2", deNegocio: true, texto: "qué tal" },
    ]);
    // Las secuencias se pueden LEER (para saber si la marca crea el lead tras
    // el filtro), pero no se arranca ninguna: ni puntero ni envíos.
    expect(conv?.secuencia_id ?? null).toBeNull();
    expect(mensajeroSpy).not.toHaveBeenCalled();
    expect(enviosMensajero).toHaveLength(0);
    expect(salientes).toHaveLength(0);
    expect(actividades).toHaveLength(0);
    expect(registrarActividadMock).not.toHaveBeenCalled();
  });

  // Review Focus 4: el mismo mensaje puede llegar como eco y luego en el historial.
  it("un wamid ya guardado como eco no se duplica al llegar en el historial", async () => {
    const { deps, conversaciones, ecos, historial, leadsCreados } = depsFalsas();
    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.H2", texto: "qué tal" }]), deps });

    await procesarWebhook({ cuerpo: sobreHistorial(), deps });

    expect(ecos.map((e) => e.wamid)).toEqual(["wamid.H2"]);
    expect(historial.map((h) => h.wamid)).toEqual(["wamid.H1"]);
    // Va a la conversación que ya creó el eco, sin otro lead.
    expect(conversaciones.size).toBe(1);
    expect(historial[0].conversacionId).toBe(conversaciones.get(`${HYDRUP.id}:34611222333`)?.id);
    expect(leadsCreados).toHaveLength(1);
  });

  it("un hilo con un mensaje del cliente de hace 2 h abre la ventana a ese mensaje + 24 h", async () => {
    const { deps, conversaciones } = depsFalsas();
    const hace2h = Date.now() - 2 * 3600 * 1000;
    const ts = String(Math.floor(hace2h / 1000));
    await procesarWebhook({
      cuerpo: sobreHistorial({
        mensajes: [{ from: "34611222333", id: "wamid.R1", timestamp: ts, type: "text", text: { body: "hola" } }],
      }),
      deps,
    });
    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.ventana_hasta).toBe(new Date(Number(ts) * 1000 + 24 * 3600 * 1000).toISOString());
  });

  it("un hilo solo con mensajes del negocio no abre la ventana", async () => {
    const { deps, conversaciones } = depsFalsas();
    await procesarWebhook({
      cuerpo: sobreHistorial({
        mensajes: [{ from: "34900000000", id: "wamid.N1", timestamp: "1790000100", type: "text", text: { body: "qué tal" } }],
      }),
      deps,
    });
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.ventana_hasta).toBeNull();
  });

  it("en una conversación existente la ventana se extiende con el historial", async () => {
    const { deps, conversaciones } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, { ...conversacionEnBot(), ventana_hasta: "2026-09-20T10:00:00.000Z" });
    await procesarWebhook({ cuerpo: sobreHistorial(), deps });
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.ventana_hasta).toBe(
      new Date(1790000000 * 1000 + 24 * 3600 * 1000).toISOString(),
    );
  });

  it("en una conversación viva no toca su estado y nunca encoge su ventana", async () => {
    const { deps, conversaciones, historial } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());
    conversaciones.get(`${HYDRUP.id}:34611222333`)!.ventana_hasta = "2026-12-01T10:00:00.000Z";

    await procesarWebhook({ cuerpo: sobreHistorial(), deps });

    const conv = conversaciones.get(`${HYDRUP.id}:34611222333`);
    expect(conv?.estado).toBe("bot");
    expect(conv?.paso_actual).toBe("inicio");
    expect(conv?.ventana_hasta).toBe("2026-12-01T10:00:00.000Z");
    expect(conv?.lead_id).toBe("lead-previo");
    expect(historial).toHaveLength(2);
  });

  it("el error 2593109 marca el historial como rechazado", async () => {
    const { deps, estadosHistorial, conversaciones } = depsFalsas();
    const cuerpo = sobreCampo("history", {
      history: [{ errors: [{ code: 2593109, title: "History sync is turned off by the business from the WhatsApp Business App" }] }],
    });

    await procesarWebhook({ cuerpo, deps });

    expect(estadosHistorial).toEqual([{ marcaId: HYDRUP.id, estado: "rechazado" }]);
    expect(conversaciones.size).toBe(0);
  });

  it("progreso 100 marca el historial como completo, después de importar el lote", async () => {
    const { deps, estadosHistorial, historial } = depsFalsas();

    await procesarWebhook({ cuerpo: sobreHistorial({ progreso: 100 }), deps });

    expect(historial).toHaveLength(2);
    expect(estadosHistorial).toEqual([{ marcaId: HYDRUP.id, estado: "completo" }]);
  });

  it("importa los hilos de un lote con como mucho 8 a la vez", async () => {
    const { deps, estadosHistorial } = depsFalsas();
    let activos = 0;
    let maximo = 0;
    let soltar!: () => void;
    const puerta = new Promise<void>((r) => (soltar = r));
    deps.guardarHistorial = async () => {
      activos += 1;
      maximo = Math.max(maximo, activos);
      await puerta;
      activos -= 1;
      return 1;
    };
    const guardarSpy = vi.spyOn(deps, "guardarHistorial");
    const cuerpo = sobreCampo("history", {
      history: [
        {
          metadata: { phase: 0, progress: 100 },
          threads: Array.from({ length: 20 }, (_, i) => ({
            id: `346000000${String(i).padStart(2, "0")}`,
            messages: [{ from: "34900000000", id: `wamid.P${i}`, timestamp: "1790000000", type: "text", text: { body: "x" } }],
          })),
        },
      ],
    });

    const procesado = procesarWebhook({ cuerpo, deps });
    await new Promise((r) => setTimeout(r, 0));
    expect(activos).toBe(8);
    expect(estadosHistorial).toHaveLength(0);
    soltar();
    await procesado;

    expect(maximo).toBe(8);
    expect(guardarSpy).toHaveBeenCalledTimes(20);
    expect(estadosHistorial).toEqual([{ marcaId: HYDRUP.id, estado: "completo" }]);
  });

  it("si falla un hilo, los demás terminan, el lote no queda completo y el error se propaga", async () => {
    const { deps, estadosHistorial } = depsFalsas();
    const importados: string[] = [];
    deps.guardarHistorial = async ({ mensajes }) => {
      if (mensajes[0].wamid === "wamid.P1") throw new Error("supabase caído");
      await new Promise((r) => setTimeout(r, 0));
      importados.push(mensajes[0].wamid);
      return 1;
    };
    const cuerpo = sobreCampo("history", {
      history: [
        {
          metadata: { phase: 0, progress: 100 },
          threads: Array.from({ length: 3 }, (_, i) => ({
            id: `34600000${i}`,
            messages: [{ from: "34900000000", id: `wamid.P${i}`, timestamp: "1790000000", type: "text", text: { body: "x" } }],
          })),
        },
      ],
    });

    await expect(procesarWebhook({ cuerpo, deps })).rejects.toThrow("supabase caído");
    expect(importados.sort()).toEqual(["wamid.P0", "wamid.P2"]);
    expect(estadosHistorial).toHaveLength(0);
  });

  it("las exclusiones de la marca se leen una sola vez por webhook", async () => {
    const { deps, leadsCreados, exclusionesRecibidas } = depsFalsas();
    const exclusionesSpy = vi.spyOn(deps, "listExclusiones");
    const cuerpo = sobreCampo("history", {
      history: [
        {
          metadata: { phase: 0, progress: 50 },
          threads: Array.from({ length: 5 }, (_, i) => ({
            id: `34600000${i}`,
            messages: [{ from: `34600000${i}`, id: `wamid.X${i}`, timestamp: "1790000000", type: "text", text: { body: "x" } }],
          })),
        },
      ],
    });

    await procesarWebhook({ cuerpo, deps });

    expect(leadsCreados).toHaveLength(5);
    expect(exclusionesSpy).toHaveBeenCalledTimes(1);
    expect(exclusionesSpy).toHaveBeenCalledWith(HYDRUP.id);
    expect(exclusionesRecibidas).toEqual(Array(5).fill([]));
  });

  it("un hilo sin mensajes no crea nada", async () => {
    const { deps, conversaciones, leadsCreados } = depsFalsas();

    await procesarWebhook({ cuerpo: sobreHistorial({ mensajes: [] }), deps });

    expect(conversaciones.size).toBe(0);
    expect(leadsCreados).toHaveLength(0);
  });

  // El historial solo tiene sentido en un número propio: el de entorno es Dinkbit.
  it("el historial del número de entorno (Dinkbit) o de uno desconocido se ignora", async () => {
    const { deps, conversaciones, historial } = depsFalsas();
    const dinkbitSpy = vi.spyOn(deps, "marcaDinkbit");
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    await procesarWebhook({ cuerpo: sobreHistorial({ numeroId: NUMERO_ENTORNO }), deps });
    await procesarWebhook({ cuerpo: sobreHistorial({ numeroId: "PN-AJENO" }), deps });

    expect(conversaciones.size).toBe(0);
    expect(historial).toHaveLength(0);
    expect(dinkbitSpy).not.toHaveBeenCalled();
    infoSpy.mockRestore();
  });
});

describe("contactos de WhatsApp", () => {
  it("un contacto add guarda el nombre y lo rellena en la conversación y el lead si estaban vacíos", async () => {
    const { deps, conversaciones, contactos, leadsPorTelefono, contactosDeLead } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());
    leadsPorTelefono.set("611222333", { id: "lead-previo", contacto: null });

    await procesarWebhook({ cuerpo: sobreContacto("Marta López"), deps });

    expect(contactos.get(`${HYDRUP.id}:34611222333`)).toBe("Marta López");
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.nombre_contacto).toBe("Marta López");
    expect(contactosDeLead).toEqual([{ leadId: "lead-previo", nombre: "Marta López" }]);
  });

  it("no pisa un nombre que ya tenían la conversación o el lead", async () => {
    const { deps, conversaciones, leadsPorTelefono, contactosDeLead } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot({ nombre_contacto: "Marta" }));
    leadsPorTelefono.set("611222333", { id: "lead-previo", contacto: "Marta" });

    await procesarWebhook({ cuerpo: sobreContacto("Marta López"), deps });

    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.nombre_contacto).toBe("Marta");
    expect(contactosDeLead).toHaveLength(0);
  });

  it("un contacto remove no hace nada", async () => {
    const { deps, contactos, conversaciones } = depsFalsas();
    conversaciones.set(`${HYDRUP.id}:34611222333`, conversacionEnBot());

    await procesarWebhook({ cuerpo: sobreContacto("Marta López", "remove"), deps });

    expect(contactos.size).toBe(0);
    expect(conversaciones.get(`${HYDRUP.id}:34611222333`)?.nombre_contacto).toBeNull();
  });

  it("los contactos van antes que el historial del mismo lote: el lead nace con su nombre", async () => {
    const { deps, leadsCreados } = depsFalsas();
    const historialSobre = sobreHistorial();
    const cuerpo = { ...historialSobre, entry: [...historialSobre.entry, ...sobreContacto("Marta López").entry] };

    await procesarWebhook({ cuerpo, deps });

    expect(leadsCreados.map((l) => l.nombre)).toEqual(["Marta López"]);
  });
});

describe("avisos de la cuenta", () => {
  it("PARTNER_REMOVED de la WABA de Hydrup la marca como desconectada con su motivo", async () => {
    const { deps, desconexiones } = depsFalsas();
    const cuerpo = sobreCampo("account_update", {
      event: "PARTNER_REMOVED",
      waba_info: { waba_id: "WABA-HYDRUP", owner_business_id: "B1" },
      disconnection_info: { reason: "PRIMARY_INACTIVITY" },
    });

    await procesarWebhook({ cuerpo, deps });

    expect(desconexiones).toEqual([{ marcaId: HYDRUP.id, motivo: "PRIMARY_INACTIVITY" }]);
  });

  it("PARTNER_REMOVED de una WABA compartida desconecta todas sus marcas", async () => {
    const { deps, desconexiones, marcasPorWaba } = depsFalsas();
    const OTRA = { id: "marca-otra", slug: "otra", nombre: "Otra" } as Marca;
    marcasPorWaba.set("WABA-HYDRUP", [HYDRUP, OTRA]);
    const cuerpo = sobreCampo("account_update", {
      event: "PARTNER_REMOVED",
      waba_info: { waba_id: "WABA-HYDRUP" },
      disconnection_info: { reason: "PRIMARY_INACTIVITY" },
    });

    await procesarWebhook({ cuerpo, deps });

    expect(desconexiones).toEqual([
      { marcaId: HYDRUP.id, motivo: "PRIMARY_INACTIVITY" },
      { marcaId: OTRA.id, motivo: "PRIMARY_INACTIVITY" },
    ]);
  });

  it("PARTNER_REMOVED de una WABA sin marca no desconecta nada", async () => {
    const { deps, desconexiones } = depsFalsas();
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    await procesarWebhook({
      cuerpo: sobreCampo("account_update", { event: "PARTNER_REMOVED", waba_info: { waba_id: "WABA-NADIE" } }),
      deps,
    });

    expect(desconexiones).toHaveLength(0);
    infoSpy.mockRestore();
  });

  it("otros avisos solo se registran", async () => {
    const { deps, desconexiones } = depsFalsas();
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    await procesarWebhook({
      cuerpo: sobreCampo("account_update", { event: "PARTNER_ADDED", waba_info: { waba_id: "WABA-HYDRUP" } }),
      deps,
    });

    expect(desconexiones).toHaveLength(0);
    expect(infoSpy).toHaveBeenCalled();
    infoSpy.mockRestore();
  });
});

describe("crearLeadDeWhatsApp", () => {
  beforeEach(() => {
    crearLeadsMock.mockResolvedValue({ ok: true, creados: 1 });
    buscarLeadPorContactoMock.mockResolvedValue({
      id: "lead-9",
      negocio: "Lead de WhatsApp (611222333)",
      contacto: "Marta",
      ciudad: "",
      excluido: false,
      fase: "nuevo",
    });
  });

  it("crea el lead con el nombre del perfil como contacto y su origen", async () => {
    const lead = await crearLeadDeWhatsApp({
      marcaId: HYDRUP.id,
      waId: "34611222333",
      telefono: "611222333",
      nombre: "Marta",
      origen: "whatsapp",
      anuncio: null,
    });

    expect(lead).toEqual({
      id: "lead-9",
      negocio: "Lead de WhatsApp (611222333)",
      contacto: "Marta",
      ciudad: "",
      excluido: false,
      fase: "nuevo",
    });
    expect(listExclusionesMock).toHaveBeenCalledWith(HYDRUP.id);
    const entrada = crearLeadsMock.mock.calls[0][0];
    expect(entrada).toMatchObject({ marcaId: HYDRUP.id, origen: "whatsapp", origenDetalle: null });
    expect(entrada.leads[0]).toMatchObject({ contacto: "Marta", telefono: "611222333", excluido: false });
  });

  it("con las exclusiones ya leídas no vuelve a pedirlas", async () => {
    await crearLeadDeWhatsApp({
      marcaId: HYDRUP.id,
      waId: "34611222333",
      telefono: "611222333",
      nombre: null,
      origen: "whatsapp",
      anuncio: null,
      exclusiones: [{ id: "x1", marca_id: HYDRUP.id, nombre: null, email: null, telefono: "611222333", cif: null, created_at: "2026-01-01T00:00:00Z" }],
    });
    expect(listExclusionesMock).not.toHaveBeenCalled();
    expect(crearLeadsMock.mock.calls[0][0].leads[0].excluido).toBe(true);
  });

  it("sin nombre de perfil deja el contacto vacío", async () => {
    await crearLeadDeWhatsApp({ marcaId: HYDRUP.id, waId: "34611222333", telefono: "611222333", nombre: null, origen: "anuncio", anuncio: "AD-H" });
    const entrada = crearLeadsMock.mock.calls[0][0];
    expect(entrada).toMatchObject({ origen: "anuncio", origenDetalle: "AD-H" });
    expect(entrada.leads[0].contacto).toBe("");
  });

  it("un teléfono que está en las exclusiones de la marca crea el lead marcado como excluido", async () => {
    listExclusionesMock.mockResolvedValue([{ id: "x1", marca_id: HYDRUP.id, nombre: null, email: null, telefono: "+34 611 22 23 33", cif: null }]);

    await crearLeadDeWhatsApp({ marcaId: HYDRUP.id, waId: "34611222333", telefono: "611222333", nombre: "Marta", origen: "whatsapp", anuncio: null });

    expect(crearLeadsMock.mock.calls[0][0].leads[0].excluido).toBe(true);
  });
});

/* Lead tras el filtro --------------------------------------------------------- */

describe("lead tras el filtro", () => {
  /** Filtro: tipo de negocio por botón → cargo por botón → nombre escrito, y
   *  el lead solo nace en la ruta del nombre (`crear_lead`). «Soy particular»
   *  sale del filtro sin lead. La fase del primer botón se recuerda hasta
   *  que exista el lead. */
  const SECUENCIA_FILTRO: Secuencia = {
    version: 1,
    inicio: "tipo",
    pasos: {
      tipo: {
        tipo: "mensaje",
        texto: "¿Qué negocio tienes?",
        botones: [
          {
            texto: "Clínica dental",
            guardar_en_lead: { campo: "tipo_negocio", valor: "clinica_dental" },
            ruta: { ir_a: "cargo", fase: "contactado" },
          },
          { texto: "Soy particular", ruta: { fase: "fuera_de_perfil", terminar: true } },
        ],
      },
      cargo: {
        tipo: "mensaje",
        texto: "¿Cuál es tu cargo?",
        botones: [
          { texto: "Dueño", guardar_en_lead: { campo: "cargo", valor: "Dueño" }, ruta: { ir_a: "nombre" } },
          { texto: "Empleado", guardar_en_lead: { campo: "cargo", valor: "Empleado" }, ruta: { ir_a: "nombre" } },
        ],
      },
      nombre: {
        tipo: "mensaje",
        texto: "¿Cómo se llama tu negocio?",
        botones: [],
        guardar_respuesta_en: "nombre_negocio",
        campo_lead: "negocio",
        ruta: { crear_lead: true, avisar: true, ir_a: "cierre" },
      },
      cierre: { tipo: "mensaje", texto: "¡Gracias! Te llamamos hoy.", botones: [], ruta: { terminar: true } },
    },
  };
  const FILTRO_HYDRUP: SecuenciaFalsa & { marca_id: string } = {
    id: "s-filtro",
    marca_id: HYDRUP.id,
    estado: "activa",
    anuncios: [],
    pasos: SECUENCIA_FILTRO,
  };
  const WA = "34611222333";
  const CONV = `${HYDRUP.id}:${WA}`;

  const pulsar = (wamid: string, indice: number, titulo: string) => ({
    id: wamid,
    from: WA,
    timestamp: "1790000100",
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: `opcion_${indice}`, title: titulo } },
  });
  const enHydrup = (mensaje: Record<string, unknown>) =>
    sobrePorNumeros([{ numeroId: "PN-HYDRUP", nombre: "  Marta   López ", mensajes: [mensaje] }]);

  /** Recorre el filtro entero hasta el paso del nombre (sin contestarlo). */
  async function hastaElNombre(deps: Deps) {
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F2", 1, "Clínica dental")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F3", 1, "Dueño")), deps });
  }
  const nombreDelNegocio = (wamid = "wamid.F4") => enHydrup(textoLibre(wamid, WA, "Clínica Sonrisas"));

  it("el primer contacto de una secuencia con crear_lead no crea lead, pero arranca el guion", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas({ secuencias: [FILTRO_HYDRUP] });

    await expect(procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps })).resolves.toEqual({ procesados: 1 });

    expect(leadsCreados).toHaveLength(0);
    const conv = conversaciones.get(CONV);
    expect(conv?.lead_id).toBeNull();
    expect(conv?.estado).toBe("bot");
    expect(conv?.secuencia_id).toBe("s-filtro");
    expect(conv?.paso_actual).toBe("tipo");
    expect(enviosMensajero.map((e) => e.texto)).toEqual(["¿Qué negocio tienes?"]);
    expect(registrarActividadMock).not.toHaveBeenCalled();
  });

  it("un botón con guardar_en_lead guarda el dato pendiente en la conversación, sin crear lead", async () => {
    const { deps, conversaciones, leadsCreados } = depsFalsas({ secuencias: [FILTRO_HYDRUP] });
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F2", 1, "Clínica dental")), deps });

    expect(leadsCreados).toHaveLength(0);
    const conv = conversaciones.get(CONV);
    expect(conv?.lead_id).toBeNull();
    expect(conv?.estado).toBe("bot");
    expect(conv?.paso_actual).toBe("cargo");
    expect(conv?.datos["lead.tipo_negocio"]).toBe("clinica_dental");
    // La fase de la ruta no se pierde: se recuerda hasta que haya lead.
    expect(conv?.datos["lead.fase"]).toBe("contactado");
  });

  it("la respuesta escrita de un paso con campo_lead se guarda como negocio", async () => {
    const secuencia: SecuenciaFalsa & { marca_id: string } = {
      ...FILTRO_HYDRUP,
      pasos: {
        version: 1,
        inicio: "nombre",
        pasos: {
          nombre: { ...SECUENCIA_FILTRO.pasos.nombre, ruta: { ir_a: "otra" } },
          otra: { tipo: "mensaje", texto: "¿Algo más?", botones: [{ texto: "No", ruta: { crear_lead: true, avisar: true, terminar: true } }] },
        },
      },
    };
    const { deps, conversaciones, leadsCreados } = depsFalsas({ secuencias: [secuencia] });
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });

    await procesarWebhook({ cuerpo: nombreDelNegocio(), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.datos["lead.negocio"]).toBe("Clínica Sonrisas");
  });

  it("al llegar a crear_lead se crea UN lead con sus datos, se vincula y queda una nota con el filtro", async () => {
    const { deps, conversaciones, leadsCreados, leadsCompletados, fases, actividades } = depsFalsas({
      secuencias: [FILTRO_HYDRUP],
    });
    await hastaElNombre(deps);
    expect(leadsCreados).toHaveLength(0);

    await procesarWebhook({ cuerpo: nombreDelNegocio(), deps });

    expect(leadsCreados).toEqual([
      expect.objectContaining({
        marcaId: HYDRUP.id,
        telefono: "611222333",
        nombre: "Marta López",
        negocio: "Clínica Sonrisas",
        tipoNegocio: "clinica_dental",
        origen: "whatsapp",
        anuncio: null,
      }),
    ]);
    const conv = conversaciones.get(CONV);
    expect(conv?.lead_id).toBe("lead-1");
    // Avisa (la ruta lo pide): pasa a una persona.
    expect(conv?.estado).toBe("humana");
    // El cargo va aparte (columna con su propia migración).
    expect(leadsCompletados).toEqual([{ leadId: "lead-1", cambios: { cargo: "Dueño" } }]);
    // La fase recordada del primer botón se aplica al lead.
    expect(fases).toEqual([{ leadId: "lead-1", fase: "contactado" }]);
    const notas = actividades.filter((a) => a.tipo === "nota");
    expect(notas).toHaveLength(1);
    expect(notas[0].leadId).toBe("lead-1");
    expect(notas[0].nota).toContain("Clínica Sonrisas");
    expect(notas[0].nota).toContain("Clínica dental");
    expect(notas[0].nota).toContain("Dueño");
  });

  it("un reintento de Meta del mensaje que crea el lead no lo duplica", async () => {
    const { deps, leadsCreados, actividades } = depsFalsas({ secuencias: [FILTRO_HYDRUP] });
    await hastaElNombre(deps);

    await procesarWebhook({ cuerpo: nombreDelNegocio(), deps });
    await expect(procesarWebhook({ cuerpo: nombreDelNegocio(), deps })).resolves.toEqual({ procesados: 0 });

    expect(leadsCreados).toHaveLength(1);
    expect(actividades.filter((a) => a.tipo === "nota")).toHaveLength(1);
  });

  it("quien no pasa el filtro no aparece nunca en el CRM, ni aunque siga escribiendo", async () => {
    const { deps, conversaciones, leadsCreados, fases } = depsFalsas({ secuencias: [FILTRO_HYDRUP] });
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F2", 2, "Soy particular")), deps });
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F3", WA, "¿Hola?")), deps });
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F4", WA, "¿Sigue ahí alguien?")), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(fases).toHaveLength(0);
    expect(conversaciones.get(CONV)?.lead_id).toBeNull();
  });

  it("un teléfono que ya era lead se vincula y al pasar el filtro solo se completan sus campos vacíos", async () => {
    const { deps, conversaciones, leadsCreados, leadsCompletados, leadsPorTelefono } = depsFalsas({
      secuencias: [FILTRO_HYDRUP],
    });
    leadsPorTelefono.set("611222333", { id: "lead-conocido", negocio: "Clínica Previa", contacto: null, cargo: "Gerente" });

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-conocido");

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F2", 1, "Clínica dental")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F3", 1, "Dueño")), deps });
    await procesarWebhook({ cuerpo: nombreDelNegocio(), deps });

    expect(leadsCreados).toHaveLength(0);
    // Ni el negocio ni el cargo que ya tenía se pisan.
    expect(leadsCompletados).toEqual([
      { leadId: "lead-conocido", cambios: { tipo_negocio: "clinica_dental", contacto: "Marta López" } },
    ]);
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-conocido");
  });

  it("con anuncio, el lead nace al pasar el filtro con origen anuncio y su id", async () => {
    const { deps, leadsCreados, conversaciones } = depsFalsas({
      secuencias: [{ ...FILTRO_HYDRUP, anuncios: ["AD-F"] }],
    });
    const anuncio = mensajeDeAnuncio({ id: "wamid.A1", from: WA, referral: { source_id: "AD-F", headline: "Agua" } });

    await procesarWebhook({ cuerpo: enHydrup(anuncio), deps });
    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.paso_actual).toBe("tipo");

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F2", 1, "Clínica dental")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.F3", 2, "Empleado")), deps });
    await procesarWebhook({ cuerpo: nombreDelNegocio(), deps });

    expect(leadsCreados).toEqual([expect.objectContaining({ origen: "anuncio", anuncio: "AD-F", negocio: "Clínica Sonrisas" })]);
  });

  it("el chequeo de salud digital crea el lead al terminar, le manda su informe y deja el resumen en la ficha", async () => {
    avisosEmail.length = 0;
    const { deps, salientes, leadsCreados, actividades, conversaciones } = depsFalsas({
      secuencias: [{ ...FILTRO_HYDRUP, id: "s-quiz", anuncios: ["AD-Q"], pasos: SECUENCIA_QUIZ_SALUD_A }],
    });
    const anuncio = mensajeDeAnuncio({ id: "wamid.Q0", from: WA, referral: { source_id: "AD-Q", headline: "Chequeo" } });

    await procesarWebhook({ cuerpo: enHydrup(anuncio), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.Q1", 2, "Solo ficha Google")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.Q2", 1, "Boca a boca")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.Q3", 1, "En minutos")), deps });
    expect(leadsCreados).toHaveLength(0);

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.Q4", 1, "Ya mismo")), deps });

    expect(leadsCreados).toEqual([expect.objectContaining({ origen: "anuncio", anuncio: "AD-Q" })]);
    const informe = salientes.at(-1);
    expect(informe?.texto).toContain("*Tu salud digital: 50/100*");
    expect(informe?.texto).not.toContain("{{");
    expect(informe?.botones).toEqual(["Llamadme hoy", "Mejor mañana", "Prefiero por aquí"]);
    expect(conversaciones.get(CONV)?.paso_actual).toBe("informe_ya");
    const nota = actividades.find((a) => a.tipo === "nota")?.nota;
    expect(nota).toContain("Chequeo de salud digital: 50/100");
    expect(nota).toContain("quiere empezar ya");
    // Terminar el quiz no es pedir llamada: todavía no hay correo.
    expect(avisosEmail).toHaveLength(0);

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.Q5", 1, "Llamadme hoy")), deps });
    expect(avisosEmail).toEqual([{ leadId: "lead-1", nota: expect.stringContaining("Llamadme hoy") }]);
  });

  it("una secuencia sin crear_lead sigue creando el lead con el primer mensaje", async () => {
    const { deps, conversaciones, leadsCreados, leadsCompletados } = depsFalsas({
      secuencias: [{ ...FILTRO_HYDRUP, pasos: SECUENCIA_MINIMA }],
    });

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.F1")), deps });

    expect(leadsCreados).toHaveLength(1);
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-1");
    expect(conversaciones.get(CONV)?.datos).toEqual({});
    expect(leadsCompletados).toHaveLength(0);
  });
});

describe("«Tu web gratis»: filtros y campos web/redes", () => {
  const WEB_GRATIS: SecuenciaFalsa & { marca_id: string } = {
    id: "s-web-gratis",
    marca_id: HYDRUP.id,
    estado: "activa",
    anuncios: [],
    pasos: SECUENCIA_WEB_GRATIS,
  };
  const WA = "34611222333";
  const TEL = "611222333";
  const CONV = `${HYDRUP.id}:${WA}`;
  let n = 0;
  const enHydrup = (mensaje: Record<string, unknown>) =>
    sobrePorNumeros([{ numeroId: "PN-HYDRUP", nombre: "Lola", mensajes: [mensaje] }]);
  /** Pulsa un botón del paso en el que está la conversación, por su texto. */
  async function pulsar(deps: Deps, conversaciones: Map<string, Conversacion>, titulo: string) {
    const paso = SECUENCIA_WEB_GRATIS.pasos[conversaciones.get(CONV)?.paso_actual ?? ""];
    const indice = paso?.botones.findIndex((b) => b.texto === titulo) ?? -1;
    if (indice < 0) throw new Error(`No hay botón «${titulo}» en el paso ${conversaciones.get(CONV)?.paso_actual}`);
    n += 1;
    const mensaje = {
      id: `wamid.WG${n}`,
      from: WA,
      timestamp: "1790000100",
      type: "interactive",
      interactive: { type: "button_reply", button_reply: { id: `opcion_${indice + 1}`, title: titulo } },
    };
    await procesarWebhook({ cuerpo: enHydrup(mensaje), deps });
  }
  async function escribir(deps: Deps, texto: string) {
    n += 1;
    await procesarWebhook({ cuerpo: enHydrup(textoLibre(`wamid.WG${n}`, WA, texto)), deps });
  }
  /** Hasta el paso del coste: primer mensaje, «¡Empezamos!» y «Mi negocio». */
  async function hastaElCoste(f: ReturnType<typeof depsFalsas>) {
    await escribir(f.deps, "Hola, quiero mi web gratis");
    await pulsar(f.deps, f.conversaciones, "¡Empezamos!");
    await pulsar(f.deps, f.conversaciones, "Mi negocio");
    expect(f.conversaciones.get(CONV)?.paso_actual).toBe("coste");
  }
  /** Pasa los dos filtros y contesta el nombre del negocio. */
  async function hastaTieneWeb(f: ReturnType<typeof depsFalsas>) {
    await hastaElCoste(f);
    await pulsar(f.deps, f.conversaciones, "Sí, adelante");
    await pulsar(f.deps, f.conversaciones, "Cuanto antes");
    // Como la RPC real: sin nombre de negocio, el lead nace con el rótulo.
    const lead = f.leadsPorTelefono.get(TEL);
    if (lead && !lead.negocio) lead.negocio = `Lead de WhatsApp (${TEL})`;
    await escribir(f.deps, "Peluquería Lola, en Getafe");
    expect(f.conversaciones.get(CONV)?.paso_actual).toBe("tieneweb");
  }

  beforeEach(() => {
    avisosEmail.length = 0;
  });

  it("«Lo dejo aquí» no crea lead, ni aunque siga escribiendo", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaElCoste(f);
    await pulsar(f.deps, f.conversaciones, "Lo dejo aquí");
    expect(f.salientes.at(-1)?.texto).toContain("Esta promo es para quien quiere su web ya");
    await escribir(f.deps, "Vale, gracias");
    await escribir(f.deps, "¿Hola?");
    expect(f.leadsCreados).toHaveLength(0);
    expect(f.conversaciones.get(CONV)?.lead_id).toBeNull();
    expect(avisosEmail).toHaveLength(0);
  });

  it("«Solo estoy mirando» no crea lead", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaElCoste(f);
    await pulsar(f.deps, f.conversaciones, "Sí, adelante");
    await pulsar(f.deps, f.conversaciones, "Solo estoy mirando");
    await escribir(f.deps, "ok");
    expect(f.leadsCreados).toHaveLength(0);
    expect(f.conversaciones.get(CONV)?.lead_id).toBeNull();
  });

  it.each(["Cuanto antes", "En 1-3 meses"])("«%s» crea el lead con una nota de para qué y cuándo", async (cuando) => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaElCoste(f);
    await pulsar(f.deps, f.conversaciones, "Sí, adelante");
    await pulsar(f.deps, f.conversaciones, cuando);
    expect(f.leadsCreados).toHaveLength(1);
    expect(f.conversaciones.get(CONV)?.lead_id).toBe("lead-1");
    expect(f.conversaciones.get(CONV)?.paso_actual).toBe("nombre");
    const nota = f.actividades.find((a) => a.tipo === "nota")?.nota;
    expect(nota).toContain("Mi negocio");
    expect(nota).toContain(cuando);
  });

  it("con el lead ya creado, el nombre escrito completa el negocio y el enlace va a lead.web", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaTieneWeb(f);
    expect(f.leadsCompletados).toContainEqual({ leadId: "lead-1", cambios: { negocio: "Peluquería Lola, en Getafe" } });

    await pulsar(f.deps, f.conversaciones, "Sí");
    await escribir(f.deps, "https://peluquerialola.es");

    expect(f.leadsCompletados).toContainEqual({ leadId: "lead-1", cambios: { web: "https://peluquerialola.es" } });
    const conv = f.conversaciones.get(CONV);
    expect(conv?.estado).toBe("humana");
    expect(f.salientes.at(-1)?.texto).toContain("48-72 h laborables");
    expect(avisosEmail).toEqual([{ leadId: "lead-1", nota: expect.stringContaining("https://peluquerialola.es") }]);
  });

  it("una web que el lead ya tenía no se pisa", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    f.leadsPorTelefono.set(TEL, { id: "lead-conocido", negocio: "Peluquería Lola", web: "https://vieja.es" });
    await hastaTieneWeb(f);
    await pulsar(f.deps, f.conversaciones, "Sí");
    await escribir(f.deps, "https://nueva.es");
    expect(f.leadsCompletados.some((c) => c.cambios.web)).toBe(false);
    expect(f.leadsCompletados.some((c) => c.cambios.negocio)).toBe(false);
  });

  it("sin web, el usuario de redes va a completarLead como redes", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaTieneWeb(f);
    await pulsar(f.deps, f.conversaciones, "No");
    await pulsar(f.deps, f.conversaciones, "Sí");
    await escribir(f.deps, "@peluquerialola");
    expect(f.leadsCompletados).toContainEqual({ leadId: "lead-1", cambios: { redes: "@peluquerialola" } });
    expect(f.conversaciones.get(CONV)?.estado).toBe("humana");
  });

  it("sin web ni redes se manda el enlace del formulario y lo siguiente que escriba avisa a Paula", async () => {
    const f = depsFalsas({ secuencias: [WEB_GRATIS] });
    await hastaTieneWeb(f);
    await pulsar(f.deps, f.conversaciones, "No");
    await pulsar(f.deps, f.conversaciones, "No");
    expect(f.salientes.at(-1)?.texto).toContain("https://www.dinkbit.es/tu-web-gratis");
    expect(f.conversaciones.get(CONV)?.estado).toBe("bot");
    await escribir(f.deps, "Hecho");
    expect(f.conversaciones.get(CONV)?.estado).toBe("humana");
    expect(avisosEmail).toHaveLength(1);
  });
});

describe("crearLeadDeWhatsApp con los datos del filtro", () => {
  it("usa el negocio y el tipo de negocio que contestó el contacto", async () => {
    crearLeadsMock.mockResolvedValue({ ok: true, creados: 1 });
    buscarLeadPorContactoMock.mockResolvedValue({ id: "lead-9", negocio: "Clínica Sonrisas", contacto: "Marta", ciudad: "", excluido: false, fase: "nuevo" });

    await crearLeadDeWhatsApp({
      marcaId: HYDRUP.id,
      waId: "34611222333",
      telefono: "611222333",
      nombre: "Marta",
      origen: "whatsapp",
      anuncio: null,
      negocio: "Clínica Sonrisas",
      tipoNegocio: "clinica_dental",
    });

    expect(crearLeadsMock.mock.calls[0][0].leads[0]).toMatchObject({ negocio: "Clínica Sonrisas", tipo_negocio: "clinica_dental" });
  });
});

describe("lead tras el filtro: fallos, exclusiones y reinicios (fix round 1)", () => {
  const SEC: Secuencia = {
    version: 1,
    inicio: "tipo",
    pasos: {
      tipo: {
        tipo: "mensaje",
        texto: "¿Qué negocio tienes?",
        botones: [
          { texto: "Clínica dental", guardar_en_lead: { campo: "tipo_negocio", valor: "clinica_dental" }, ruta: { ir_a: "nombre" } },
          { texto: "Soy particular", ruta: { fase: "fuera_de_perfil", terminar: true } },
        ],
      },
      nombre: {
        tipo: "mensaje",
        texto: "¿Cómo se llama tu negocio?",
        botones: [],
        campo_lead: "negocio",
        ruta: { crear_lead: true, ir_a: "mas" },
      },
      mas: {
        tipo: "mensaje",
        texto: "¿Te llamamos?",
        botones: [{ texto: "Sí", ruta: { avisar: true, terminar: true } }],
      },
    },
  };
  const FILTRO: SecuenciaFalsa & { marca_id: string } = { id: "s-filtro", marca_id: HYDRUP.id, estado: "activa", anuncios: [], pasos: SEC };
  const WA = "34611222333";
  const CONV = `${HYDRUP.id}:${WA}`;
  const pulsar = (wamid: string, indice: number, titulo: string) => ({
    id: wamid,
    from: WA,
    timestamp: "1790000100",
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: `opcion_${indice}`, title: titulo } },
  });
  const enHydrup = (mensaje: Record<string, unknown>) =>
    sobrePorNumeros([{ numeroId: "PN-HYDRUP", nombre: "Marta", mensajes: [mensaje] }]);
  const EXCLUSION = { id: "x1", marca_id: HYDRUP.id, nombre: null, email: null, telefono: "611222333", cif: null, created_at: "2026-01-01T00:00:00Z" };

  async function hastaElNombre(deps: Deps) {
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R1")), deps });
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.R2", 1, "Clínica dental")), deps });
  }

  it("I1: si crear el lead falla tras el reclamo, el guion sigue y el siguiente mensaje crea UN lead", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas({ secuencias: [FILTRO] });
    await hastaElNombre(deps);
    const original = deps.crearLeadDeWhatsApp;
    let fallos = 0;
    deps.crearLeadDeWhatsApp = async (input) => {
      if (fallos === 0) {
        fallos += 1;
        throw new Error("hipo de Supabase");
      }
      return original(input);
    };

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R3", WA, "Clínica Sonrisas")), deps });

    expect(leadsCreados).toHaveLength(0);
    let conv = conversaciones.get(CONV);
    // No se fuerza a humana: el guion sigue y manda su paso.
    expect(conv?.estado).toBe("bot");
    expect(conv?.paso_actual).toBe("mas");
    expect(conv?.datos["lead.crear_pendiente"]).toBe("1");
    expect(enviosMensajero.at(-1)?.texto).toBe("¿Te llamamos?");

    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.R4", 1, "Sí")), deps });

    expect(leadsCreados).toEqual([expect.objectContaining({ negocio: "Clínica Sonrisas", tipoNegocio: "clinica_dental" })]);
    conv = conversaciones.get(CONV);
    expect(conv?.lead_id).toBe("lead-1");
    expect(conv?.datos["lead.crear_pendiente"]).toBeUndefined();
  });

  it("I1: si crear el lead pendiente vuelve a fallar en la fase A, el webhook da error (Meta reintenta) y el reintento lo crea", async () => {
    const { deps, leadsCreados } = depsFalsas({ secuencias: [FILTRO] });
    await hastaElNombre(deps);
    const original = deps.crearLeadDeWhatsApp;
    let fallos = 0;
    deps.crearLeadDeWhatsApp = async (input) => {
      if (fallos < 2) {
        fallos += 1;
        throw new Error("hipo de Supabase");
      }
      return original(input);
    };
    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R3", WA, "Clínica Sonrisas")), deps });

    await expect(procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.R4", 1, "Sí")), deps })).rejects.toThrow();
    await procesarWebhook({ cuerpo: enHydrup(pulsar("wamid.R4", 1, "Sí")), deps });

    expect(leadsCreados).toHaveLength(1);
  });

  it("I2: un contacto excluido no espera al filtro: se crea su lead excluido y no lleva bot", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero, actividades } = depsFalsas({ secuencias: [FILTRO] });
    deps.listExclusiones = async () => [EXCLUSION];

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R1")), deps });

    expect(leadsCreados).toHaveLength(1);
    const conv = conversaciones.get(CONV);
    expect(conv?.estado).toBe("humana");
    expect(enviosMensajero).toHaveLength(0);
    expect(actividades.map((a) => a.nota).join(" ")).toContain("exclusiones");
  });

  it("I2/I3: si el lead creado tras el filtro resulta excluido, pasa a humana y no se manda nada más ese turno", async () => {
    const { deps, conversaciones, leadsCreados, enviosMensajero } = depsFalsas({ secuencias: [FILTRO] });
    await hastaElNombre(deps);
    const enviadosAntes = enviosMensajero.length;
    deps.listExclusiones = async () => [EXCLUSION];

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R3", WA, "Clínica Sonrisas")), deps });

    expect(leadsCreados).toHaveLength(1);
    const conv = conversaciones.get(CONV);
    expect(conv?.estado).toBe("humana");
    expect(conv?.paso_actual).toBeNull();
    expect(enviosMensajero).toHaveLength(enviadosAntes);
  });

  it("I4: una secuencia que difiere el lead pero no puede arrancar crea el lead igualmente", async () => {
    const rota: SecuenciaFalsa & { marca_id: string } = { ...FILTRO, pasos: { ...SEC, inicio: "no_existe" } };
    const { deps, conversaciones, leadsCreados } = depsFalsas({ secuencias: [rota] });

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R1")), deps });

    expect(leadsCreados).toHaveLength(1);
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-1");
    expect(conversaciones.get(CONV)?.estado).toBe("humana");
  });

  it("ecos: en una marca cuya secuencia general difiere el lead, un eco no crea lead", async () => {
    const { deps, conversaciones, leadsCreados } = depsFalsas({ secuencias: [FILTRO] });

    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO-F" }]), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.lead_id).toBeNull();
    expect(conversaciones.get(CONV)?.estado).toBe("humana");
  });

  it("ecos: en esa marca, un eco a un teléfono que ya es lead sí lo vincula", async () => {
    const { deps, conversaciones, leadsCreados, leadsPorTelefono } = depsFalsas({ secuencias: [FILTRO] });
    leadsPorTelefono.set("611222333", { id: "lead-conocido" });

    await procesarWebhook({ cuerpo: sobreConEcos("PN-HYDRUP", [{ id: "wamid.ECO-F" }]), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-conocido");
  });

  it("historial: en una marca cuya secuencia general difiere el lead, el historial no crea lead", async () => {
    const { deps, conversaciones, leadsCreados, historial } = depsFalsas({ secuencias: [FILTRO] });

    await procesarWebhook({ cuerpo: sobreHistorial(), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.lead_id).toBeNull();
    expect(historial).toHaveLength(2);
  });

  it("historial: en esa marca, un teléfono que ya es lead se vincula", async () => {
    const { deps, conversaciones, leadsCreados, leadsPorTelefono } = depsFalsas({ secuencias: [FILTRO] });
    leadsPorTelefono.set("611222333", { id: "lead-conocido" });

    await procesarWebhook({ cuerpo: sobreHistorial(), deps });

    expect(leadsCreados).toHaveLength(0);
    expect(conversaciones.get(CONV)?.lead_id).toBe("lead-conocido");
  });

  it("M2: el negocio escrito se corta a 150 caracteres", async () => {
    const { deps, leadsCreados } = depsFalsas({ secuencias: [FILTRO] });
    await hastaElNombre(deps);

    await procesarWebhook({ cuerpo: enHydrup(textoLibre("wamid.R3", WA, "x".repeat(400))), deps });

    expect(leadsCreados[0]?.negocio).toHaveLength(150);
  });
});

/* Otro botón de la última pregunta, con la secuencia ya terminada ---------- */

describe("retomar la última pregunta", () => {
  const SECUENCIA_PEDIDO: Secuencia = {
    version: 1,
    inicio: "animas",
    pasos: {
      animas: {
        tipo: "mensaje",
        texto: "¿Te animas?",
        botones: [
          { texto: "Quiero pedir", ruta: { ir_a: "enlace", avisar: true } },
          { texto: "Tengo dudas", ruta: { ir_a: "paula", avisar: true } },
        ],
      },
      enlace: { tipo: "mensaje", texto: "Aquí tienes el enlace.", botones: [], ruta: { terminar: true } },
      paula: { tipo: "mensaje", texto: "Te escribe Paula.", botones: [], ruta: { terminar: true } },
    },
  };
  const pulsacion = (wamid: string, botonId: string, titulo: string, contexto: string) =>
    sobreConMensajes([
      {
        id: wamid,
        from: "34660415514",
        timestamp: "1790000100",
        type: "interactive",
        context: { from: "34600000000", id: contexto },
        interactive: { type: "button_reply", button_reply: { id: botonId, title: titulo } },
      },
    ]);
  const empezar = async () => {
    const f = depsFalsas({ secuencias: [{ id: "s-pedido", estado: "activa", anuncios: [], pasos: SECUENCIA_PEDIDO }] });
    await procesarWebhook({ cuerpo: sobreDeAnuncio("AD1"), deps: f.deps });
    const pregunta = f.salientes[0].wamid as string;
    await procesarWebhook({ cuerpo: pulsacion("wamid.P1", "opcion_1", "Quiero pedir", pregunta), deps: f.deps });
    return { ...f, pregunta, conv: () => f.conversaciones.get(`${MARCA.id}:34660415514`) };
  };

  it("tras terminar, otro botón de esa pregunta sigue por su rama", async () => {
    const { deps, salientes, pregunta, conv } = await empezar();
    expect(salientes.map((m) => m.texto)).toEqual(["¿Te animas?", "Aquí tienes el enlace."]);
    expect(conv()?.estado).toBe("humana");

    await procesarWebhook({ cuerpo: pulsacion("wamid.P2", "opcion_2", "Tengo dudas", pregunta), deps });

    expect(salientes.map((m) => m.texto)).toEqual(["¿Te animas?", "Aquí tienes el enlace.", "Te escribe Paula."]);
    expect(salientes[2].origen).toBe("bot");
    expect(conv()?.estado).toBe("humana");
  });

  it("si alguien del equipo ya ha escrito, el botón no reabre el bot", async () => {
    const { deps, salientes, pregunta, conv } = await empezar();
    await deps.guardarSaliente({ conversacionId: conv()!.id, wamid: "wamid.PANEL", texto: "Hola, soy Paula", origen: "panel" });

    await procesarWebhook({ cuerpo: pulsacion("wamid.P2", "opcion_2", "Tengo dudas", pregunta), deps });

    expect(salientes.map((m) => m.texto)).toEqual(["¿Te animas?", "Aquí tienes el enlace.", "Hola, soy Paula"]);
    expect(conv()?.estado).toBe("humana");
  });

  it("un botón de un mensaje que no es la última pregunta no reabre el bot", async () => {
    const { deps, salientes, conv } = await empezar();

    await procesarWebhook({ cuerpo: pulsacion("wamid.P2", "opcion_2", "Tengo dudas", "wamid.OTRO"), deps });

    expect(salientes).toHaveLength(2);
    expect(conv()?.estado).toBe("humana");
  });
});
