/**
 * Forma y validación de una secuencia de WhatsApp (fase 1, sin envío real).
 * Módulo puro (sin `server-only`): lo usan el editor, el simulador y el
 * servidor. Los pasos se guardan en jsonb y SIEMPRE se validan con zod al
 * escribir y al leer: una secuencia guardada con una forma inválida no debe
 * romper la pantalla, se enseña el error (`parsearSecuencia`).
 *
 * `parsearSecuencia` solo comprueba la forma (textos, límites de WhatsApp,
 * ids de paso). Las reglas de negocio —que el inicio exista, que las rutas
 * lleven a algún sitio, que las variables estén permitidas…— las comprueba
 * `validarSecuencia`, que no rechaza nada: da avisos, graves o no, para que
 * el editor los enseñe y la activación los bloquee cuando toque.
 *
 * Spec: docs/superpowers/specs/2026-09-18-secuencias-whatsapp-design.md
 */

import { z } from "zod";
import { esFaseDescarte, FASES, TIPOS_NEGOCIO, type Fase } from "./dominio";
import { AREAS_QUIZ, CAMPOS_QUIZ, esCampoQuiz, valoresDeCampoQuiz, VARIABLES_QUIZ } from "./quiz";

/** Variables siempre disponibles; cada marca puede añadir las suyas. */
export const VARIABLES_BASE = ["negocio", "contacto", "ciudad", "marca", "remitente"] as const;

const ID_PASO_RE = /^[a-z0-9_-]{1,24}$/;
const VARIABLE_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Qué ocurre tras un botón (o tras un paso sin botones): ir a otro paso,
 *  cambiar de fase, esperar unos días, avisar a la comercial o terminar. */
export interface Ruta {
  ir_a?: string;
  fase?: Fase;
  esperar_dias?: number;
  avisar?: boolean;
  terminar?: boolean;
  /** Lead tras el filtro: al aplicar esta ruta se crea el lead (o se completa
   *  el que ya hubiera) con los datos que el contacto ha ido contestando. Una
   *  secuencia con alguna ruta así NO crea el lead con el primer mensaje
   *  (`difiereLead`): quien no llega aquí no entra nunca en el CRM. */
  crear_lead?: boolean;
}

/** Campos del lead que puede rellenar un botón. Los `quiz_*` son las
 *  respuestas del chequeo de salud digital (ver `quiz.ts`). */
export const CAMPOS_LEAD_BOTON = ["tipo_negocio", "cargo", ...CAMPOS_QUIZ] as const;
/** Campos del lead que puede rellenar una respuesta escrita. `web` va a la
 *  columna `web`; `redes` (usuario o enlace de Instagram/Facebook) va a
 *  `extra.redes`, o a una nota si la base aún no tiene `extra`. */
export const CAMPOS_LEAD_RESPUESTA = ["negocio", "cargo", "web", "redes"] as const;
export type CampoLeadBoton = (typeof CAMPOS_LEAD_BOTON)[number];
export type CampoLeadRespuesta = (typeof CAMPOS_LEAD_RESPUESTA)[number];

/**
 * Clave en `datos` (de la conversación o de la simulación) donde se guarda un
 * dato pendiente del lead mientras el lead todavía no existe. El prefijo las
 * separa de las claves que elige quien escribe la secuencia
 * (`guardar_respuesta_en`), que podrían llamarse igual.
 */
export function claveDatoLead(
  campo: CampoLeadBoton | CampoLeadRespuesta | "fase" | "anuncio" | "diferido" | "crear_pendiente" | "filtro_pasado",
): string {
  return `${PREFIJO_DATO_LEAD}${campo}`;
}

/** Prefijo reservado de las claves de `claveDatoLead`. */
export const PREFIJO_DATO_LEAD = "lead.";

/** Largo máximo de un dato escrito que va al lead (negocio, cargo, web, redes). */
export const MAX_DATO_LEAD = 150;

export interface Boton {
  texto: string;
  ruta: Ruta;
  /** Al pulsarlo, `valor` se guarda como dato pendiente del lead. Para
   *  `tipo_negocio`, `valor` es uno de `TIPOS_NEGOCIO`. */
  guardar_en_lead?: { campo: CampoLeadBoton; valor: string };
}

