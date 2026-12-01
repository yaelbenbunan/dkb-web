"use client";

import Image from "next/image";
import { useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useRef, useState, type CSSProperties } from "react";
import s from "./proceso.module.css";

/**
 * El proceso, contado con el scroll: la escena se queda fija y, al bajar, las
 * ideas sueltas se juntan en un plano de neón y un láser lo convierte en la web
 * terminada. Se puede cambiar de negocio en cualquier momento.
 *
 * El scroll solo escribe `--p` (de 0 a 1) en la escena y el CSS calcula el
 * resto: React solo vuelve a pintar al cambiar de etapa o de negocio. Con menos
 * movimiento, se ve la web terminada y los tres pasos en una lista.
 */

const ETAPAS = [
  { palabra: "nos inspira", texto: "Nos cuentas cómo es tu negocio y qué necesitas." },
  { palabra: "toma forma", texto: "Nuestro equipo diseña tu página principal." },
  { palabra: "cobra vida", texto: "Te la enseñamos en 48‑72 h laborables." },
] as const;

/** Son ejemplos: sin nombres de negocio, para no parecer clientes reales. */
const NEGOCIOS = [
  {
    id: "restaurante",
    nombre: "Restaurante",
    foto: "/img/imagina/restauracion/platos/fusion/47.jpg",
    titular: "Sabores que se recuerdan",
    texto: "Cocina de temporada, hecha con calma.",
    boton: "Reservar mesa",
    menu: ["Carta", "Espacio", "Reservas"],
    ideas: ["Cocina de temporada", "Estilo elegante", "Reservas online", "Fotos de mis platos", "Verde oscuro"],
    tema: { "--papel": "#10211c", "--tinta": "#f6f3ea", "--acento": "#d5e8d8", "--sobre": "#10211c", "--letra": "Georgia, serif", "--peso": 500, "--caja": "none" },
  },
  {
    id: "moda",
    nombre: "Moda",
    foto: "/img/imagina/moda/valor-agregado/foto-2.png",
    titular: "Viste a tu manera",
    texto: "Prendas para todos los días.",
    boton: "Ver colección",
    menu: ["Novedades", "Tienda", "Nosotros"],
    ideas: ["Tienda online", "Minimalista", "Nueva colección", "Mucha foto", "Tonos neutros"],
    tema: { "--papel": "#f4f0eb", "--tinta": "#1c1917", "--acento": "#1c1917", "--sobre": "#ffffff", "--letra": "Didot, 'Bodoni MT', Georgia, serif", "--peso": 400, "--caja": "none" },
  },
  {
    id: "deporte",
    nombre: "Deporte",
    foto: "/img/deporte/pista-padel.webp",
    titular: "Hoy juegas tú",
    texto: "Elige pista y hora en un momento.",
    boton: "Reservar pista",
    menu: ["Pistas", "Clases", "Torneos"],
    ideas: ["Club de pádel", "Con mucha energía", "Reservar pista", "Clases y torneos", "Azul y turquesa"],
    tema: { "--papel": "#05202f", "--tinta": "#ffffff", "--acento": "#5ee6d0", "--sobre": "#05202f", "--letra": "inherit", "--peso": 900, "--caja": "uppercase" },
  },
  {
    id: "clinica",
    nombre: "Clínica",
    foto: "/img/imagina/salud/valor-agregado/foto-2.jpg",
    titular: "Cuidarte es lo primero",
    texto: "Un equipo cercano, a tu lado.",
    boton: "Pedir cita",
    menu: ["Servicios", "Equipo", "Contacto"],
    ideas: ["Cita online", "Cercana y limpia", "Nuestro equipo", "Tratamientos", "Tonos suaves"],
    tema: { "--papel": "#eef7f6", "--tinta": "#12363a", "--acento": "#0f6f6a", "--sobre": "#ffffff", "--letra": "inherit", "--peso": 700, "--caja": "none" },
  },
] as const;

type Negocio = (typeof NEGOCIOS)[number];

const etapaDe = (p: number) => (p < 0.3 ? 0 : p < 0.74 ? 1 : 2);

