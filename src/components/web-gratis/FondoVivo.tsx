"use client";

import { useEffect, useRef } from "react";
import s from "./landing.module.css";

/**
 * Fondo en movimiento de /web-gratis: luz azul que fluye, con curvas de neón,
 * en un shader WebGL2 propio (sin librerías ni vídeo). Debajo hay un degradado
 * fijo en CSS, que es lo que se ve sin WebGL2 o mientras carga.
 *
 * Para no gastar batería: como mucho 30 fotogramas por segundo y unos 450.000
 * píxeles, en pausa con la pestaña oculta y un solo fotograma si la persona
 * prefiere menos movimiento. El brillo está limitado para que el titular
 * blanco se lea siempre.
 */

const VERTICES = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENTO = `#version 300 es
precision highp float;
uniform vec2 uTam;
uniform float uT;
uniform vec2 uRaton;
out vec4 color;

float azar(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y);
}
float capas(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * ruido(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uTam) / min(uTam.x, uTam.y);
  float t = uT * 0.09;
  vec2 p = uv * 1.15;
  float cerca = exp(-5.0 * dot(uv - uRaton, uv - uRaton));
  vec2 q = vec2(capas(p + t), capas(p + vec2(5.2, 1.3) - t));
  float f = capas(p + 2.6 * q + vec2(-t, t * 0.6) + 0.25 * cerca);

  vec3 noche = vec3(0.008, 0.035, 0.110);
  vec3 medio = vec3(0.012, 0.235, 0.560);
  vec3 azul = vec3(0.020, 0.486, 0.965);
  vec3 c = mix(noche, medio, smoothstep(0.28, 0.56, f));
  c = mix(c, azul, smoothstep(0.48, 0.74, f + 0.10 * cerca));

  // Curvas de nivel finas, como un mapa de luz.
  float n = f * 13.0;
  float linea = 1.0 - smoothstep(0.0, 1.6, abs(fract(n - 0.5) - 0.5) / max(fwidth(n), 1e-4));
  c += linea * vec3(0.05, 0.34, 0.62) * (0.45 + 0.8 * cerca) * smoothstep(0.75, 0.35, f);

  c += (azar(gl_FragCoord.xy) - 0.5) * 0.035;
  // Tope: nunca más claro que el azul del logo.
  color = vec4(clamp(c, vec3(0.0), azul), 1.0);
}`;

const MAX_PIXELES = 450_000;
const MS_POR_FOTOGRAMA = 1000 / 30;

function crearPrograma(gl: WebGL2RenderingContext): WebGLProgram | null {
  const programa = gl.createProgram();
  if (!programa) return null;
  for (const [tipo, codigo] of [
    [gl.VERTEX_SHADER, VERTICES],
    [gl.FRAGMENT_SHADER, FRAGMENTO],
  ] as const) {
    const shader = gl.createShader(tipo);
    if (!shader) return null;
    gl.shaderSource(shader, codigo);
    gl.compileShader(shader);
    gl.attachShader(programa, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(programa);
  if (gl.getProgramParameter(programa, gl.LINK_STATUS)) return programa;
  gl.deleteProgram(programa);
  return null;
}

export function FondoVivo() {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    const gl = canvas?.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;
    const programa = crearPrograma(gl);
    if (!programa) return;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const posicion = gl.getAttribLocation(programa, "p");
    gl.enableVertexAttribArray(posicion);
    gl.vertexAttribPointer(posicion, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(programa);
    const uTam = gl.getUniformLocation(programa, "uTam");
    const uT = gl.getUniformLocation(programa, "uT");
    const uRaton = gl.getUniformLocation(programa, "uRaton");

    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Fuera de la pantalla hasta que se mueva el ratón.
    const raton = { x: 3, y: 3, destinoX: 3, destinoY: 3 };
    let peticion = 0;
    let ultimo = 0;
    let tiempo = 20;

    const pintar = () => {
      gl.uniform2f(uTam, canvas.width, canvas.height);
      gl.uniform1f(uT, tiempo);
      gl.uniform2f(uRaton, raton.x, raton.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const bucle = (ahora: number) => {
      peticion = requestAnimationFrame(bucle);
      const pasado = ahora - ultimo;
      if (pasado < MS_POR_FOTOGRAMA - 2) return;
      ultimo = ahora;
      tiempo += Math.min(pasado, 100) / 1000;
      raton.x += (raton.destinoX - raton.x) * 0.12;
      raton.y += (raton.destinoY - raton.y) * 0.12;
      pintar();
    };
    const arrancar = () => {
      cancelAnimationFrame(peticion);
      if (gl.isContextLost()) return;
      if (quieto.matches) pintar();
      else if (!document.hidden) peticion = requestAnimationFrame(bucle);
    };
    const medir = () => {
      const { clientWidth: ancho, clientHeight: alto } = canvas;
      if (!ancho || !alto) return;
      const escala = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELES / (ancho * alto)));
      canvas.width = Math.round(ancho * escala);
      canvas.height = Math.round(alto * escala);
      gl.viewport(0, 0, canvas.width, canvas.height);
      pintar();
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const menor = Math.min(window.innerWidth, window.innerHeight);
      raton.destinoX = (e.clientX - window.innerWidth / 2) / menor;
      raton.destinoY = (window.innerHeight / 2 - e.clientY) / menor;
    };
    // Si el navegador suelta el WebGL, queda el degradado de debajo.
    const perdido = () => {
      cancelAnimationFrame(peticion);
      canvas.style.display = "none";
    };

    const observador = new ResizeObserver(medir);
    observador.observe(canvas);
    window.addEventListener("pointermove", mover, { passive: true });
    document.addEventListener("visibilitychange", arrancar);
    quieto.addEventListener("change", arrancar);
    canvas.addEventListener("webglcontextlost", perdido);
    medir();
    arrancar();

    return () => {
      cancelAnimationFrame(peticion);
      observador.disconnect();
      window.removeEventListener("pointermove", mover);
      document.removeEventListener("visibilitychange", arrancar);
      quieto.removeEventListener("change", arrancar);
      canvas.removeEventListener("webglcontextlost", perdido);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(programa);
    };
  }, []);

  return (
    <div className={s.fondo} aria-hidden>
      <canvas ref={lienzo} />
    </div>
  );
}
