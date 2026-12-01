import type { Metadata } from "next";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { CONTACT_INFO } from "@/lib/contact-info";
import { WEB_GRATIS_CONDICIONES_PATH, WEB_GRATIS_PATH } from "@/lib/web-gratis-rutas";

export const metadata: Metadata = {
  title: "Condiciones de «Hacemos tu web gratis»",
  description: "Qué incluye gratis la propuesta de tu página principal y qué se presupuesta aparte.",
  alternates: { canonical: WEB_GRATIS_CONDICIONES_PATH },
  robots: { index: false, follow: false },
};

/** Condiciones de la landing /web-gratis: solo la propuesta de la página principal es gratis. */
export default function CondicionesWebGratisPage() {
  return (
    <LegalLayout
      eyebrow="Promoción"
      title={
        <>
          Condiciones de <span className="italic text-accent">«Hacemos tu web gratis»</span>
        </>
      }
      updatedAt="2026-12-01"
    >
      <p>
        Estas condiciones regulan la promoción que Dinkbit Marketing S.L. (CIF B88317391), en adelante «dinkbit», ofrece en{" "}
        <a href={WEB_GRATIS_PATH}>dinkbit.es/web-gratis</a>. Se aplica la versión publicada cuando envías tu solicitud.
      </p>

      <h2>1. Qué es gratis</h2>
      <p>
        Diseñamos <strong>una propuesta de la página principal (home)</strong> de tu web con la información que nos das, y{" "}
        <strong>te la enseñamos</strong>. Esta propuesta no tiene coste ni te obliga a contratar nada.
      </p>

      <h2>2. Qué no es gratis</h2>
      <p>
        La promoción <strong>no incluye hacer, terminar, entregar ni publicar la web</strong>. La propuesta solo se muestra: no se
        entregan archivos editables ni código. Tampoco se incluyen:
      </p>
      <ul>
        <li>El resto de páginas o secciones.</li>
        <li>La programación y las funcionalidades, como formularios, reservas o tienda online.</li>
        <li>Los textos, las fotos, el dominio y el alojamiento.</li>
      </ul>

      <h2>3. Presupuesto y contratación</h2>
      <p>
        Después de enseñarte la propuesta, te pasamos <strong>un presupuesto por el trabajo de hacer la web</strong>. El precio
        depende de las secciones y las funcionalidades que necesites. <strong>Tú decides si lo aceptas</strong>: no empezamos ese
        trabajo ni te cobramos nada hasta que aceptes el presupuesto. Si no lo aceptas, no pagas nada.
      </p>

      <h2>4. Plazo</h2>
      <p>
        Te enseñamos la propuesta en <strong>48-72 horas laborables</strong> desde que recibimos la información necesaria. Si falta
        algo, te lo pedimos y el plazo empieza cuando lo recibimos.
      </p>

      <h2>5. Quién puede pedirla</h2>
      <p>
        La promoción es para quienes quieren hacer o renovar su web en los próximos meses. Se ofrece una propuesta por negocio o
        proyecto. Podemos rechazar solicitudes con datos falsos o incompletos, o relacionadas con actividades ilegales.
      </p>

      <h2>6. Contenidos y derechos</h2>
      <p>
        El logo, las fotos y los textos que nos envías siguen siendo tuyos. Debes tener permiso para usarlos, y nos autorizas a
        utilizarlos para preparar tu propuesta. El diseño de la propuesta es de dinkbit y no puede usarse ni copiarse sin nuestro
        permiso. Si contratas la web, los derechos sobre el diseño se regulan en el presupuesto aceptado.
      </p>

      <h2>7. Protección de datos</h2>
      <p>
        Usamos tus datos para preparar y enseñarte la propuesta, y para enviarte el presupuesto. Solo te enviaremos otras
        comunicaciones comerciales si marcas la casilla opcional. Tienes más información en nuestra{" "}
        <a href="/privacidad">política de privacidad</a>.
      </p>

      <h2>8. Ley aplicable y contacto</h2>
      <p>
        Estas condiciones se rigen por la ley española y no limitan los derechos que tengas como consumidor. Si tienes dudas,
        escríbenos a <a href={`mailto:${CONTACT_INFO.email}`}>{CONTACT_INFO.email}</a>.
      </p>
    </LegalLayout>
  );
}
