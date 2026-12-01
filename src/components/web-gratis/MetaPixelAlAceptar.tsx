"use client";

import { useEffect } from "react";
import { CONSENT_CHANGED_EVENT, type ConsentState } from "@/lib/cookies-consent";
import { cargarMetaPixel } from "@/lib/meta-pixel";

/**
 * Carga el píxel de Meta cuando se aceptan las cookies de marketing con la
 * página ya abierta. GTM solo lo carga si ya estaban aceptadas al entrar, así
 * que quien llega de un anuncio y acepta en ese momento se quedaba sin píxel y
 * su conversión se perdía (comprobado en producción el 2026-12-01). Si ya
 * estaban aceptadas, lo carga GTM y aquí no se hace nada. Sin permiso, nunca.
 */
export function MetaPixelAlAceptar() {
  useEffect(() => {
    const alCambiar = (e: Event) => {
      if ((e as CustomEvent<ConsentState>).detail?.marketing) cargarMetaPixel();
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, alCambiar);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, alCambiar);
  }, []);
  return null;
}