export function Proceso() {
  const seccion = useRef<HTMLElement>(null);
  const escena = useRef<HTMLDivElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [negocio, setNegocio] = useState<Negocio>(NEGOCIOS[0]);

  const { scrollYProgress } = useScroll({ target: seccion, offset: ["start start", "end end"] });
  const suave = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.35 });
  useMotionValueEvent(suave, "change", (v) => {
    const p = Math.min(1, Math.max(0, v));
    escena.current?.style.setProperty("--p", p.toFixed(4));
    setEtapa(etapaDe(p));
  });

  return (
    <section ref={seccion} className={s.proceso} aria-labelledby="titulo-proceso">
      <div ref={escena} className={s.escena} style={negocio.tema as CSSProperties}>
        <h2 id="titulo-proceso" className="sr-only">
          Así convertimos tu idea en diseño
        </h2>
        <ol className={s.lista}>
          {ETAPAS.map((e) => (
            <li key={e.palabra}>{e.texto}</li>
          ))}
        </ol>

        <div className={s.cabecera} aria-hidden>
          <p className={s.titular}>
            <span>Tu idea</span>{" "}
            <span className={s.ranura}>
              {ETAPAS.map((e, i) => (
                <span key={e.palabra} data-estado={i === etapa ? "ahora" : i < etapa ? "antes" : "luego"}>
                  {e.palabra}
                </span>
              ))}
            </span>
          </p>
          <p className={s.explica}>
            <b>{etapa + 1}</b>
            <span key={etapa}>{ETAPAS[etapa].texto}</span>
          </p>
        </div>

        <div className={s.taller} aria-hidden>
          <div className={s.resplandor} />
          <div className={s.navegador}>
            <div className={s.barra}>
              <i />
              <i />
              <i />
              <span>tunegocio.es</span>
            </div>
            <div className={s.pantalla}>
              {/* El plano */}
              <div className={s.plano}>
                {[s.logo, s.menu, s.foto, s.grande, s.texto, s.boton, s.t1, s.t2, s.t3].map((sitio, i) => (
                  <i key={sitio} className={`${s.trazo} ${sitio}`} style={{ "--i": i } as CSSProperties} />
                ))}
              </div>
              {/* La web terminada, que descubre el láser */}
              <div className={s.web}>
                <div className={s.foto}>
                  <Fotos activo={negocio.id} />
                </div>
                <b className={s.logo}>Tu marca</b>
                <div className={s.menu}>
                  {negocio.menu.map((m) => (
                    <span key={m}>{m}</span>
                  ))}
                </div>
                <p key={negocio.titular} className={`${s.grande} ${s.letrero}`}>
                  {negocio.titular}
                </p>
                <p className={s.texto}>{negocio.texto}</p>
                <span className={s.boton}>{negocio.boton}</span>
                {[s.t1, s.t2, s.t3].map((sitio, i) => (
                  <div key={sitio} className={`${sitio} ${s.tarjeta}`}>
                    <b>{negocio.menu[i]}</b>
                    <i />
                    <i />
                  </div>
                ))}
              </div>
              <div className={s.laser} />
            </div>
          </div>

          <div className={s.movil}>
            <div className={s.movilPantalla}>
              <div className={s.movilFoto}>
                <Fotos activo={negocio.id} />
              </div>
              <b>Tu marca</b>
              <p className={s.letrero}>{negocio.titular}</p>
              <span>{negocio.boton}</span>
            </div>
          </div>

          {negocio.ideas.map((idea, i) => (
            <span key={`${negocio.id}-${i}`} className={s.idea} data-sitio={i}>
              <span>{idea}</span>
            </span>
          ))}

          <div className={s.aviso}>
            <span>✓</span> ¡Tu propuesta está lista!
          </div>
        </div>

        <div className={s.mandos} role="group" aria-label="Ver el ejemplo con otro tipo de negocio">
          {NEGOCIOS.map((n) => (
            <button key={n.id} type="button" aria-pressed={n.id === negocio.id} onClick={() => setNegocio(n)}>
              {n.nombre}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Las cuatro fotos, una encima de otra: así el cambio es al momento. */
function Fotos({ activo }: { activo: Negocio["id"] }) {
  return NEGOCIOS.map((n) => (
    <Image key={n.id} src={n.foto} alt="" fill sizes="(min-width: 1024px) 480px, 90vw" className={s.imagen} data-activa={n.id === activo || undefined} />
  ));
}
