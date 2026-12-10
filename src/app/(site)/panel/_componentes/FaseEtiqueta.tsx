import { etiquetaFase, FASE_COLORES, type Fase } from "@/lib/ventas/dominio";

/** `flujo`: la clave de flujo del lead (`claveFlujo`), para el nombre propio de la fase en «Web gratis». */
export function FaseEtiqueta({ fase, flujo }: { fase: Fase; flujo?: string }) {
  const c = FASE_COLORES[fase];
  return (
    <span style={{ display: "inline-block", background: c.bg, color: c.text, borderRadius: 6, padding: "3px 8px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
      {etiquetaFase(fase, flujo)}
    </span>
  );
}
