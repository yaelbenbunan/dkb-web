"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Barra y pines del cliente sobre su propuesta. La propuesta va en un iframe
 * aislado (sandbox sin `allow-same-origin`); su capa de pines solo habla por
 * `postMessage` (ver src/lib/propuesta-capa.ts). Los comentarios se guardan
 * como borrador en este navegador hasta que pulsa «Enviar a dinkbit».
 */

type Borrador = { id: string; x_pct: number; y_px: number; ancho_vista: number; texto: string };

const MAX_TEXTO = 1000;
const MAX_TANDA = 30;
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function leerBorradores(clave: string): Borrador[] {
  try {
    const v = JSON.parse(localStorage.getItem(clave) ?? "[]");
    return Array.isArray(v) ? v.filter((b) => b && typeof b.id === "string" && num(b.x_pct) && num(b.y_px) && num(b.ancho_vista) && typeof b.texto === "string").slice(0, MAX_TANDA) : [];
  } catch {
    return [];
  }
}

export function Comentar({ codigo, negocio }: { codigo: string; negocio: string }) {
  const clave = `propuesta:${codigo}`;
  const marco = useRef<HTMLIFrameElement>(null);
  const [comentando, setComentando] = useState(false);
  const [borradores, setBorradores] = useState<Borrador[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [estado, setEstado] = useState<{ tipo: "enviando" } | { tipo: "enviado"; n: number } | { tipo: "error"; texto: string } | null>(null);

  // Los borradores viven en este navegador: se leen tras montar (en el servidor no hay).
  useEffect(() => {
    const guardados = leerBorradores(clave);
    if (guardados.length) queueMicrotask(() => setBorradores(guardados));
  }, [clave]);

  const guardar = useCallback(
    (lista: Borrador[]) => {
      setBorradores(lista);
      try {
        localStorage.setItem(clave, JSON.stringify(lista));
      } catch {
        /* Sin almacenamiento (modo privado): siguen en memoria. */
      }
    },
    [clave],
  );

  const avisarMarco = useCallback(() => {
    const w = marco.current?.contentWindow;
    if (!w) return;
    // El iframe tiene un origen opaco: no hay otro destino posible que "*".
    w.postMessage({ dkb: "comentar", activo: comentando }, "*");
    w.postMessage({ dkb: "pines", pines: borradores.map((b, i) => ({ numero: i + 1, x_pct: b.x_pct, y_px: b.y_px })) }, "*");
  }, [comentando, borradores]);

  useEffect(avisarMarco, [avisarMarco]);

  useEffect(() => {
    function alRecibir(e: MessageEvent) {
      if (!marco.current || e.source !== marco.current.contentWindow) return;
      const d = e.data as Record<string, unknown> | null;
      if (!d || typeof d !== "object") return;
      if (d.dkb === "lista") avisarMarco();
      if (d.dkb === "pin" && comentando && num(d.x_pct) && num(d.y_px) && num(d.ancho_vista)) {
        if (borradores.length >= MAX_TANDA) {
          setEstado({ tipo: "error", texto: `Puedes enviar ${MAX_TANDA} comentarios de una vez. Envía estos y sigue después.` });
          return;
        }
        const nuevo: Borrador = {
          id: crypto.randomUUID(),
          x_pct: Math.min(100, Math.max(0, d.x_pct)),
          y_px: Math.max(0, Math.round(d.y_px)),
          ancho_vista: Math.min(4000, Math.max(200, Math.round(d.ancho_vista))),
          texto: "",
        };
        guardar([...borradores, nuevo]);
        setAbierto(nuevo.id);
        setEstado(null);
      }
    }
    addEventListener("message", alRecibir);
    return () => removeEventListener("message", alRecibir);
  }, [avisarMarco, comentando, borradores, guardar]);

  const indice = borradores.findIndex((b) => b.id === abierto);
  const actual = indice >= 0 ? borradores[indice] : null;
  const listos = borradores.filter((b) => b.texto.trim());

  function cerrar() {
    // Un pin sin texto no sirve de nada: se quita al cerrar.
    guardar(borradores.filter((b) => b.texto.trim() || b.id !== abierto));
    setAbierto(null);
  }

  async function enviar() {
    if (!listos.length) return;
    setEstado({ tipo: "enviando" });
    try {
      const r = await fetch(`/api/propuesta/${encodeURIComponent(codigo)}/comentarios`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tanda: crypto.randomUUID(), comentarios: listos.map(({ x_pct, y_px, ancho_vista, texto }) => ({ x_pct, y_px, ancho_vista, texto: texto.trim() })) }),
      });
      if (r.ok) {
        guardar([]);
        setComentando(false);
        setEstado({ tipo: "enviado", n: listos.length });
        return;
      }
      setEstado({
        tipo: "error",
        texto: r.status === 429 ? "Has enviado muchos comentarios hoy. Prueba mañana o escríbenos." : r.status === 404 ? "Este enlace ya no está activo." : "No se han podido enviar. Vuelve a intentarlo.",
      });
    } catch {
      setEstado({ tipo: "error", texto: "No se han podido enviar. Revisa la conexión y vuelve a intentarlo." });
    }
  }

  return (
    <div className="flex h-svh flex-col">
      <div className="z-10 flex flex-wrap items-center gap-x-4 gap-y-2 bg-[#0f172a] px-3 py-2 shadow-[0_6px_18px_rgba(0,0,0,.35)] sm:px-5">
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-slate-300 sm:text-sm">
          <b className="block truncate text-[15px] text-white sm:inline sm:text-base">Propuesta de {negocio}</b>
          <span className="sm:ml-2">{comentando ? "Toca la página donde quieras un cambio." : "Pulsa «Comentar» y toca donde quieras un cambio."}</span>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => {
              setComentando((c) => !c);
              setEstado(null);
            }}
            aria-pressed={comentando}
            className={`min-h-10 rounded-full px-4 text-sm font-bold ${comentando ? "bg-white text-[#0f172a]" : "border border-white/40 text-white"}`}
          >
            {comentando ? "Dejar de comentar" : "Comentar"}
          </button>
          <button
            type="button"
            onClick={enviar}
            disabled={!listos.length || estado?.tipo === "enviando"}
            className="min-h-10 rounded-full bg-[#057cf6] px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            {estado?.tipo === "enviando" ? "Enviando…" : `Enviar a dinkbit (${listos.length})`}
          </button>
        </div>
      </div>

      {estado && estado.tipo !== "enviando" && (
        <p role="status" className={`px-4 py-2 text-center text-sm font-semibold ${estado.tipo === "enviado" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
          {estado.tipo === "enviado" ? `¡Gracias! Hemos recibido tus ${estado.n} ${estado.n === 1 ? "comentario" : "comentarios"}.` : estado.texto}
        </p>
      )}

      <iframe
        ref={marco}
        src={`/propuesta/${encodeURIComponent(codigo)}/contenido`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        title={`Propuesta de web de ${negocio}`}
        onLoad={avisarMarco}
        className={`w-full flex-1 border-0 bg-white ${comentando ? "outline outline-4 -outline-offset-4 outline-[#057cf6]" : ""}`}
      />

      {actual && (
        <div role="dialog" aria-label={`Comentario ${indice + 1}`} className="fixed inset-x-3 bottom-3 z-20 mx-auto max-w-md rounded-2xl bg-white p-4 text-[#0f172a] shadow-2xl">
          <label className="block text-sm font-bold">
            <span className="mr-2 inline-grid h-7 min-w-7 place-items-center rounded-full bg-[#057cf6] px-2 text-white">{indice + 1}</span>
            ¿Qué cambiarías aquí?
            <textarea
              autoFocus
              maxLength={MAX_TEXTO}
              rows={3}
              value={actual.texto}
              onChange={(e) => guardar(borradores.map((b) => (b.id === actual.id ? { ...b, texto: e.target.value } : b)))}
              className="mt-2 block w-full rounded-xl border border-slate-300 p-3 text-base font-normal focus:border-[#057cf6] focus:outline-none"
            />
          </label>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                guardar(borradores.filter((b) => b.id !== actual.id));
                setAbierto(null);
              }}
              className="min-h-11 flex-1 rounded-full bg-slate-100 font-bold"
            >
              Borrar
            </button>
            <button type="button" onClick={cerrar} className="min-h-11 flex-1 rounded-full bg-[#0f172a] font-bold text-white">
              Guardar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
