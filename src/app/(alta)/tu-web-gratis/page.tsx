import type { Metadata } from "next";
import { FormularioWebGratis } from "./FormularioWebGratis";

/**
 * /tu-web-gratis: formulario corto de la campaña «Tu web gratis» (Black
 * Friday). Llega aquí, desde la secuencia de WhatsApp, quien no tiene web ni
 * redes: con lo que nos cuenta diseñamos su página principal. Tiene que poder
 * rellenarse en un minuto desde el móvil. Sin indexar y sin analítica (ver
 * rutas-sin-analitica.ts); fuera del sitemap.
 */
export const metadata: Metadata = {
  title: "Tu web gratis",
  description: "Cuéntanos tu negocio en un minuto y te diseñamos gratis la página principal de tu web.",
  robots: { index: false, follow: false },
};

export default function TuWebGratisPage() {
  return (
    <section className="mx-auto max-w-xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <p className="text-sm font-bold uppercase tracking-wide text-[#0b3ae7]">Promo Black Friday</p>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl">Tu web gratis</h1>
      <p className="mt-3 text-lg leading-relaxed text-slate-700">
        Cuéntanos un poco de tu negocio y te diseñamos <strong className="text-slate-900">gratis la página principal</strong>. Es un minuto.
      </p>
      <FormularioWebGratis />
    </section>
  );
}