export interface Paso {
  tipo: "mensaje";
  texto: string;
  /** Solo el paso de inicio puede serlo: hace falta plantilla aprobada por Meta. */
  plantilla?: boolean;
  botones: Boton[];
  guardar_respuesta_en?: string;
  /** La respuesta ESCRITA de este paso (sin botones) va además a este campo
   *  del lead. */
  campo_lead?: CampoLeadRespuesta;
  /** Ruta de un paso sin botones (si no, la conversación se queda parada). */
  ruta?: Ruta;
}

export interface Secuencia {
  version: 1;
  inicio: string;
  pasos: Record<string, Paso>;
}

const rutaSchema: z.ZodType<Ruta> = z.object({
  ir_a: z.string().min(1, "El destino de la ruta no puede estar vacío.").optional(),
  fase: z.enum(FASES, { message: "Fase no válida." }).optional(),
  esperar_dias: z.number("Los días de espera no son un número válido.").optional(),
  avisar: z.boolean().optional(),
  terminar: z.boolean().optional(),
  crear_lead: z.boolean().optional(),
});

const botonSchema: z.ZodType<Boton> = z.object({
  texto: z
    .string()
    .min(1, "El texto del botón no puede estar vacío.")
    .max(20, "El texto del botón no puede pasar de 20 caracteres: es lo que admite WhatsApp."),
  ruta: rutaSchema,
  guardar_en_lead: z
    .object({
      campo: z.enum(CAMPOS_LEAD_BOTON, { message: "Campo del lead no válido." }),
      valor: z.string().min(1, "Falta el valor que se guarda en el lead.").max(120),
    })
    .optional(),
});

const pasoSchema: z.ZodType<Paso> = z.object({
  tipo: z.literal("mensaje", { message: "El tipo de paso tiene que ser «mensaje»." }),
  texto: z
    .string()
    .min(1, "El texto del paso no puede estar vacío.")
    .max(1024, "El texto del paso no puede pasar de 1024 caracteres."),
  plantilla: z.boolean().optional(),
  botones: z.array(botonSchema).max(3, "Un paso admite como mucho 3 botones."),
  guardar_respuesta_en: z
    .string()
    .min(1)
    .refine((clave) => !clave.startsWith(PREFIJO_DATO_LEAD), {
      message: `El nombre donde se guarda la respuesta no puede empezar por «${PREFIJO_DATO_LEAD}»: está reservado para los datos del lead.`,
    })
    .optional(),
  campo_lead: z.enum(CAMPOS_LEAD_RESPUESTA, { message: "Campo del lead no válido." }).optional(),
  ruta: rutaSchema.optional(),
});

export const secuenciaSchema: z.ZodType<Secuencia> = z.object({
  version: z.literal(1, { message: "Versión de secuencia no soportada." }),
  inicio: z.string().min(1, "Falta el paso de inicio."),
  pasos: z.record(
    z.string().regex(ID_PASO_RE, "El id de un paso solo admite minúsculas, números, «_» y «-» (máximo 24)."),
    pasoSchema,
  ),
});

export function parsearSecuencia(raw: unknown): { ok: true; secuencia: Secuencia } | { ok: false; error: string } {
  const r = secuenciaSchema.safeParse(raw);
  if (r.success) return { ok: true, secuencia: r.data };
  return { ok: false, error: r.error.issues[0]?.message ?? "La secuencia no tiene una forma válida." };
}

/** Cuántos anuncios puede servir una secuencia como mucho. */
export const MAX_ANUNCIOS = 20;
const ID_ANUNCIO_RE = /^\d{6,30}$/;

/**
 * Lee los IDs de anuncio de Meta que se escriben en el editor (separados por
 * comas, espacios o saltos de línea), sin repetir. Vacío es válido: es la
 * secuencia por defecto de la marca, la que sirve a quien no viene de un
 * anuncio asignado a otra.
 */
