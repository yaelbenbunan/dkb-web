/**
 * Revisa una propuesta de landing en cinco tamaños de pantalla y saca las
 * capturas para el email.
 *
 * Uso: node scripts/propuestas/revisar.mjs <propuesta.html> <selector del formulario> <carpeta de capturas>
 *
 * Necesita Playwright con Chromium en la carpeta desde la que se ejecuta:
 *   npm i --no-save playwright && npx playwright install chromium
 *
 * Fallos graves (código 1): desbordamiento horizontal, errores de JavaScript,
 * peticiones fuera del propio archivo, o el formulario sin verse entero al
 * abrir en 1440×900 o 390×844. Las palabras sueltas al final de un título o
 * párrafo y lo demás se avisan sin fallar.
 */

import { mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [archivo, selector, carpeta] = process.argv.slice(2);
if (!archivo || !selector || !carpeta) {
  console.error("Uso: node revisar.mjs <propuesta.html> <selector del formulario> <carpeta de capturas>");
  process.exit(2);
}
const { chromium } = createRequire(resolve(process.cwd(), "x.js"))("playwright");
const url = pathToFileURL(resolve(archivo)).href;
mkdirSync(carpeta, { recursive: true });

const TAMANOS = [
  ["escritorio", 1440, 900, true],
  ["movil", 390, 844, true],
  ["tablet", 1024, 768, false],
  ["grande", 1920, 1080, false],
  ["mini", 360, 640, false],
];

const navegador = await chromium.launch();
const graves = [];
const avisos = [];
const esLocal = (u) => u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:");

/**
 * La propuesta se abre sin red: cualquier petición externa se bloquea (y se
 * apunta como fallo grave), así que una página con contenido malicioso no
 * puede sacar nada del ordenador donde se revisa.
 */
async function abrir(opciones, nombre) {
  const contexto = await navegador.newContext({ ...opciones, offline: true });
  await contexto.route("**/*", (ruta) => {
    const u = ruta.request().url();
    if (esLocal(u)) return ruta.continue();
    graves.push(`${nombre}: petición externa bloqueada a ${u}`);
    return ruta.abort();
  });
  const pagina = await contexto.newPage();
  await pagina.goto(url);
  return { contexto, pagina };
}

for (const [nombre, ancho, alto, clave] of TAMANOS) {
  const { contexto, pagina } = await abrir({ viewport: { width: ancho, height: alto } }, nombre);
  pagina.on("pageerror", (e) => graves.push(`${nombre}: error de JavaScript: ${e.message}`));
  await pagina.reload();
  await pagina.waitForTimeout(1500);
  const r = await pagina.evaluate((sel) => {
    const sueltas = [];
    for (const el of document.querySelectorAll("h1,h2,h3,p")) {
      const rango = document.createRange();
      const lineas = [];
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = tw.nextNode())) {
        for (const m of t.data.matchAll(/\S+/g)) {
          rango.setStart(t, m.index);
          rango.setEnd(t, m.index + m[0].length);
          const y = Math.round(rango.getBoundingClientRect().top / 8);
          const l = lineas[lineas.length - 1];
          if (l && Math.abs(l.y - y) < 2) l.p.push(m[0]);
          else lineas.push({ y, p: [m[0]] });
        }
      }
      if (lineas.length > 1 && lineas[lineas.length - 1].p.length === 1) sueltas.push(lineas.map((l) => l.p.join(" ")).join(" / "));
    }
    const form = document.querySelector(sel)?.getBoundingClientRect();
    return {
      desborda: document.documentElement.scrollWidth > innerWidth,
      sueltas,
      formulario: form ? form.top >= 0 && form.bottom <= innerHeight : null,
    };
  }, selector);
  if (r.desborda) graves.push(`${nombre}: la página se sale de lado`);
  if (r.formulario === null) graves.push(`${nombre}: no existe el formulario ${selector}`);
  else if (!r.formulario) (clave ? graves : avisos).push(`${nombre}: el formulario no se ve entero al abrir`);
  for (const s of r.sueltas) avisos.push(`${nombre}: palabra suelta en «${s}»`);
  if (clave) {
    for (let calidad = 70; calidad >= 40; calidad -= 10) {
      const ruta = `${carpeta}/${nombre}.jpg`;
      await pagina.screenshot({ path: ruta, fullPage: true, type: "jpeg", quality: calidad });
      if (statSync(ruta).size <= 440_000) break;
      if (calidad === 40) graves.push(`${nombre}: la captura pasa de 440 kB y el servidor la rechazaría`);
    }
  }
  await contexto.close();
}
const { pagina: quieta } = await abrir({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, "movimiento reducido");
await quieta.waitForTimeout(800);
const animaciones = await quieta.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
if (animaciones) avisos.push(`con movimiento reducido siguen ${animaciones} animaciones en marcha`);
await navegador.close();

console.log(JSON.stringify({ graves, avisos }, null, 2));
process.exit(graves.length ? 1 : 0);
