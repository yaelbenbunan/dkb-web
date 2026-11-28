import { describe, expect, test } from "vitest";
import {
  parsearSecuencia,
  renderizarTexto,
  secuenciaVacia,
  siguientesPasos,
  validarSecuencia,
  difiereLead,
  variablesEnTexto,
  type Secuencia,
} from "../ventas/secuencias";

/** Secuencia de dos pasos sin ningún problema, para partir de un caso limpio. */
function base(): Secuencia {
  return {
    version: 1,
    inicio: "p1",
    pasos: {
      p1: {
        tipo: "mensaje",
        plantilla: true,
        texto: "Hola {{contacto}}, soy {{remitente}} de {{marca}}.",
        botones: [
          { texto: "Sí", ruta: { ir_a: "p2" } },
          { texto: "No", ruta: { terminar: true } },
        ],
      },
      p2: {
        tipo: "mensaje",
        texto: "Genial, cuéntame más.",
        botones: [],
        ruta: { terminar: true },
      },
    },
  };
}

describe("validarSecuencia", () => {
  test("una secuencia sin problemas no da ningún aviso", () => {
    expect(validarSecuencia(base())).toEqual([]);
  });

  test("regla 1: el inicio tiene que existir entre los pasos (grave)", () => {
    const s = base();
    s.inicio = "no-existe";
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "no-existe" && a.grave)).toBe(true);
  });

  test("regla 2: un ir_a tiene que apuntar a un paso que exista (grave)", () => {
    const s = base();
    s.pasos.p1.botones[0].ruta = { ir_a: "px" };
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p1" && a.grave)).toBe(true);
  });

  test("regla 3: un paso al que no llega nadie desde el inicio es un aviso", () => {
    const s = base();
    s.pasos.p3 = { tipo: "mensaje", texto: "Nadie llega aquí.", botones: [], ruta: { terminar: true } };
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p3" && a.grave === false)).toBe(true);
  });

  test("regla 4: un paso sin botones necesita ruta, si no la conversación se queda parada (grave)", () => {
    const s = base();
    delete s.pasos.p2.ruta;
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p2" && a.grave)).toBe(true);
  });

  test("regla 5: dos botones del mismo paso no pueden repetir texto (aviso)", () => {
    const s = base();
    s.pasos.p1.botones[1].texto = "Sí";
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p1" && a.grave === false)).toBe(true);
  });

  test("regla 6: las variables usadas tienen que estar permitidas (grave)", () => {
    const s = base();
    s.pasos.p1.texto = "Hola {{contacto}}, esto vale {{precio_secreto}}.";
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p1" && a.grave)).toBe(true);
  });

  test("las variables extra pasadas a validarSecuencia sí están permitidas", () => {
    const s = base();
    s.pasos.p1.texto = "Hola {{contacto}}, esto vale {{precio_mayorista}}.";
    const avisos = validarSecuencia(s, ["precio_mayorista"]);
    expect(avisos.some((a) => a.paso === "p1" && a.grave)).toBe(false);
  });

  test("regla 7: solo el paso de inicio puede ser plantilla (aviso)", () => {
    const s = base();
    s.pasos.p2.plantilla = true;
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p2" && a.grave === false)).toBe(true);
  });

  test("regla 8: esperar_dias tiene que estar entre 1 y 90 (grave)", () => {
    const s = base();
    s.pasos.p1.botones[1].ruta = { esperar_dias: 200, ir_a: "p1" };
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p1" && a.grave)).toBe(true);
  });

  test("regla 9: una ruta que termina no puede llevar también a otro paso (grave)", () => {
    const s = base();
    s.pasos.p1.botones[1].ruta = { terminar: true, ir_a: "p2" };
    const avisos = validarSecuencia(s);
    expect(avisos.some((a) => a.paso === "p1" && a.grave)).toBe(true);
  });
});

/** Secuencia con la forma de las de captación: el inicio pregunta el problema y
 *  cada botón avisa a la comercial y lleva a su cierre, que termina. */
function conHandoff(): Secuencia {
  return {
    version: 1,
    inicio: "inicio",
    pasos: {
      inicio: {
        tipo: "mensaje",
        texto: "¿Cuál es tu problema?",
        botones: [
          { texto: "Faltan pacientes", ruta: { avisar: true, fase: "interesado", ir_a: "cierre_a" } },
          { texto: "No vuelven", ruta: { avisar: true, fase: "interesado", ir_a: "cierre_b" } },
        ],
      },
      cierre_a: { tipo: "mensaje", texto: "Te escribe mi compañera.", botones: [], ruta: { terminar: true } },
      cierre_b: { tipo: "mensaje", texto: "Te escribe mi compañera.", botones: [], ruta: { terminar: true } },
    },
  };
}

