"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { trackChatGptLead } from "@/lib/chatgpt-pixel";
import { pushUserData, track } from "@/lib/gtm";
import { newEventId, trackMetaLead } from "@/lib/meta-pixel";
import { appendUtms } from "@/lib/utm";
import {
  OPCIONES,
  RESPUESTAS_VACIAS,
  TITULOS,
  errorDePaso,
  motivoDescarte,
  pasosPara,
  type CampoOpcion,
  type PasoId,
  type Respuestas,
} from "@/lib/web-gratis";
import { WEB_GRATIS_CONDICIONES_PATH } from "@/lib/web-gratis-rutas";
import { enviarWebGratisAction } from "@/lib/web-gratis-action";
import { ElegirCita } from "./ElegirCita";
import { SelectorArchivos, useSubidas } from "./Subidas";
import s from "./landing.module.css";

/**
 * El cuestionario de /web-gratis: una pregunta por pantalla y la siguiente
 * depende de lo contestado (ver lib/web-gratis.ts). Las de una sola opción
 * avanzan al tocarlas. En móvil, si no está a la vista, una barra fija abajo
 * enseña la pregunta actual y vuelve a él.
 */

type CampoTexto = { [K in keyof Respuestas]: Respuestas[K] extends string ? K : never }[keyof Respuestas];
type Contacto = { nombre: string; empresa: string; telefono: string; email: string; acepta: boolean; consent: boolean };

const claseCampo =
  "mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 focus:border-[#057cf6] focus:outline-none focus:ring-2 focus:ring-[#057cf6]/30";
const claseOpcion =
  "flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left text-lg font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#057cf6]/40";
const opcionLibre = "border-slate-300 bg-white text-slate-900 hover:border-[#057cf6] hover:bg-[#e6f2ff]";
// Blanco sobre el oscuro de marca: sobre el azul del logo no se leería a este tamaño.
const opcionMarcada = "border-[#0f172a] bg-[#0f172a] text-white";

