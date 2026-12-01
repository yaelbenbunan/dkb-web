"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import s from "./landing.module.css";

/**
 * Las webs reales: pasan solas y también a mano, con el dedo (scroll normal) o
 * arrastrando con el ratón. Al tocarlas se paran, y siguen un poco después. Hay
 * tres copias y se salta de una a otra, que es igual, para que no se acabe.
 * Con menos movimiento no pasan solas, pero se pueden pasar.
 */

const WEBS = [
  { nombre: "Conpakser", src: "/img/casos/conpakser/desarrollo-web/01-desktop.webp" },
  { nombre: "Suites Alicante Plaza", src: "/img/casos/suites-alicante-plaza/desarrollo-web/01-desktop.webp" },
  { nombre: "Glantech", src: "/img/casos/glantech/desarrollo-web/01-desktop.webp" },
  { nombre: "Tectónica Design", src: "/img/casos/tectonica-design/desarrollo-web/01-desktop.webp" },
  { nombre: "Phoenix Dental", src: "/img/casos/phoenix-dental/desarrollo-web/01-desktop.webp" },
] as const;

const COPIAS = [0, 1, 2];
const PIXELES_POR_SEGUNDO = 120;
const ESPERA_MS = 1800;

export function Carrusel() {
  const carril = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = carril.current;
    if (!el) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    let peticion = 0;
    let antes = 0;
    /** Con decimales: algunos navegadores redondean scrollLeft y no avanzaría. */
    let posicion = 0;
    let hasta = 0;
    let tocando = false;
    let arrastre: { x: number; inicio: number } | null = null;

    const copia = () => el.scrollWidth / COPIAS.length;
    const esperar = () => {
      hasta = performance.now() + ESPERA_MS;
    };
    const bucle = (ahora: number) => {
      peticion = requestAnimationFrame(bucle);
      const pasado = Math.min(ahora - antes, 60);
      antes = ahora;
      if (tocando || arrastre || ahora < hasta) return;
      // Si alguien lo ha movido, se sigue desde ahí.
      if (Math.abs(el.scrollLeft - posicion) > 2) posicion = el.scrollLeft;
      // Siempre en la copia del medio: hay sitio para pasarlas a los dos lados.
      const ancho = copia();
      if (posicion >= ancho * 2) posicion -= ancho;
      else if (posicion < ancho) posicion += ancho;
      if (!quieto.matches) posicion += (PIXELES_POR_SEGUNDO * pasado) / 1000;
      if (Math.abs(el.scrollLeft - posicion) >= 0.5) el.scrollLeft = posicion;
    };

    const tocar = () => {
      tocando = true;
    };
    const soltarDedo = () => {
      tocando = false;
      esperar();
    };
    // Mientras dure el impulso del dedo, se sigue esperando.
    const alMover = () => {
      if (performance.now() < hasta) esperar();
    };
    const pulsar = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      arrastre = { x: e.clientX, inicio: el.scrollLeft };
      el.setPointerCapture(e.pointerId);
    };
    const arrastrar = (e: PointerEvent) => {
      if (arrastre) el.scrollLeft = arrastre.inicio - (e.clientX - arrastre.x);
    };
    const soltar = () => {
      if (!arrastre) return;
      arrastre = null;
      esperar();
    };

    // Fuera de la pantalla no hace falta moverlas.
    const observador = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(peticion);
      if (!e.isIntersecting) return;
      antes = performance.now();
      peticion = requestAnimationFrame(bucle);
    });
    observador.observe(el);

    const pasivo = { passive: true } as const;
    el.addEventListener("touchstart", tocar, pasivo);
    el.addEventListener("touchend", soltarDedo, pasivo);
    el.addEventListener("touchcancel", soltarDedo, pasivo);
    el.addEventListener("wheel", esperar, pasivo);
    el.addEventListener("keydown", esperar);
    el.addEventListener("scroll", alMover, pasivo);
    el.addEventListener("pointerdown", pulsar);
    el.addEventListener("pointermove", arrastrar);
    el.addEventListener("pointerup", soltar);
    el.addEventListener("pointercancel", soltar);

    return () => {
      cancelAnimationFrame(peticion);
      observador.disconnect();
      el.removeEventListener("touchstart", tocar);
      el.removeEventListener("touchend", soltarDedo);
      el.removeEventListener("touchcancel", soltarDedo);
      el.removeEventListener("wheel", esperar);
      el.removeEventListener("keydown", esperar);
      el.removeEventListener("scroll", alMover);
      el.removeEventListener("pointerdown", pulsar);
      el.removeEventListener("pointermove", arrastrar);
      el.removeEventListener("pointerup", soltar);
      el.removeEventListener("pointercancel", soltar);
    };
  }, []);

  return (
    <div ref={carril} className={s.carril} role="region" aria-label="Webs que hemos hecho" tabIndex={0}>
      {COPIAS.map((n) => (
        <ul key={n} className={s.webs} aria-hidden={n > 0 || undefined}>
          {WEBS.map((w, i) => (
            <li key={w.nombre} className={s.navegador}>
              <div className={s.barra} aria-hidden>
                <i />
                <i />
                <i />
              </div>
              <div className={s.pantalla}>
                <Image
                  src={w.src}
                  alt={n === 0 ? `Web de ${w.nombre}` : ""}
                  fill
                  sizes="(min-width: 1024px) 520px, 80vw"
                  className="object-cover object-top"
                  draggable={false}
                  priority={n === 0 && i === 0}
                />
              </div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