/** Los avisos de la regla 10, por el texto con el que los ve la comercial. */
const sinAviso = (avisos: ReturnType<typeof validarSecuencia>) =>
  avisos.filter((a) => /sin avisar a la comercial/i.test(a.mensaje));

describe("validarSecuencia, regla 10: caminos que acaban sin avisar a la comercial", () => {
  test("una secuencia que avisa en todos sus caminos no da ningún aviso", () => {
    expect(validarSecuencia(conHandoff())).toEqual([]);
  });

  test("desmarcar «avisar» en un solo botón es grave: ese tercio del tráfico se queda sin recoger", () => {
    // El CRITICAL de esta rama, pero por el panel: la comercial retoca el copy
    // y desmarca la casilla de un botón. El lead recibe el cierre que le
    // promete una llamada y nadie se entera.
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { fase: "interesado", ir_a: "cierre_a" };
    const avisos = sinAviso(validarSecuencia(s));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ paso: "cierre_a", grave: true });
  });

  test("el aviso vale igual si vive en la ruta del paso de cierre y no en el botón", () => {
    // Lo que importa es si el MOTOR levanta el aviso en ese camino, no en qué
    // ruta está escrito. En un cierre sin botones, `responderTexto` sí aplica
    // la ruta del paso, así que ahí también cuenta.
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { fase: "interesado", ir_a: "cierre_a" };
    s.pasos.cierre_a.ruta = { avisar: true, terminar: true };
    expect(sinAviso(validarSecuencia(s))).toEqual([]);
  });

  test("una secuencia que no avisa en ningún camino NO se marca", () => {
    // Un guion que no promete ninguna llamada es legítimo: informa y se
    // despide. La regla solo salta cuando la propia secuencia demuestra que
    // pretende un traspaso a persona, avisando en algún camino.
    const s = base();
    expect(sinAviso(validarSecuencia(s))).toEqual([]);
    expect(sinAviso(validarSecuencia(secuenciaVacia()))).toEqual([]);
  });

  test("un botón de descarte NO se marca: el cierre queda registrado en el CRM", () => {
    // El falso positivo más caro posible. Los tres botones de WhatsApp ya están
    // gastados, así que un botón de salida solo puede entrar SUSTITUYENDO a uno
    // que avisaba. Si eso levantara un aviso grave, `guardarSecuencia` bajaría
    // la secuencia de `activa` a `borrador` devolviendo `{ ok: true }`, y todos
    // los leads del anuncio pasarían a caer al respaldo genérico sin que nada
    // lo dijera: campaña viva apagada por editar el copy.
    for (const fase of ["perdido", "no_interesa", "ilocalizable", "fuera_de_perfil"] as const) {
      const s = conHandoff();
      s.pasos.inicio.botones[0].ruta = { fase, terminar: true };
      delete s.pasos.cierre_a;
      expect(sinAviso(validarSecuencia(s))).toEqual([]);
    }
  });

  test("un botón de descarte CON mensaje de despedida tampoco se marca", () => {
    // Ronda D, hallazgo 2: la exención del descarte no se propagaba por el
    // `ir_a`, así que solo valía cuando el botón terminaba en sí mismo. La forma
    // que una persona escribe de verdad —contestarle algo a quien te dice que no
    // le llames— volvía a levantar el aviso grave en el paso de despedida. O
    // sea: educar la despedida apagaba la campaña.
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { fase: "perdido", ir_a: "despedida" };
    delete s.pasos.cierre_a;
    s.pasos.despedida = {
      tipo: "mensaje",
      texto: "Entendido, no te molestamos más. ¡Suerte!",
      botones: [],
      ruta: { terminar: true },
    };
    expect(sinAviso(validarSecuencia(s))).toEqual([]);
  });

  test("un paso de descarte que ofrece volver NO exime lo que cuelga de él", () => {
    // Ronda E, bloqueante 2: heredar el descarte por todo el subárbol devolvía
    // el Critical original de la rama. Un paso de despedida que ofrece una
    // puerta de vuelta es una forma natural de escribir un guion, y con la
    // herencia ciega el lead se iba con «te llamamos hoy mismo» por escrito,
    // marcado como `perdido`, sin que nadie lo supiera — y la red de seguridad
    // del motor NO lo coge, porque por ese camino sí se manda mensaje.
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { fase: "perdido", ir_a: "despedida" };
    delete s.pasos.cierre_a;
    s.pasos.despedida = {
      tipo: "mensaje",
      texto: "Entendido. Si cambias de idea, dímelo.",
      botones: [{ texto: "Bueno, llamadme", ruta: { ir_a: "gracias" } }],
    };
    s.pasos.gracias = {
      tipo: "mensaje",
      texto: "¡Perfecto! Te llamamos hoy mismo.",
      botones: [],
      ruta: { terminar: true },
    };
    const avisos = sinAviso(validarSecuencia(s));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ paso: "gracias", grave: true });
  });

  test("una fase que NO es de descarte no exime: «interesado» quiere una llamada", () => {
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { fase: "interesado", terminar: true };
    delete s.pasos.cierre_a;
    const avisos = sinAviso(validarSecuencia(s));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ paso: "inicio", grave: true });
  });

  test("un botón que termina sin más también cuenta como camino sin avisar", () => {
    const s = conHandoff();
    s.pasos.inicio.botones.push({ texto: "Ahora no", ruta: { terminar: true } });
    const avisos = sinAviso(validarSecuencia(s));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ paso: "inicio", grave: true });
  });

  test("un botón con la ruta vacía deja al lead colgado y también se marca", () => {
    // `aplicarRuta` sin `terminar`, sin espera y sin `ir_a` pone `pasoActual` a
    // null: la conversación se acaba ahí igual, solo que sin decirlo.
    const s = conHandoff();
    s.pasos.inicio.botones[1].ruta = {};
    const avisos = sinAviso(validarSecuencia(s));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ paso: "inicio", grave: true });
  });

  test("un ciclo entre pasos no cuelga la validación", () => {
    const s = conHandoff();
    s.pasos.cierre_a.botones = [{ texto: "Volver", ruta: { ir_a: "inicio" } }];
    delete s.pasos.cierre_a.ruta;
    expect(sinAviso(validarSecuencia(s))).toEqual([]);
  });

  test("un destino que no existe lo dice la regla 2, no esta", () => {
    const s = conHandoff();
    s.pasos.inicio.botones[0].ruta = { ir_a: "no-existe" };
    expect(sinAviso(validarSecuencia(s))).toEqual([]);
  });
});

