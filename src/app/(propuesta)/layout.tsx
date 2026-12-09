import type { Metadata } from "next";

/**
 * Páginas privadas de las propuestas (/propuesta/<código>): sin la navegación
 * del sitio, sin analítica (ver rutas-sin-analitica.ts) y sin indexar.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PropuestaLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="bg-[#0f172a] text-white">{children}</div>;
}
