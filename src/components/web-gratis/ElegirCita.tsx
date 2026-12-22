"use client";

import { useRef, useState } from "react";
import { track } from "@/lib/gtm";

/**
 * Tras enviar el cuestionario: el lead puede elegir ya el día en que le
 * enseñamos su propuesta. Los huecos salen de la página de citas de Google
 * (la misma que se manda por WhatsApp, ver CONTACT_INFO.calendly), incrustada
 * en una ventana. El margen de 24 h antes del primer hueco se configura en
 * Google Calendar, no aquí: la página no admite ese dato por la URL.
 *
 * El iframe solo se carga al abrir la ventana, para no llamar a Google si el
 * lead no lo pide.
 */
export const CITAS_EMBED_URL =
  "https://calendar.google.com/calendar/appointments/schedules/AcZssZ01ovJTQGUCydYIWqt6uUqM12sfFGj0-hBEjC3Pe5ZhH88hVap-IUW2SaJ3KjBFnWFYjpDScvzl?gv=true";

export function ElegirCita() {
  const ventana = useRef<HTMLDialogElement>(null);
  const [abierta, setAbierta] = useState(false);

  function abrir() {
    setAbierta(true);
    ventana.current?.showModal();
    track("web_gratis_ver_huecos");
  }

  return (
    <>
      <div className="mt-5 rounded-2xl bg-[#e6f2ff] p-4">
        <p className="text-base font-bold leading-snug text-slate-900">¿Quieres dejar ya el día para verla?</p>
        <button
          type="button"
          onClick={abrir}
          className="mt-3 flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl bg-[#0f172a] px-4 py-2.5 text-left text-lg font-black text-white transition-colors hover:bg-[#057cf6] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#057cf6]/40"
        >
          Elegir día y hora
          <span aria-hidden>→</span>
        </button>
      </div>

      <dialog
        ref={ventana}
        aria-label="Elige día y hora para ver tu propuesta"
        onClose={() => setAbierta(false)}
        onClick={(e) => e.target === ventana.current && ventana.current?.close()}
        className="m-auto h-[min(46rem,calc(100dvh-1.5rem))] w-[min(56rem,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-[1.35rem] bg-white p-0 text-slate-900 [color-scheme:light] backdrop:bg-[#020b1f]/80 backdrop:backdrop-blur-sm"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
            <p className="text-lg font-black leading-tight">Elige cuándo te enseñamos tu propuesta</p>
            <button
              type="button"
              onClick={() => ventana.current?.close()}
              aria-label="Cerrar"
              className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl font-black text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#057cf6]/40"
            >
              ×
            </button>
          </div>
          {abierta && (
            <iframe src={CITAS_EMBED_URL} title="Huecos disponibles para la cita" className="min-h-0 w-full flex-1 border-0" />
          )}
        </div>
      </dialog>
    </>
  );
}