describe("parsearSecuencia", () => {
  test("una secuencia válida se lee bien", () => {
    const r = parsearSecuencia(base());
    expect(r.ok).toBe(true);
  });

  test("basura devuelve un error legible sin reventar", () => {
    const r = parsearSecuencia("esto no es una secuencia");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(typeof r.error).toBe("string");
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  test("un objeto a medias también devuelve error legible", () => {
    const r = parsearSecuencia({ version: 1 });
    expect(r.ok).toBe(false);
  });
});

describe("variablesEnTexto", () => {
  test("encuentra las variables sin repetir", () => {
    expect(variablesEnTexto("Hola {{negocio}} y {{contacto}}")).toEqual(["negocio", "contacto"]);
    expect(variablesEnTexto("Hola {{negocio}}, {{negocio}}")).toEqual(["negocio"]);
    expect(variablesEnTexto("Sin variables")).toEqual([]);
  });
});

describe("renderizarTexto", () => {
  test("sustituye lo que tiene valor y avisa de lo que falta", () => {
    const r = renderizarTexto("Hola {{negocio}}, en {{ciudad}}.", { negocio: "Hydrup", ciudad: null });
    expect(r.texto).toBe("Hola Hydrup, en {{ciudad}}.");
    expect(r.faltan).toEqual(["ciudad"]);
  });

  test("sin huecos no falta nada", () => {
    const r = renderizarTexto("Hola {{negocio}}.", { negocio: "Hydrup" });
    expect(r).toEqual({ texto: "Hola Hydrup.", faltan: [] });
  });
});

describe("secuenciaVacia", () => {
  test("pasa validarSecuencia sin avisos graves", () => {
    const avisos = validarSecuencia(secuenciaVacia());
    expect(avisos.every((a) => !a.grave)).toBe(true);
  });
});

describe("siguientesPasos", () => {
  test("devuelve los destinos de los botones y de la ruta del paso", () => {
    const s = base();
    expect(siguientesPasos(s, "p1")).toEqual(["p2"]);
    expect(siguientesPasos(s, "p2")).toEqual([]);
  });

  test("junta destinos de botones y de la ruta propia del paso, sin duplicar", () => {
    const s = base();
    s.pasos.p3 = {
      tipo: "mensaje",
      texto: "Paso con botones y ruta propia.",
      botones: [
        { texto: "A", ruta: { ir_a: "p1" } },
        { texto: "B", ruta: { ir_a: "p2" } },
      ],
      ruta: { ir_a: "p1" },
    };
    expect(siguientesPasos(s, "p3")).toEqual(["p1", "p2"]);
  });

  test("un paso que no existe no tiene destinos", () => {
    expect(siguientesPasos(base(), "no-existe")).toEqual([]);
  });
});

describe("lead tras el filtro (crear_lead, guardar_en_lead, campo_lead)", () => {
  /** Filtro de dos preguntas: tipo de negocio por botón, nombre escrito, y el
   *  lead solo se crea en el último paso. «No soy clínica» sale sin lead. */
  function filtro(): Secuencia {
    return {
      version: 1,
      inicio: "tipo",
      pasos: {
        tipo: {
          tipo: "mensaje",
          plantilla: true,
          texto: "¿Qué tipo de negocio tienes?",
          botones: [
            { texto: "Clínica dental", guardar_en_lead: { campo: "tipo_negocio", valor: "clinica_dental" }, ruta: { ir_a: "nombre" } },
            { texto: "Soy el dueño", guardar_en_lead: { campo: "cargo", valor: "Dueño" }, ruta: { ir_a: "nombre" } },
            { texto: "Otra cosa", ruta: { fase: "no_interesa", terminar: true } },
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
        cierre: { tipo: "mensaje", texto: "¡Gracias! Te llamamos.", botones: [], ruta: { terminar: true } },
      },
    };
  }

  test("parsearSecuencia conserva los campos nuevos (el editor no los pierde al guardar)", () => {
    const r = parsearSecuencia(JSON.parse(JSON.stringify(filtro())));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.secuencia.pasos.tipo.botones[0].guardar_en_lead).toEqual({ campo: "tipo_negocio", valor: "clinica_dental" });
    expect(r.secuencia.pasos.nombre.campo_lead).toBe("negocio");
    expect(r.secuencia.pasos.nombre.ruta?.crear_lead).toBe(true);
  });

  test.each(["web", "redes"])("parsearSecuencia acepta campo_lead «%s» (respuesta escrita)", (campo) => {
    const s = filtro() as unknown as { pasos: { nombre: Record<string, unknown> } };
    s.pasos.nombre.campo_lead = campo;
    const r = parsearSecuencia(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.secuencia.pasos.nombre.campo_lead).toBe(campo);
  });

  test("parsearSecuencia rechaza un campo de lead que no existe", () => {
    const s = filtro() as unknown as { pasos: { nombre: Record<string, unknown> } };
    s.pasos.nombre.campo_lead = "email";
    expect(parsearSecuencia(s).ok).toBe(false);
  });

  test("difiereLead: solo las secuencias con alguna ruta crear_lead", () => {
    expect(difiereLead(filtro())).toBe(true);
    expect(difiereLead(base())).toBe(false);
  });

  test("una secuencia de filtro bien hecha no da avisos graves", () => {
    expect(validarSecuencia(filtro()).filter((a) => a.grave)).toEqual([]);
  });

  test("un tipo de negocio que no existe es un aviso grave", () => {
    const s = filtro();
    s.pasos.tipo.botones[0].guardar_en_lead = { campo: "tipo_negocio", valor: "nave_espacial" };
    const avisos = validarSecuencia(s);
    expect(avisos).toContainEqual(expect.objectContaining({ paso: "tipo", grave: true }));
  });

  test("crear_lead en un paso al que no se llega es un aviso grave", () => {
    const s = filtro();
    s.pasos.suelto = { tipo: "mensaje", texto: "Suelto", botones: [], ruta: { crear_lead: true, avisar: true, terminar: true } };
    const avisos = validarSecuencia(s).filter((a) => a.paso === "suelto" && a.grave);
    expect(avisos.length).toBeGreaterThan(0);
  });
});

describe("M1: claves reservadas", () => {
  test("guardar_respuesta_en no puede empezar por «lead.»", () => {
    const s = base();
    s.pasos.p2.guardar_respuesta_en = "lead.negocio";
    expect(parsearSecuencia(s).ok).toBe(false);
  });
});
