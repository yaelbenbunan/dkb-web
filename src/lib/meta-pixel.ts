/**
 * Evento de conversión en el navegador.
 *
 * El píxel lo carga Google Tag Manager, así que aquí solo se llama a `fbq` si
 * ya está disponible. Se hace desde el código y no como etiqueta de GTM a
 * propósito: así el seguimiento no depende de que una configuración externa
 * siga en pie, y quien lea el formulario ve que ahí se mide una conversión.
 *
 * El `eventId` viaja también al servidor, que manda el mismo evento por la API
 * de Conversiones. Meta los une por ese identificador y cuenta uno solo.
 */

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/** Identificador compartido entre el navegador y el servidor. */
export function newEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export function trackMetaLead(eventId: string): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  window.fbq("track", "Lead", {}, { eventID: eventId });
}

/** El mismo píxel que carga GTM y que usa la API de Conversiones. */
const PIXEL_ID = "330504617974775";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push?: unknown;
  loaded?: boolean;
  version?: string;
};

/**
 * Carga el píxel y cuenta la visita, si nadie lo ha cargado ya (GTM incluido).
 * Es el código de instalación de Meta: lo que se llame antes de que baje el
 * script queda en cola. Llamar SOLO con las cookies de marketing aceptadas.
 */
export function cargarMetaPixel(): void {
  if (typeof window === "undefined" || window.fbq) return;
  const fbq: Fbq = Object.assign(
    (...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    },
    { queue: [] as unknown[], loaded: true, version: "2.0" },
  );
  fbq.push = fbq;
  window.fbq = fbq;
  (window as unknown as { _fbq?: Fbq })._fbq ??= fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  window.fbq("init", PIXEL_ID);
  window.fbq("track", "PageView");
}
