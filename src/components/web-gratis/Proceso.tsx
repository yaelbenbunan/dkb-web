"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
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

/** Son ejemplos: sin nombres de negocio, para no parecer clientes reales. */
const NEGOCIOS = [
  {
    id: "restaurante",
    nombre: "Restaurante",
    emoji: "🍽️",
    deseo: "¡Que reserven mesa online!",
    foto: "/img/imagina/restauracion/platos/fusion/47.jpg",
    titular: "Sabores que se recuerdan",
    texto: "Cocina de temporada, hecha con calma.",
    boton: "Reservar mesa",
    menu: ["Carta", "Espacio", "Reservas"],
    tema: { "--papel": "#10211c", "--tinta": "#f6f3ea", "--acento": "#d5e8d8", "--sobre": "#10211c", "--letra": "Georgia, serif", "--peso": 500, "--caja": "none" },
  },
  {
    id: "moda",
    nombre: "Moda",
    emoji: "👗",
    deseo: "¡Quiero vender mi ropa!",
    foto: "/img/imagina/moda/valor-agregado/foto-2.png",
    titular: "Viste a tu manera",
    texto: "Prendas para todos los días.",
    boton: "Ver colección",
    menu: ["Novedades", "Tienda", "Nosotros"],
    tema: { "--papel": "#f4f0eb", "--tinta": "#1c1917", "--acento": "#1c1917", "--sobre": "#ffffff", "--letra": "Didot, 'Bodoni MT', Georgia, serif", "--peso": 400, "--caja": "none" },
  },
  {
    id: "deporte",
    nombre: "Deporte",
    emoji: "🎾",
    deseo: "¡Que reserven pista!",
    foto: "/img/deporte/pista-padel.webp",
    titular: "Hoy juegas tú",
    texto: "Elige pista y hora en un momento.",
    boton: "Reservar pista",
    menu: ["Pistas", "Clases", "Torneos"],
    tema: { "--papel": "#05202f", "--tinta": "#ffffff", "--acento": "#5ee6d0", "--sobre": "#05202f", "--letra": "inherit", "--peso": 900, "--caja": "uppercase" },
  },
  {
    id: "clinica",
    nombre: "Clínica",
    emoji: "🩺",
    deseo: "¡Citas sin llamadas!",
    foto: "/img/imagina/salud/valor-agregado/foto-2.jpg",
    titular: "Cuidarte es lo primero",
    texto: "Un equipo cercano, a tu lado.",
    boton: "Pedir cita",
    menu: ["Servicios", "Equipo", "Contacto"],
    tema: { "--papel": "#eef7f6", "--tinta": "#12363a", "--acento": "#0f6f6a", "--sobre": "#ffffff", "--letra": "inherit", "--peso": 700, "--caja": "none" },
  },
] as const;

const CONFETI = Array.from({ length: 22 }, (_, i) => i);

const menosMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Proceso() {
  const escena = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  const [fase, setFase] = useState<Fase>("espera");
  /** Cambia en cada pasada: reinicia las animaciones de los personajes. */
  const [vuelta, setVuelta] = useState(0);
  const [aLaVista, setALaVista] = useState(false);
  const [pausado, setPausado] = useState(false);
  const negocio = NEGOCIOS[indice];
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
      setIndice((i) => (i + 1) % NEGOCIOS.length);
      setVuelta((v) => v + 1);
      setFase("entra");
    }, DURACION[fase]);
    return () => clearTimeout(reloj);
  }, [fase, vuelta, parado]);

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

      <div ref={escena} className={s.escena} data-fase={fase} data-parado={parado || undefined} style={negocio.tema as CSSProperties}>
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
                <span>tunegocio.es</span>
              </div>
              <div className={s.pantalla}>
                <div className={s.foto}>
                  {NEGOCIOS.map((n) => (
                    // Las cuatro ya cargadas: el cambio es al momento.
                    <Image key={n.id} src={n.foto} alt="" fill sizes="(min-width: 1024px) 220px, 50vw" className={s.imagen} data-activa={n.id === negocio.id || undefined} />
                  ))}
                </div>
                <b className={s.logo}>Tu marca</b>
                <p className={s.menu}>
                  {negocio.menu.map((m) => (
                    <span key={m}>{m}</span>
                  ))}
                </p>
                <p className={s.titular}>{negocio.titular}</p>
                <p className={s.texto}>{negocio.texto}</p>
                <span className={s.boton}>{negocio.boton}</span>
                <div className={s.tarjetas}>
                  {negocio.menu.map((m) => (
                    <b key={m}>{m}</b>
                  ))}
                </div>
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
