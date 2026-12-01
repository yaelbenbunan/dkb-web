"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import s from "./dudas.module.css";

/**
 * Las preguntas frecuentes de /web-gratis, como una conversación: se toca una
 * duda y llega la respuesta. No es un chat en directo (lo dice la cabecera):
 * las respuestas son fijas y no se envía nada a ningún sitio.
 */
const DUDAS = [
  {
    pregunta: "¿Qué es gratis exactamente?",
    respuesta: "La propuesta de diseño de tu página principal. La preparamos con lo que nos cuentas y te la enseñamos. Hacer y publicar la web completa tiene coste.",
  },
  {
    pregunta: "¿Cuánto cuesta la web completa?",
    respuesta: "Depende de las secciones y de lo que necesites: formularios, reservas, tienda online… Te pasamos un presupuesto cerrado antes de empezar.",
  },
  {
    pregunta: "¿Me comprometo a algo?",
    respuesta: "No. Si la propuesta no te convence o no aceptas el presupuesto, no pagas nada.",
  },
  {
    pregunta: "¿Cuándo veré mi propuesta?",
    respuesta: "En 48‑72 h laborables desde que tenemos la información necesaria. Te escribimos por WhatsApp.",
  },
  {
    pregunta: "¿Puedo pedirla si ya tengo web?",
    respuesta: "Sí. Pásanos el enlace y cuéntanos qué te gustaría mejorar.",
  },
  {
    pregunta: "¿Y si no tengo logo ni fotos?",
    respuesta: "No pasa nada, son opcionales para preparar la propuesta.",
  },
] as const;

const ESPERA_MS = 750;
/** «¿Cuándo veré mi propuesta?» */
const DUDA_INICIAL = 3;

export function Dudas() {
  /** Índices de las dudas preguntadas, en orden. Empieza con una, para que no se vea vacía. */
  const [hechas, setHechas] = useState<number[]>([DUDA_INICIAL]);
  const [escribiendo, setEscribiendo] = useState(false);
  const mensajes = useRef<HTMLDivElement>(null);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(reloj.current), []);

  // Baja solo la conversación, nunca la página.
  useEffect(() => {
    const el = mensajes.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [hechas, escribiendo]);

  function preguntar(i: number) {
    clearTimeout(reloj.current);
    // Si se repite, pasa al final en vez de salir dos veces.
    setHechas((v) => [...v.filter((x) => x !== i), i]);
    setEscribiendo(true);
    reloj.current = setTimeout(() => setEscribiendo(false), ESPERA_MS);
  }

  return (
    <section className={s.dudas} aria-labelledby="titulo-dudas">
      <div className={s.dentro}>
        <h2 id="titulo-dudas" className={s.titulo}>
          ¿Dudas? <span>Pregunta.</span>
        </h2>

        <div className={s.chat}>
          <div className={s.cabecera}>
            <span className={s.avatar}>
              <Image src="/img/logo/favicon/2.png" alt="" width={44} height={44} />
            </span>
            <p>
              <b>dinkbit</b>
              <span>Respuestas rápidas</span>
            </p>
          </div>

          {/* Con tabIndex para poder moverse por la conversación con el teclado. */}
          <div ref={mensajes} className={s.mensajes} role="log" aria-label="Conversación" tabIndex={0}>
            <p className={s.nuestra}>¡Hola! 👋 ¿Qué te gustaría saber?</p>
            {hechas.map((i, n) => {
              const esperando = escribiendo && n === hechas.length - 1;
              return (
                <div key={i} className={s.turno}>
                  <p className={s.tuya}>{DUDAS[i].pregunta}</p>
                  {esperando ? (
                    <p className={`${s.nuestra} ${s.puntos}`} aria-label="Escribiendo">
                      <i />
                      <i />
                      <i />
                    </p>
                  ) : (
                    <p className={s.nuestra}>{DUDAS[i].respuesta}</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className={s.opciones} role="group" aria-label="Elige tu duda">
            {DUDAS.map((d, i) => (
              <button key={d.pregunta} type="button" onClick={() => preguntar(i)} data-hecha={hechas.includes(i) || undefined}>
                {d.pregunta}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
