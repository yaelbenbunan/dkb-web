import type { Metadata } from "next";
import { LandingWebGratis } from "@/components/web-gratis/LandingWebGratis";
import { WEB_GRATIS_PATH } from "@/lib/web-gratis-rutas";

const DESCRIPCION =
  "Te diseñamos gratis la propuesta de tu página principal y te la enseñamos. Si te gusta, te pasamos presupuesto para hacer la web completa.";

/** Solo para la campaña: sin indexar y fuera del sitemap. Con analítica (mide conversiones). */
export const metadata: Metadata = {
  title: "Hacemos tu web gratis*",
  description: DESCRIPCION,
  alternates: { canonical: WEB_GRATIS_PATH },
  openGraph: { type: "website", url: WEB_GRATIS_PATH, title: "Hacemos tu web gratis*", description: DESCRIPCION, siteName: "dinkbit" },
  robots: { index: false, follow: false },
};

export default function WebGratisPage() {
  return <LandingWebGratis />;
}