export function Cuestionario() {
  const envioId = useRef("");
  const cargado = useRef(0);
  const tarjeta = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const haTocado = useRef(false);

  const [r, setR] = useState<Respuestas>(RESPUESTAS_VACIAS);
  const [c, setC] = useState<Contacto>({ nombre: "", empresa: "", telefono: "", email: "", acepta: false, consent: false });
  const [paso, setPaso] = useState<PasoId>("para_que");
  const [error, setError] = useState<{ texto: string; campo?: string } | null>(null);
  const [listo, setListo] = useState(false);
  const [aLaVista, setALaVista] = useState(true);
  const [enviando, empezar] = useTransition();
  const { archivos, subiendo, cuantos, elegir, quitar, paraEnviar } = useSubidas(envioId, (texto) => setError({ texto }));

  const descarte = motivoDescarte(r);
  const pasos = pasosPara(r);
  const indice = Math.max(0, pasos.indexOf(paso));
  const pantalla = listo ? "listo" : descarte ? "descarte" : paso;

  useEffect(() => {
    envioId.current = crypto.randomUUID();
    cargado.current = Date.now();
    const el = tarjeta.current;
    if (!el) return;
    const observador = new IntersectionObserver(([e]) => setALaVista(e.isIntersecting), { threshold: 0.15 });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  // Al cambiar de pantalla, el foco va al título (lectores de pantalla) y se
  // vuelve arriba. No en la primera carga: movería la página sin tocar nada.
  useEffect(() => {
    if (!haTocado.current) return;
    titulo.current?.focus({ preventScroll: true });
    tarjeta.current?.scrollTo({ top: 0 });
    if ((tarjeta.current?.getBoundingClientRect().top ?? 0) < 0) tarjeta.current?.scrollIntoView({ block: "start" });
  }, [pantalla]);

  function irAlSiguiente(respuestas: Respuestas, desde: PasoId) {
    haTocado.current = true;
    const lista = pasosPara(respuestas);
    setError(null);
    setPaso(lista[Math.min(lista.indexOf(desde) + 1, lista.length - 1)]);
  }

  function elegirUna(campo: PasoId & CampoOpcion & CampoTexto, valor: string) {
    const nuevas = { ...r, [campo]: valor };
    setR(nuevas);
    haTocado.current = true;
    if (!motivoDescarte(nuevas)) irAlSiguiente(nuevas, campo);
  }

  function alternar(campo: "mejorar" | "objetivos", valor: string) {
    setError(null);
    setR((v) => ({ ...v, [campo]: v[campo].includes(valor) ? v[campo].filter((x) => x !== valor) : [...v[campo], valor] }));
  }

  function atras() {
    haTocado.current = true;
    setError(null);
    setPaso(pasos[Math.max(0, indice - 1)]);
  }

  function seguir(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Enter en un campo envía el formulario aunque el botón esté apagado.
    if (enviando) return;
    const falta = errorDePaso(paso, r);
    if (falta) return setError({ texto: falta });
    if (paso === "imagen" && subiendo) return setError({ texto: "Espera a que terminen de subir los archivos." });
    if (paso !== "contacto") return irAlSiguiente(r, paso);

    const fd = new FormData(e.currentTarget);
    const eventId = newEventId();
    fd.set("respuestas", JSON.stringify(r));
    fd.set("archivos", paraEnviar());
    fd.set("envioId", envioId.current);
    fd.set("formLoadedAt", String(cargado.current));
    fd.set("eventId", eventId);
    fd.set("pageUrl", window.location.href);
    appendUtms(fd);
    setError(null);
    empezar(async () => {
      try {
        const res = await enviarWebGratisAction(fd);
        haTocado.current = true;
        if (!res.ok) {
          if (res.paso) setPaso(res.paso);
          return setError({ texto: res.error, campo: res.campo });
        }
        pushUserData({ email: c.email, phone: c.telefono });
        track("generate_lead", { form_location: "web_gratis" });
        trackMetaLead(eventId);
        trackChatGptLead(eventId);
        setListo(true);
      } catch {
        setError({ texto: "No se ha podido enviar. Comprueba tu conexión y vuelve a intentarlo." });
      }
    });
  }

  const tituloPaso = (texto: string) => (
    <h2 ref={titulo} tabIndex={-1} className="text-[1.75rem] font-black leading-[1.05] tracking-tight text-slate-900 outline-none [text-wrap:balance]">
      {texto}
    </h2>
  );

  const unaOpcion = (campo: PasoId & CampoOpcion & CampoTexto) => (
    <div className="mt-4 grid gap-2.5">
      {OPCIONES[campo].map((o) => (
        <button key={o.valor} type="button" aria-pressed={r[campo] === o.valor} onClick={() => elegirUna(campo, o.valor)} className={`${claseOpcion} ${r[campo] === o.valor ? opcionMarcada : opcionLibre}`}>
          {o.etiqueta}
          <span aria-hidden>→</span>
        </button>
      ))}
    </div>
  );

  const variasOpciones = (campo: "mejorar" | "objetivos") => (
    <div className="mt-3 grid gap-2">
      {OPCIONES[campo].map((o) => {
        const marcada = r[campo].includes(o.valor);
        return (
          <button key={o.valor} type="button" aria-pressed={marcada} onClick={() => alternar(campo, o.valor)} className={`${claseOpcion} ${marcada ? opcionMarcada : opcionLibre}`}>
            {o.etiqueta}
            <span aria-hidden>{marcada ? "✓" : "+"}</span>
          </button>
        );
      })}
    </div>
  );

  const texto = (campo: CampoTexto, etiqueta: string, ejemplo: string, opciones: { largo?: boolean; modo?: "url" } = {}) => {
    const comunes = {
      value: r[campo],
      placeholder: ejemplo,
      maxLength: opciones.largo ? 600 : 300,
      className: claseCampo,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setR((v) => ({ ...v, [campo]: e.target.value })),
    };
    return (
      <label className="mt-3 block text-base font-semibold text-slate-900">
        {etiqueta}
        {opciones.largo ? <textarea rows={2} {...comunes} /> : <input type="text" inputMode={opciones.modo} autoCapitalize={opciones.modo ? "none" : undefined} {...comunes} />}
      </label>
    );
  };

  const datoContacto = (campo: "nombre" | "empresa" | "telefono" | "email", etiqueta: string, atributos: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="mt-2.5 block text-base font-semibold text-slate-900">
      {etiqueta}
      <input
        name={campo}
        required
        value={c[campo]}
        onChange={(e) => setC((v) => ({ ...v, [campo]: e.target.value }))}
        className={claseCampo}
        aria-invalid={error?.campo === campo || undefined}
        aria-describedby={error?.campo === campo ? "error-cuestionario" : undefined}
        {...atributos}
      />
    </label>
  );

  function contenido(): React.ReactNode {
    switch (paso) {
      case "para_que":
      case "tiene_web":
      case "redes_al_dia":
      case "cuando":
        return unaOpcion(paso);
      case "web":
        return (
          <>
            {texto("url_web", "Dirección de tu web", "minegocio.es", { modo: "url" })}
            <p className="mt-4 font-semibold text-slate-900">¿Qué mejorarías? (opcional)</p>
            {variasOpciones("mejorar")}
          </>
        );
      case "redes":
        return (
          <>
            <p className="mt-1 text-base text-slate-700">Con una nos vale. Pon el usuario o el enlace.</p>
            {texto("instagram", "Instagram", "@minegocio", { modo: "url" })}
            {texto("facebook", "Facebook", "facebook.com/minegocio", { modo: "url" })}
            {texto("otra_red", "Otra (TikTok, LinkedIn, Google…)", "Enlace", { modo: "url" })}
          </>
        );
      case "negocio":
        return (
          <>
            {texto("que_haces", "¿A qué te dedicas y dónde?", "Peluquería en Getafe, para toda la familia", { largo: true })}
            {texto("servicios", "Tus 3 servicios o productos principales", "Cortes, mechas y recogidos", { largo: true })}
          </>
        );
      case "imagen":
        return (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              {OPCIONES.estilo.map((o) => (
                <button
                  key={o.valor}
                  type="button"
                  aria-pressed={r.estilo === o.valor}
                  onClick={() => {
                    setError(null);
                    setR((v) => ({ ...v, estilo: o.valor }));
                  }}
                  className={`min-h-[44px] rounded-full border-2 px-4 text-base font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#057cf6]/40 ${r.estilo === o.valor ? opcionMarcada : opcionLibre}`}
                >
                  {o.etiqueta}
                </button>
              ))}
            </div>
            {texto("colores", "Colores que te gusten (opcional)", "Verde y blanco")}
            <div className="mt-4 space-y-4">
              <SelectorArchivos campo="logo" titulo="Tu logo (opcional)" ayuda="Una imagen, SVG o PDF." archivos={archivos} alElegir={elegir} alQuitar={quitar} lleno={cuantos("logo") >= 1} />
              <SelectorArchivos campo="fotos" titulo="Fotos de tu negocio (opcional)" ayuda="Hasta 5." archivos={archivos} alElegir={elegir} alQuitar={quitar} lleno={cuantos("fotos") >= 5} />
            </div>
          </>
        );
      case "objetivos":
        return (
          <>
            <p className="mt-1 text-base text-slate-700">Puedes elegir varias.</p>
            {variasOpciones("objetivos")}
          </>
        );
      case "coste":
        return (
          <>
            <p className="mt-3 text-lg leading-snug text-slate-800 [text-wrap:pretty]">
              Diseñamos gratis la propuesta de tu página principal y te la enseñamos, sin compromiso. Si te gusta y quieres la web
              completa, <strong>ese trabajo sí tiene coste</strong>: te preparamos un presupuesto según lo que necesites y no
              empezamos hasta que lo aceptes.
            </p>
            {unaOpcion("coste")}
          </>
        );
      case "contacto":
        return (
          <>
            {datoContacto("nombre", "Tu nombre", { autoComplete: "name", maxLength: 120 })}
            {datoContacto("empresa", "Nombre del negocio o proyecto", { autoComplete: "organization", maxLength: 120 })}
            {datoContacto("telefono", "WhatsApp", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "612 345 678" })}
            {datoContacto("email", "Email", { type: "email", inputMode: "email", autoComplete: "email", maxLength: 200 })}
            <label className="mt-3.5 flex items-start gap-2.5 text-sm leading-snug text-slate-800">
              <input
                type="checkbox"
                name="acepta"
                checked={c.acepta}
                onChange={(e) => setC((v) => ({ ...v, acepta: e.target.checked }))}
                aria-invalid={error?.campo === "acepta" || undefined}
                className="h-5 w-5 shrink-0 accent-[#057cf6]"
              />
              <span>
                He leído y acepto las{" "}
                <a href={WEB_GRATIS_CONDICIONES_PATH} target="_blank" rel="noopener" className="font-semibold text-slate-900 underline decoration-[#057cf6] decoration-2 underline-offset-2">
                  condiciones
                </a>{" "}
                y la{" "}
                <a href="/privacidad" target="_blank" rel="noopener" className="font-semibold text-slate-900 underline decoration-[#057cf6] decoration-2 underline-offset-2">
                  política de privacidad
                </a>
                .
              </span>
            </label>
            <label className="mt-2 flex items-start gap-2.5 text-sm leading-snug text-slate-800">
              <input type="checkbox" name="consent" checked={c.consent} onChange={(e) => setC((v) => ({ ...v, consent: e.target.checked }))} className="h-5 w-5 shrink-0 accent-[#057cf6]" />
              <span>Quiero recibir comunicaciones comerciales de dinkbit (opcional).</span>
            </label>
          </>
        );
    }
  }

  const avanzaSola = paso === "para_que" || paso === "tiene_web" || paso === "redes_al_dia" || paso === "cuando" || paso === "coste";

  return (
    <>
      <div className={s.marco}>
      <div
        ref={tarjeta}
        id="cuestionario"
        className="relative min-h-0 w-full scroll-mt-3 rounded-[1.35rem] [--subida:#0f172a] [color-scheme:light] bg-white p-5 text-slate-900 sm:p-6 lg:overflow-y-auto"
      >
        {listo ? (
          <div className="py-6">
            {tituloPaso("¡Nos ponemos con tu propuesta!")}
            <p className="mt-3 text-lg leading-snug text-slate-800">
              En <strong>48-72 h laborables</strong> te enseñamos el diseño de tu página principal. Te escribimos por WhatsApp.
            </p>
            <ElegirCita />
          </div>
        ) : descarte ? (
          <div className="py-4">
            {tituloPaso("Gracias por contárnoslo")}
            <p className="mt-3 text-lg leading-snug text-slate-800">
              {descarte === "mirando"
                ? "Esta propuesta es para quien quiere hacer su web en los próximos meses. Cuando llegue el momento, aquí estaremos."
                : "Esta propuesta es para quien quiere hacer su web completa con nosotros, y ese trabajo tiene coste. Si cambias de idea, aquí estaremos."}
            </p>
            <button
              type="button"
              onClick={() => setR((v) => (descarte === "mirando" ? { ...v, cuando: "" } : { ...v, coste: "" }))}
              className="mt-5 min-h-[44px] text-base font-bold text-slate-900 underline decoration-[#057cf6] decoration-2 underline-offset-4"
            >
              Cambiar mi respuesta
            </button>
          </div>
        ) : (
          <form onSubmit={seguir} noValidate>
            <div className="flex min-h-6 items-center justify-between text-sm font-bold">
              <span className="text-slate-900">
                Pregunta {indice + 1} de {pasos.length}
              </span>
              {indice > 0 && (
                <button type="button" onClick={atras} disabled={enviando} className="-my-2 -mr-2 min-h-[40px] px-2 text-slate-700 underline underline-offset-4">
                  Atrás
                </button>
              )}
            </div>
            <div className="mb-4 mt-2 h-2 overflow-hidden rounded-full bg-[#cfe6ff]" aria-hidden>
              <div className="h-full rounded-full bg-[#057cf6] transition-[width] duration-300" style={{ width: `${((indice + 1) / pasos.length) * 100}%` }} />
            </div>

            {tituloPaso(TITULOS[paso])}
            {contenido()}

            {/* Trampa para bots: fuera de la vista, sin display:none y sin foco de teclado. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                No rellenar
                <input name="website" type="text" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            {error && (
              <p id="error-cuestionario" role="alert" className="mt-3 text-base font-semibold text-[#b42318]">
                {error.texto}
              </p>
            )}
            {!avanzaSola && (
              <button type="submit" disabled={enviando} className="mt-4 w-full rounded-xl bg-[#057cf6] px-5 py-3.5 text-xl lg:sticky lg:bottom-0 lg:z-10 lg:shadow-[0_0_0_10px_#fff] font-black text-white hover:bg-[#0f172a] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#057cf6]/40 disabled:opacity-70">
                {paso !== "contacto" ? "Siguiente" : enviando ? "Enviando…" : "Quiero mi propuesta gratis"}
              </button>
            )}
          </form>
        )}
      </div>
      </div>

      {!aLaVista && !listo && !descarte && (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-12px_30px_-10px_rgba(15,23,42,0.7)] lg:hidden">
          <button type="button" onClick={() => tarjeta.current?.scrollIntoView({ block: "start" })} className="flex w-full items-center justify-between gap-3 text-left">
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-700">
                Pregunta {indice + 1} de {pasos.length}
              </span>
              <span className="block truncate text-base font-black text-slate-900">{TITULOS[paso]}</span>
            </span>
            <span className="shrink-0 rounded-xl bg-[#057cf6] px-4 py-3 text-xl font-black text-white">Responder</span>
          </button>
        </div>
      )}
    </>
  );
}