export function parsearAnuncios(texto: string): { ok: true; anuncios: string[] } | { ok: false; error: string } {
  const anuncios = [...new Set(texto.split(/[\s,;]+/).filter(Boolean))];
  const malo = anuncios.find((a) => !ID_ANUNCIO_RE.test(a));
  if (malo) return { ok: false, error: `«${malo}» no parece un ID de anuncio de Meta: son solo números.` };
  if (anuncios.length > MAX_ANUNCIOS) return { ok: false, error: `Como mucho ${MAX_ANUNCIOS} anuncios por secuencia.` };
  return { ok: true, anuncios };
}

/** Punto de partida al crear una secuencia: un paso de plantilla con un botón. */
export function secuenciaVacia(): Secuencia {
  return {
    version: 1,
    inicio: "p1",
    pasos: {
      p1: {
        tipo: "mensaje",
        plantilla: true,
        texto: "Hola {{contacto}}, soy {{remitente}} de {{marca}}. ¿Tienes un minuto?",
        botones: [{ texto: "Sí, cuéntame", ruta: { terminar: true } }],
      },
    },
  };
}

/** Nombres de variable usados en un texto (`{{negocio}}` → `"negocio"`), sin repetir. */
export function variablesEnTexto(texto: string): string[] {
  const encontradas: string[] = [];
  for (const coincidencia of texto.matchAll(VARIABLE_RE)) {
    const nombre = coincidencia[1];
    if (!encontradas.includes(nombre)) encontradas.push(nombre);
  }
  return encontradas;
}

/** Sustituye las variables con valor; las que faltan se dejan tal cual (para
 *  ver el hueco) y se listan en `faltan`. */
export function renderizarTexto(
  texto: string,
  valores: Record<string, string | null>,
): { texto: string; faltan: string[] } {
  const faltan: string[] = [];
  const resultado = texto.replace(VARIABLE_RE, (coincidencia, nombre: string) => {
    const valor = valores[nombre];
    if (valor === undefined || valor === null) {
      if (!faltan.includes(nombre)) faltan.push(nombre);
      return coincidencia;
    }
    return valor;
  });
  return { texto: resultado, faltan };
}

/** Destinos (`ir_a`) de los botones de un paso y de su ruta propia, sin repetir. */
export function siguientesPasos(s: Secuencia, id: string): string[] {
  const paso = s.pasos[id];
  if (!paso) return [];
  const destinos: string[] = [];
  const rutas: Ruta[] = [...paso.botones.map((b) => b.ruta), ...(paso.ruta ? [paso.ruta] : [])];
  for (const ruta of rutas) {
    if (ruta.ir_a && !destinos.includes(ruta.ir_a)) destinos.push(ruta.ir_a);
  }
  return destinos;
}

/** Si la secuencia es un chequeo de salud digital: algún botón guarda una
 *  respuesta del quiz (ver `quiz.ts`). */
export function usaQuiz(s: Secuencia): boolean {
  return Object.values(s.pasos).some((paso) => paso.botones.some((b) => b.guardar_en_lead && esCampoQuiz(b.guardar_en_lead.campo)));
}

/** Si la secuencia crea el lead al pasar el filtro (alguna ruta con
 *  `crear_lead`) en vez de con el primer mensaje. */
export function difiereLead(s: Secuencia): boolean {
  return Object.values(s.pasos).some((paso) => rutasDelPaso(paso).some((ruta) => ruta.crear_lead === true));
}

export interface Aviso {
  paso: string;
  mensaje: string;
  grave: boolean;
}

function rutasDelPaso(paso: Paso): Ruta[] {
  return [...paso.botones.map((b) => b.ruta), ...(paso.ruta ? [paso.ruta] : [])];
}

/**
 * Comprueba las reglas de negocio de una secuencia ya parseada. No rechaza
 * nada: devuelve avisos (graves o no) para que el editor los enseñe. Las
 * graves impiden activar la secuencia (`activarSecuencia`, fase 4).
 */
