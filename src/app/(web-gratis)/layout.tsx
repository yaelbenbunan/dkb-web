import Image from "next/image";
import { FondoVivo } from "@/components/web-gratis/FondoVivo";
import { MetaPixelAlAceptar } from "@/components/web-gratis/MetaPixelAlAceptar";

/**
 * Layout de la landing «Hacemos tu web gratis». Tráfico de pago: sin
 * navegación, sin burbuja de WhatsApp (taparía el cuestionario) y con el logo
 * sin enlace. Colores fijos, en claro y en oscuro: noche azulada con la luz del
 * azul del logo (#057cf6) en movimiento.
 */
export default function WebGratisLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="relative isolate min-h-svh bg-[#020b1f] text-white">
      <FondoVivo />
      <MetaPixelAlAceptar />
      <header className="px-4 pt-4 sm:px-8 sm:pt-6">
        <Image src="/img/logo/dinkbit.svg" alt="dinkbit" width={110} height={33} priority className="h-7 w-[96px] brightness-0 invert sm:h-8 sm:w-[110px]" />
      </header>
      <main id="main-content">{children}</main>
    </div>
  );
}
