/**
 * Capa de pines que se mete en la propuesta cuando la abre el cliente (o el
 * equipo, para verlos). La propuesta se sirve en un iframe aislado (sandbox sin
 * `allow-same-origin`): su JavaScript no ve dinkbit.es. Esta capa solo habla
 * con la página de fuera por `postMessage`:
 *
 * - iframe → fuera: `{dkb:"lista"}` al cargar; `{dkb:"pin", x_pct, y_px, ancho_vista}`
 *   al tocar la página en modo comentar.
 * - fuera → iframe: `{dkb:"comentar", activo}`; `{dkb:"pines", pines:[{numero, x_pct, y_px}]}`.
 *
 * El iframe ocupa la pantalla y hace scroll dentro, así que los pines van en
 * coordenadas de la página de la propuesta. Puro.
 */

/** Lo que puede hacer una propuesta: nada fuera de sí misma. */
export const POLITICA_SEGURA =
  "default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

export const CABECERAS_CONTENIDO = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": `sandbox allow-scripts; frame-ancestors 'self'; ${POLITICA_SEGURA}`,
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export const PAGINA_INACTIVA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Enlace no activo</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;font:17px/1.5 system-ui,sans-serif;color:#0f172a;background:radial-gradient(60% 60% at 50% 30%,#e6f0ff,#f8fafc)">
<p style="max-width:24em;padding:24px;text-align:center"><b style="display:block;font-size:22px;margin-bottom:6px">Este enlace ya no está activo</b>Si necesitas ver tu propuesta, escríbenos y te mandamos uno nuevo.</p></body></html>`;

const SCRIPT = `<script data-capa-pines>(() => {
  let comentar = false;
  const capa = document.createElement("div");
  capa.setAttribute("aria-hidden", "true");
  capa.style.cssText = "position:absolute;left:0;top:0;height:0;pointer-events:none;z-index:2147483646";
  const montar = () => { if (!capa.isConnected) document.body.appendChild(capa); capa.style.width = document.documentElement.scrollWidth + "px"; };
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  function dibuja(pines) {
    montar();
    capa.textContent = "";
    for (const p of pines.slice(0, 300)) {
      if (!p || !num(p.numero) || !num(p.x_pct) || !num(p.y_px)) continue;
      const el = document.createElement("span");
      el.textContent = String(Math.trunc(p.numero));
      el.style.cssText = "position:absolute;transform:translate(-50%,-100%);display:grid;place-items:center;min-width:30px;height:30px;padding:0 6px;border-radius:15px 15px 15px 3px;background:#057cf6;color:#fff;border:2px solid #fff;box-shadow:0 6px 14px rgba(15,23,42,.35);font:700 14px/1 system-ui,sans-serif";
      el.style.left = Math.min(100, Math.max(0, p.x_pct)) + "%";
      el.style.top = Math.max(0, p.y_px) + "px";
      capa.appendChild(el);
    }
  }
  addEventListener("click", (e) => {
    if (!comentar) return;
    e.preventDefault();
    e.stopPropagation();
    const ancho = document.documentElement.scrollWidth || innerWidth;
    parent.postMessage({ dkb: "pin", x_pct: Math.round((e.pageX / ancho) * 10000) / 100, y_px: Math.round(e.pageY), ancho_vista: Math.round(innerWidth) }, "*");
  }, true);
  for (const t of ["submit", "pointerdown", "mousedown", "touchstart"]) addEventListener(t, (e) => { if (comentar && t === "submit") e.preventDefault(); }, true);
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.dkb === "comentar") {
      comentar = d.activo === true;
      document.documentElement.style.cursor = comentar ? "crosshair" : "";
    } else if (d.dkb === "pines" && Array.isArray(d.pines)) dibuja(d.pines);
  });
  const lista = () => { montar(); parent.postMessage({ dkb: "lista" }, "*"); };
  if (document.readyState === "complete") lista(); else addEventListener("load", lista);
})();</script>`;

/** La propuesta con la capa de pines, justo antes del último `</body>` (o al final). */
export function conCapaDePines(html: string): string {
  const i = html.toLowerCase().lastIndexOf("</body>");
  return i < 0 ? `${html}\n${SCRIPT}` : `${html.slice(0, i)}${SCRIPT}${html.slice(i)}`;
}