export function validarSecuencia(s: Secuencia, variablesExtra: string[] = []): Aviso[] {
  const avisos: Aviso[] = [];
  const variablesValidas = new Set<string>([...VARIABLES_BASE, ...VARIABLES_QUIZ, ...variablesExtra]);
  const idsPasos = new Set(Object.keys(s.pasos));

  // 1. El inicio existe entre los pasos.
  if (!idsPasos.has(s.inicio)) {
    avisos.push({ paso: s.inicio, mensaje: `El paso de inicio «${s.inicio}» no existe.`, grave: true });
  }

  for (const [id, paso] of Object.entries(s.pasos)) {
    // 2. Todo ir_a apunta a un paso existente. 9. terminar no lleva ir_a.
    // 8. esperar_dias entre 1 y 90.
    for (const ruta of rutasDelPaso(paso)) {
      if (ruta.ir_a && !idsPasos.has(ruta.ir_a)) {
        avisos.push({ paso: id, mensaje: `El destino «${ruta.ir_a}» no existe.`, grave: true });
      }
      if (ruta.terminar && ruta.ir_a) {
        avisos.push({
          paso: id,
          mensaje: "Una ruta que termina la conversación no puede llevar también a otro paso.",
          grave: true,
        });
      }
      if (ruta.esperar_dias !== undefined && (ruta.esperar_dias < 1 || ruta.esperar_dias > 90)) {
        avisos.push({ paso: id, mensaje: "La espera tiene que ser de entre 1 y 90 días.", grave: true });
      }
    }

    // 4. Un paso sin botones necesita ruta: si no, la conversación se queda parada.
    if (paso.botones.length === 0 && !paso.ruta) {
      avisos.push({
        paso: id,
        mensaje: "Este paso no tiene botones ni ruta: la conversación se quedaría parada.",
        grave: true,
      });
    }

    // 5. Ningún botón repite texto dentro del mismo paso.
    const textosVistos = new Set<string>();
    for (const boton of paso.botones) {
      if (textosVistos.has(boton.texto)) {
        avisos.push({ paso: id, mensaje: `Hay más de un botón con el texto «${boton.texto}».`, grave: false });
      }
      textosVistos.add(boton.texto);
    }

    // 6. Las variables usadas están en VARIABLES_BASE o en variablesExtra.
    for (const variable of variablesEnTexto(paso.texto)) {
      if (!variablesValidas.has(variable)) {
        avisos.push({ paso: id, mensaje: `La variable «{{${variable}}}» no existe.`, grave: true });
      }
    }

    // 11. Lo que un botón guarda en el lead tiene que ser un valor válido.
    for (const boton of paso.botones) {
      const g = boton.guardar_en_lead;
      if (g?.campo === "tipo_negocio" && !(TIPOS_NEGOCIO as readonly string[]).includes(g.valor)) {
        avisos.push({
          paso: id,
          mensaje: `El botón «${boton.texto}» guarda un tipo de negocio que no existe («${g.valor}»).`,
          grave: true,
        });
      }
      if (g && esCampoQuiz(g.campo) && !valoresDeCampoQuiz(g.campo).includes(g.valor)) {
        avisos.push({
          paso: id,
          mensaje: `El botón «${boton.texto}» guarda en el quiz un valor que no existe («${g.valor}»).`,
          grave: true,
        });
      }
    }

    // 12. `campo_lead` solo se usa con una respuesta escrita (paso sin botones).
    if (paso.campo_lead && paso.botones.length > 0) {
      avisos.push({
        paso: id,
        mensaje: "Este paso tiene botones: lo que se guarda en el lead se elige en cada botón, no con la respuesta escrita.",
        grave: false,
      });
    }

    // 7. Solo el paso de inicio puede ser plantilla.
    if (paso.plantilla && id !== s.inicio) {
      avisos.push({
        paso: id,
        mensaje: "Solo el primer paso puede ser una plantilla: el resto va dentro de la ventana de 24 horas.",
        grave: false,
      });
    }
  }

  // 14. Un paso que enseña el resultado del quiz necesita que la secuencia
  // pregunte las tres áreas que puntúan: sin alguna, la nota no se puede
  // calcular y al contacto le llegaría el hueco «{{quiz_informe}}» tal cual.
  const usaQuiz = Object.entries(s.pasos).filter(([, paso]) =>
    variablesEnTexto(paso.texto).some((v) => (VARIABLES_QUIZ as readonly string[]).includes(v)),
  );
  if (usaQuiz.length > 0) {
    const preguntadas = new Set<string | undefined>(
      Object.values(s.pasos).flatMap((paso) => paso.botones.map((b) => b.guardar_en_lead?.campo)),
    );
    const faltan = AREAS_QUIZ.filter((area) => !preguntadas.has(`quiz_${area}`));
    if (faltan.length > 0) {
      for (const [id] of usaQuiz) {
        avisos.push({
          paso: id,
          mensaje: `Este paso enseña el resultado del quiz, pero ningún botón guarda ${faltan.join(", ")}: la nota no se podría calcular.`,
          grave: true,
        });
      }
    }
  }

  // 3. Todo paso es alcanzable desde el inicio.
  if (idsPasos.has(s.inicio)) {
    const alcanzables = new Set<string>([s.inicio]);
    const pendientes = [s.inicio];
    while (pendientes.length > 0) {
      const actual = pendientes.pop() as string;
      for (const destino of siguientesPasos(s, actual)) {
        if (idsPasos.has(destino) && !alcanzables.has(destino)) {
          alcanzables.add(destino);
          pendientes.push(destino);
        }
      }
    }
    for (const id of idsPasos) {
      if (!alcanzables.has(id)) {
        avisos.push({ paso: id, mensaje: "No hay ningún camino desde el inicio hasta este paso.", grave: false });
        // 13. Un `crear_lead` al que no se llega hace que la secuencia no cree
        // NUNCA el lead: ni con el primer mensaje (difiere) ni después.
        if (rutasDelPaso(s.pasos[id]).some((ruta) => ruta.crear_lead)) {
          avisos.push({
            paso: id,
            mensaje: "Este paso crea el lead, pero no se llega a él: la secuencia no crearía nunca ningún lead.",
            grave: true,
          });
        }
      }
    }
  }

  // 10. Ningún camino acaba sin avisar a la comercial.
  //
  // Existe por un fallo real y caro de esta entrega: las dos secuencias de
  // captación llevaban el `avisar` en la ruta del PASO de cierre, y el motor no
  // aplica la ruta del paso al que entra con `ir_a` (ver `aplicarRuta` en
  // `simulador.ts`). El lead pulsaba su problema, recibía el cierre que le
  // promete «Le digo a mi compañera que te escriba», y la conversación se
  // quedaba viva en `bot` sin aviso, sin nota y sin cambio de fase: un lead
  // pagado en Meta del que nadie se enteraba. Lo mismo pasa si alguien
  // desmarca la casilla «avisar» de un botón desde el editor del panel, y esa
  // fila de Supabase es la que corre de verdad — los tests del repo miran las
  // constantes del código, no la secuencia editada.
  //
  // Solo se aplica si la secuencia avisa en ALGÚN camino. Un guion que no
  // promete ninguna llamada es legítimo (informa y se despide); lo que no es
  // legítimo es que avise en dos caminos y en el tercero no, porque entonces la
  // propia secuencia demuestra que pretende un traspaso a una persona.
  //
  // Y un camino que deja el lead en una fase de DESCARTE tampoco se marca: un
  // botón de salida («No me llaméis») es precisamente el tercer camino que
  // legítimamente no quiere llamada, y el descarte queda registrado en el CRM.
  // Sin esta excepción la regla apagaba campañas vivas: `guardarSecuencia` no
  // solo bloquea la activación, baja a `borrador` una secuencia que estaba
  // `activa` devolviendo `{ ok: true }`, así que añadir ese botón desde el panel
  // dejaba a todos los leads del anuncio cayendo al respaldo genérico sin que
  // nada lo dijera.
  //
  // Esta regla ACONSEJA; lo que GARANTIZA que el bot no cierre una conversación
  // en silencio es `procesar.ts`, que entrega a una persona cualquier
  // transición que no produzca mensaje, ni aviso, ni descarte. Por eso aquí se
  // puede ser prudente con los falsos positivos: la red de seguridad está en el
  // motor, no en el validador.
  const avisaEnAlgunCamino = Object.values(s.pasos).some((paso) =>
    rutasDelPaso(paso).some((ruta) => ruta.avisar),
  );
  if (avisaEnAlgunCamino && idsPasos.has(s.inicio)) {
    // Las rutas que el motor puede TOMAR desde un paso. Un paso con botones no
    // aplica nunca su propia `ruta`: `responderTexto` trata el texto libre
    // sobre un paso con botones como salirse del guion, y eso ya levanta su
    // aviso. Un paso sin botones sí aplica la suya.
    const rutasTomables = (paso: Paso): Ruta[] =>
      paso.botones.length > 0 ? paso.botones.map((b) => b.ruta) : paso.ruta ? [paso.ruta] : [];

    // Dos banderas separadas, y la distinción entre ellas es todo el asunto:
    //
    // - `avisado`: por este camino ya se pidió que avisen a una persona. Se
    //   HEREDA sin más: una vez que alguien va a llamar, va a llamar.
    // - `descartado`: por este camino el lead quedó en una fase de descarte. Se
    //   hereda SOLO mientras los pasos no vuelvan a ofrecer botones. Un paso con
    //   botones reabre la conversación, y lo que el lead elija ahí es una
    //   decisión nueva que el descarte anterior ya no cubre.
    //
    // Meterlas en una sola bandera fue un fallo de verdad: heredar el descarte
    // por todo el subárbol dejaba de marcar un camino que SÍ promete llamada.
    // Un paso de despedida que ofrece una puerta de vuelta («Bueno, llamadme»
    // → «¡Perfecto! Te llamamos hoy mismo.») quedaba exento, el lead se iba con
    // esa promesa por escrito, marcado como `perdido` y sin que nadie lo
    // supiera — el Critical original de esta rama, de vuelta. Y la red de
    // seguridad de `procesar.ts` no lo coge, porque ahí SÍ hay mensaje.
    //
    // El visitado lleva las dos banderas: con una sola, un ciclo entre pasos
    // podría colgar la validación o saltarse un camino.
    const sinRecoger = new Set<string>();
    const vistos = new Set<string>();
    type Pendiente = { id: string; avisado: boolean; descartado: boolean };
    const pendientes: Pendiente[] = [{ id: s.inicio, avisado: false, descartado: false }];
    while (pendientes.length > 0) {
      const { id, avisado, descartado } = pendientes.pop() as Pendiente;
      const clave = `${id}:${avisado}:${descartado}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);

      const paso = s.pasos[id];
      if (!paso) continue;
      // El descarte heredado caduca al entrar en un paso que vuelve a preguntar.
      const descarteVigente = paso.botones.length === 0 ? descartado : false;
      for (const ruta of rutasTomables(paso)) {
        const yaAvisado = avisado || !!ruta.avisar;
        // Un cierre con fase de descarte está recogido: el lead dijo que no y
        // queda registrado. No hace falta que además avise a nadie.
        const yaDescartado = descarteVigente || esFaseDescarte(ruta.fase);
        const recogido = yaAvisado || yaDescartado;
        // El mismo orden que `aplicarRuta`, que es lo que de verdad decide a
        // dónde va el guion: `terminar` gana a `esperar_dias`, y este a `ir_a`.
        if (ruta.terminar) {
          if (!recogido) sinRecoger.add(id);
          continue;
        }
        if (ruta.esperar_dias !== undefined) {
          // Una espera no deja al lead sin recoger: `procesar.ts` persiste
          // `reanudar_en` y entrega la conversación a una persona, porque no
          // hay cron que la reanude (ronda B1, arreglo 2).
          continue;
        }
        if (ruta.ir_a) {
          // Un destino inexistente ya lo dice la regla 2, con su propio aviso
          // grave: repetirlo aquí solo añadiría ruido al mismo error.
          if (idsPasos.has(ruta.ir_a)) {
            pendientes.push({ id: ruta.ir_a, avisado: yaAvisado, descartado: yaDescartado });
          }
          continue;
        }
        // Ruta vacía: `aplicarRuta` pone `pasoActual` a null y la conversación
        // se acaba igual, solo que sin decirlo.
        if (!recogido) sinRecoger.add(id);
      }
    }

    for (const id of sinRecoger) {
      avisos.push({
        paso: id,
        mensaje: "Hay un camino que acaba aquí sin avisar a la comercial: el lead se queda sin que nadie le recoja.",
        grave: true,
      });
    }
  }

  return avisos;
}
