import Link from "next/link";
import type { ResultadoAccion } from "@/lib/ventas/resultado";

export function Mensaje({ resultado }: { resultado: ResultadoAccion | null }) {
  if (!resultado) return null;
  const texto = resultado.ok ? resultado.mensaje : resultado.error;
  const enlace = resultado.ok ? resultado.enlace : undefined;
  if (!texto && !enlace) return null;
  return (
    <p role="status" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: resultado.ok ? "#16a34a" : "#b91c1c" }}>
      {texto}
      {enlace && (
        <>
          {texto ? " " : ""}
          <Link href={enlace.href} style={{ color: "#187bef" }}>{enlace.texto}</Link>
        </>
      )}
    </p>
  );
}
