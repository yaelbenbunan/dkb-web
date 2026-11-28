import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { difiereLead, parsearSecuencia, validarSecuencia, type Secuencia } from "../ventas/secuencias";
import { NOMBRE_SECUENCIA_WEB_GRATIS, SECUENCIA_WEB_GRATIS } from "../ventas/secuencia-web-gratis";
import { iniciarSimulacion, responderBoton, responderTexto, type ContextoSimulacion, type EstadoSimulacion } from "../ventas/simulador";

const CTX: ContextoSimulacion = { valores: { marca: "Dinkbit", remitente: "Paula" }, faseInicial: "nuevo" };

/** Recorre la secuencia pulsando botones (por su texto) o escribiendo, y
 *  devuelve cada estado intermedio para poder ver en qué transición se pidió
 *  crear el lead (`crearLead` solo es verdad en la transición que lo pide). */
function recorrer(s: Secuencia, respuestas: Array<{ boton: string } | { texto: string }>): EstadoSimulacion[] {
  const estados = [iniciarSimulacion(s, CTX)];
  for (const r of respuestas) {
    // Como el webhook: cada transición parte de un estado sin `crearLead`.
    const base = { ...(estados.at(-1) as EstadoSimulacion), crearLead: false };
    if ("boton" in r) {
      const paso = base.pasoActual ? s.pasos[base.pasoActual] : undefined;
      const indice = paso?.botones.findIndex((b) => b.texto === r.boton) ?? -1;
      if (indice < 0) throw new Error(`No hay botón «${r.boton}» en el paso ${base.pasoActual}`);
      estados.push(responderBoton(s, base, indice, CTX));
    } else {
      estados.push(responderTexto(s, base, r.texto, CTX));
    }
  }
  return estados;
}

const hastaCoste = [{ boton: "¡Empezamos!" }, { boton: "Mi negocio" }] as const;

describe("secuencia «Tu web gratis»", () => {
  test("tiene el nombre acordado y parsea", () => {
    expect(NOMBRE_SECUENCIA_WEB_GRATIS).toBe("Tu web gratis · Black Friday");
    const r = parsearSecuencia(SECUENCIA_WEB_GRATIS);
    expect(r.ok).toBe(true);
  });

  test("no tiene avisos graves (se podría activar) y difiere el lead", () => {
    const graves = validarSecuencia(SECUENCIA_WEB_GRATIS).filter((a) => a.grave);
    expect(graves).toEqual([]);
    expect(difiereLead(SECUENCIA_WEB_GRATIS)).toBe(true);
  });

  test("ningún paso es plantilla ni usa variables (el lead se crea a mitad)", () => {
    for (const paso of Object.values(SECUENCIA_WEB_GRATIS.pasos)) {
      expect(paso.plantilla).toBeFalsy();
      expect(paso.texto).not.toMatch(/\{\{/);
      for (const b of paso.botones) expect(b.texto.length).toBeLessThanOrEqual(20);
    }
  });

  test("el script lee el mismo JSON que el módulo", () => {
    const json = JSON.parse(readFileSync(join(__dirname, "../ventas/secuencia-web-gratis.json"), "utf8"));
    expect(json.nombre).toBe(NOMBRE_SECUENCIA_WEB_GRATIS);
    expect(json.secuencia).toEqual(SECUENCIA_WEB_GRATIS);
  });

  test("«¿Cuál es el truco?» explica y vuelve a empezar", () => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [{ boton: "¿Cuál es el truco?" }, { boton: "¡Empezamos!" }]);
    expect(estados.at(-1)?.pasoActual).toBe("tipo");
  });

  test.each(["Lo dejo aquí"])("«%s» en el coste termina sin crear lead", (boton) => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [...hastaCoste, { boton }, { texto: "vale, gracias" }]);
    expect(estados.some((e) => e.crearLead)).toBe(false);
    const final = estados.at(-1);
    expect(final?.terminada).toBe(true);
    expect(final?.avisos).toEqual([]);
    expect(estados.at(-2)?.conversacion.at(-1)?.texto).toContain("Esta promo es para quien quiere su web ya");
  });

  test("«Solo estoy mirando» termina sin crear lead", () => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [
      ...hastaCoste,
      { boton: "Sí, adelante" },
      { boton: "Solo estoy mirando" },
      { texto: "ok" },
    ]);
    expect(estados.some((e) => e.crearLead)).toBe(false);
    expect(estados.at(-1)?.terminada).toBe(true);
    expect(estados.at(-1)?.avisos).toEqual([]);
  });

  test.each(["Cuanto antes", "En 1-3 meses"])("«%s» crea el lead y pregunta el nombre", (boton) => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [...hastaCoste, { boton: "Sí, adelante" }, { boton }]);
    const ultimo = estados.at(-1);
    expect(ultimo?.crearLead).toBe(true);
    expect(ultimo?.pasoActual).toBe("nombre");
    // Lo que contestó en «tipo» y «cuando» viaja en `datos` hasta la nota del lead.
    expect(ultimo?.datos).toMatchObject({ para_que: "Mi negocio", cuando: boton });
  });

  test("con web: el nombre va a negocio, el enlace a web y el cierre avisa a Paula", () => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [
      ...hastaCoste,
      { boton: "Sí, adelante" },
      { boton: "Cuanto antes" },
      { texto: "Peluquería Lola, en Getafe" },
      { boton: "Sí" },
      { texto: "https://peluquerialola.es" },
    ]);
    const final = estados.at(-1);
    expect(final?.datos["lead.negocio"]).toBe("Peluquería Lola, en Getafe");
    expect(final?.datos["lead.web"]).toBe("https://peluquerialola.es");
    expect(final?.avisos).toEqual(["Avisar a la comercial"]);
    expect(final?.conversacion.at(-1)?.texto).toContain("48-72 h laborables");
  });

  test("sin web y con redes: el usuario va a redes", () => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [
      ...hastaCoste,
      { boton: "Sí, adelante" },
      { boton: "En 1-3 meses" },
      { texto: "Lola" },
      { boton: "No" },
      { boton: "Sí" },
      { texto: "@peluquerialola" },
    ]);
    const final = estados.at(-1);
    expect(final?.datos["lead.redes"]).toBe("@peluquerialola");
    expect(final?.avisos).toEqual(["Avisar a la comercial"]);
    expect(final?.pasoActual).toBe("cierre");
  });

  test("sin web ni redes: se le manda el formulario y lo siguiente que escriba lleva al cierre", () => {
    const estados = recorrer(SECUENCIA_WEB_GRATIS, [
      ...hastaCoste,
      { boton: "Sí, adelante" },
      { boton: "Cuanto antes" },
      { texto: "Lola" },
      { boton: "No" },
      { boton: "No" },
    ]);
    expect(estados.at(-1)?.conversacion.at(-1)?.texto).toContain("https://www.dinkbit.es/tu-web-gratis");
    const tras = recorrer(SECUENCIA_WEB_GRATIS, [
      ...hastaCoste,
      { boton: "Sí, adelante" },
      { boton: "Cuanto antes" },
      { texto: "Lola" },
      { boton: "No" },
      { boton: "No" },
      { texto: "Ya lo he rellenado" },
    ]).at(-1);
    expect(tras?.pasoActual).toBe("cierre");
    expect(tras?.avisos).toEqual(["Avisar a la comercial"]);
  });
});
