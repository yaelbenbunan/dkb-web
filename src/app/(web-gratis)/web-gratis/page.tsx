import type { Metadata } from "next";
import { LandingWebGratis } from "@/components/web-gratis/LandingWebGratis";
import { WEB_GRATIS_PATH } from "@/lib/web-gratis-rutas";

const TITULO = "Hacemos tu web gratis*";
/** La que sale al compartir el enlace. JPG ligero: WhatsApp puede no mostrar las pesadas. */
const IMAGEN = {
  url: "/img/share-web-gratis.jpg",
  width: 1200,
  height: 630,
  alt: "Hacemos tu web gratis*, con la máquina de webs de dinkbit",
};
const DESCRIPCION =
  "Te diseñamos gratis la propuesta de tu página principal y te la enseñamos.";

/** Solo para la campaña: sin indexar y fuera del sitemap. Con analítica (mide conversiones). */
export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: WEB_GRATIS_PATH },
  openGraph: {
    type: "website",
    locale: "es_ES",
    url: WEB_GRATIS_PATH,
    title: TITULO,
    description: DESCRIPCION,
    siteName: "dinkbit",
    images: [IMAGEN],
  },
  // Sin esto, X usaría la imagen general del sitio.
  twitter: { card: "summary_large_image", title: TITULO, description: DESCRIPCION, images: [IMAGEN] },
  robots: { index: false, follow: false },
};

export default function WebGratisPage() {
  return <LandingWebGratis />;
}
