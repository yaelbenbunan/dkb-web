"use client";

import { useEffect } from "react";

/** Recuerda la pestaña del tablero (General / Web gratis) para volver a ella desde la ficha o el menú. */
export function RecordarTablero({ valor }: { valor: "general" | "web-gratis" }) {
  useEffect(() => {
    document.cookie = `panel_tablero=${valor}; path=/panel; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  }, [valor]);
  return null;
}
