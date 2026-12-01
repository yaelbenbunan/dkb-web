"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DISENOS, type IdDiseno } from "./Disenos";
import { Idea, Maquina, GafasDeSol, Patas } from "./Personajes";
import s from "./proceso.module.css";

/**
 * El proceso, en broma: una idea con patas salta a la boca de la máquina de
 * webs, la máquina la mastica y sale una web con gafas de sol. Va solo y cabe
 * más o menos en una pantalla, sin alargar el scroll: es tráfico de pago.
 *
 * React solo lleva la fase y el negocio; el movimiento es CSS. Se para fuera de
 * la pantalla y con el botón de pausa. Con menos movimiento, se ve el final.
 */

type Fase = "espera" | "entra" | "mastica" | "sale";

const DURACION: Record<Exclude<Fase, "espera">, number> = { entra: 2400, mastica: 2700, sale: 4800 };

const PASOS: readonly { fase: Fase; titulo: string; texto?: string }[] = [
  { fase: "entra", titulo: "Nos cuentas tu idea" },
  { fase: "mastica", titulo: "Nuestro equipo la diseña", texto: "Personas de verdad. La máquina es de broma 😉" },
  { fase: "sale", titulo: "Te la enseñamos en 48‑72 h laborables" },
];

const MASTICANDO = ["Ñam, ñam…", "Quitando lo aburrido…", "Añadiendo chispa…"] as const;

/** `webs`: si hay más de una, se van alternando. */
interface Negocio {
  id: string;
  nombre: string;
  emoji: string;
  deseo: string;
  webs: readonly { diseno: IdDiseno; url: string; real?: true }[];
}

const NEGOCIOS: readonly Negocio[] = [
  { id: "restaurante", nombre: "Restaurante", emoji: "🍽️", deseo: "¡Que reserven mesa online!", webs: [{ diseno: "restaurante", url: "tunegocio.es" }] },
  { id: "moda", nombre: "Moda", emoji: "👗", deseo: "¡Quiero vender mi ropa!", webs: [{ diseno: "moda", url: "tunegocio.es" }] },
  {
    id: "deporte",
    nombre: "Deporte",
    emoji: "🎾",
    deseo: "¡Que entrenen conmigo!",
    webs: [
      { diseno: "marina", url: "Marina Pádel", real: true },
      { diseno: "castellano", url: "Castellano Trainer", real: true },
    ],
  },
  { id: "clinica", nombre: "Clínica", emoji: "🩺", deseo: "¡Citas sin llamadas!", webs: [{ diseno: "clinica", url: "tunegocio.es" }] },
];

/** Qué web toca la próxima vez que se pase por ese negocio. */
type Turnos = Readonly<Record<string, number>>;

/** Todas las webs, montadas a la vez para que la siguiente ya esté cargada. */
const TODAS = NEGOCIOS.flatMap((n) => n.webs);

const CONFETI = Array.from({ length: 22 }, (_, i) => i);

const menosMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Proceso() {
  const escena = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  /** Cuántas veces ha salido ya cada negocio. */
  const [turnos, setTurnos] = useState<Turnos>({});
  const [fase, setFase] = useState<Fase>("espera");
  /** Cambia en cada pasada: reinicia las animaciones de los personajes. */
  const [vuelta, setVuelta] = useState(0);
  const [aLaVista, setALaVista] = useState(false);
  const [pausado, setPausado] = useState(false);
  const negocio = NEGOCIOS[indice];
  const web = negocio.webs[(turnos[negocio.id] ?? 0) % negocio.webs.length];
  const parado = pausado || !aLaVista;

  useEffect(() => {
    const el = escena.current;
    if (!el) return;
    const observador = new IntersectionObserver(
      ([e]) => {
        setALaVista(e.isIntersecting);
        if (e.isIntersecting) setFase((f) => (f !== "espera" ? f : menosMovimiento() ? "sale" : "entra"));
      },
      { threshold: 0.3 },
    );
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    if (parado || fase === "espera" || menosMovimiento()) return;
    const reloj = setTimeout(() => {
      if (fase === "entra") return setFase("mastica");
      if (fase === "mastica") return setFase("sale");
      setTurnos((t) => ({ ...t, [NEGOCIOS[indice].id]: (t[NEGOCIOS[indice].id] ?? 0) + 1 }));
      setIndice((indice + 1) % NEGOCIOS.length);
      setVuelta((v) => v + 1);
      setFase("entra");
    }, DURACION[fase]);
    return () => clearTimeout(reloj);
  }, [fase, vuelta, parado, indice]);

  // La máquina mira al ratón.
  useEffect(() => {
    const mirar = (e: PointerEvent) => {
      const el = escena.current;
      if (!el || e.pointerType !== "mouse") return;
      const ojos = el.querySelector("[data-ojos]")?.getBoundingClientRect();
      if (!ojos) return;
      const dx = e.clientX - (ojos.left + ojos.width / 2);
      const dy = e.clientY - (ojos.top + ojos.height / 2);
      const lejos = Math.hypot(dx, dy) || 1;
      const fuerza = Math.min(1, lejos / 160) * 15;
      el.style.setProperty("--ox", `${((dx / lejos) * fuerza).toFixed(1)}px`);
      el.style.setProperty("--oy", `${((dy / lejos) * fuerza).toFixed(1)}px`);
    };
    window.addEventListener("pointermove", mirar, { passive: true });
    return () => window.removeEventListener("pointermove", mirar);
  }, []);

  function echar(i: number) {
    // El que estaba ya ha salido: si se repite, toca su otra web.
    if (fase === "sale") setTurnos((t) => ({ ...t, [negocio.id]: (t[negocio.id] ?? 0) + 1 }));
    setIndice(i);
    setVuelta((v) => v + 1);
    setFase(menosMovimiento() ? "sale" : "entra");
    setPausado(false);
  }

  return (
    <section className={s.proceso} aria-labelledby="titulo-proceso">
      <h2 id="titulo-proceso" className={s.titulo}>
        <span>Tú pones la idea.</span> <span>Nosotros, la magia.</span>
      </h2>

      <div className={s.mandos}>
        <p id="echa-idea">Echa una idea a la máquina:</p>
        <div role="group" aria-labelledby="echa-idea">
          {NEGOCIOS.map((n, i) => (
            <button key={n.id} type="button" aria-pressed={i === indice} onClick={() => echar(i)}>
              <span aria-hidden>{n.emoji}</span> {n.nombre}
            </button>
          ))}
        </div>
      </div>

      <div ref={escena} className={s.escena} data-fase={fase} data-parado={parado || undefined}>
        <div className={s.tablero} aria-hidden>
          <div className={`${s.suelo} ${s.suelo1}`} />
          <div className={`${s.suelo} ${s.suelo2}`} />

          <p key={`deseo-${vuelta}`} className={s.deseo}>
            {negocio.emoji} {negocio.deseo}
          </p>

          <div className={s.maquina}>
            <Maquina />
            <div className={s.visor}>
              {fase === "mastica" ? (
                MASTICANDO.map((m, i) => (
                  <span key={m} className={s.masticando} style={{ "--i": i } as CSSProperties}>
                    {m}
                  </span>
                ))
              ) : (
                <span>{fase === "sale" ? "¡Tachán!" : "¡Tengo hambre!"}</span>
              )}
            </div>
            <i className={s.humo} />
            <i className={s.humo} />
            <i className={s.humo} />
          </div>

          <div key={`idea-${vuelta}`} className={s.idea}>
            <Idea />
            <span>{negocio.emoji}</span>
          </div>

          <p className={s.hueco}>Aquí saldrá tu web 👀</p>

          <div key={`web-${vuelta}`} className={s.web}>
            <Patas className={s.patasWeb} />
            <div className={s.navegador}>
              <div className={s.barra}>
                <i />
                <i />
                <i />
                <span>{web.url}</span>
                <b className={s.sello}>{web.real ? "Web real" : "Ejemplo"}</b>
              </div>
              <div className={s.pantalla}>
                {TODAS.map(({ diseno }) => (
                  <div key={diseno} className={s.diseno} data-activo={diseno === web.diseno || undefined}>
                    {DISENOS[diseno]}
                  </div>
                ))}
              </div>
            </div>
            <GafasDeSol className={s.gafas} />
            <span className={s.pulgar}>👍</span>
          </div>

          <div key={`confeti-${vuelta}`} className={s.confeti}>
            {CONFETI.map((i) => (
              <i key={i} style={{ "--i": i } as CSSProperties} />
            ))}
          </div>
        </div>

        <button type="button" className={s.pausa} onClick={() => setPausado((v) => !v)} aria-label={pausado ? "Reanudar la animación" : "Pausar la animación"}>
          {pausado ? "▶" : "❚❚"}
        </button>
      </div>

      <ol className={s.pasos}>
        {PASOS.map((p, i) => (
          <li key={p.titulo} data-ahora={p.fase === fase || undefined}>
            <b aria-hidden>{i + 1}</b>
            <p>
              {p.titulo}
              {p.texto && <small>{p.texto}</small>}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
