"use client";

import type { AvisoWhatsApp } from "@/lib/ventas/whatsapp-manual";

/** El iPad se presenta como un Mac: se le reconoce por la pantalla táctil. */
function esMovil(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** Abre el chat con el mensaje escrito (WhatsApp Web; en el móvil, la app). Lo envía quien lo pulsa. */
export function BotonWhatsApp({ aviso, negocio, etiqueta = "Pedir cita por WhatsApp" }: { aviso: AvisoWhatsApp; negocio: string; etiqueta?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <a
        href={aviso.web}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        aria-label={`${etiqueta} a ${negocio} (se abre en otra pestaña)`}
        onClick={(e) => {
          if (esMovil()) e.currentTarget.href = aviso.app;
        }}
        style={{ background: "#12723c", color: "#fff", borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 700, textAlign: "center", textDecoration: "none" }}
      >
        {etiqueta}
      </a>
      {aviso.fijo && <span style={{ fontSize: 12, color: "#92400e" }}>Es un fijo: si no tiene WhatsApp, llámale.</span>}
    </div>
  );
}
