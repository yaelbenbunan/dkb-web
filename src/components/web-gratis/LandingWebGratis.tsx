import Image from "next/image";
import { WEB_GRATIS_CONDICIONES_PATH } from "@/lib/web-gratis-rutas";
import { Cuestionario } from "./Cuestionario";
import s from "./landing.module.css";

/** Portadas de webs nuestras, las mismas que se enseñan en Casos de éxito. */
const WEBS = [
  { nombre: "Conpakser", src: "/img/casos/conpakser/desarrollo-web/01-desktop.webp" },
  { nombre: "Suites Alicante Plaza", src: "/img/casos/suites-alicante-plaza/desarrollo-web/01-desktop.webp" },
  { nombre: "Glantech", src: "/img/casos/glantech/desarrollo-web/01-desktop.webp" },
  { nombre: "Tectónica Design", src: "/img/casos/tectonica-design/desarrollo-web/01-desktop.webp" },
  { nombre: "Phoenix Dental", src: "/img/casos/phoenix-dental/desarrollo-web/01-desktop.webp" },
] as const;

const PASOS = [
  { titulo: "Nos cuentas", texto: "Respondes al cuestionario." },
  { titulo: "Te la enseñamos", texto: "Tu propuesta, en 48-72 h laborables." },
  { titulo: "Tú decides", texto: "Si te gusta, te pasamos presupuesto." },
] as const;

export function LandingWebGratis() {
  return (
    <div className={s.rejilla}>
      <section className={s.hero}>
        <h1 className={s.titular}>
          <span>Hacemos</span> <span>tu web</span>{" "}
          <span className={s.gratis}>
            gratis<sup>*</sup>
          </span>
        </h1>
        <p className={s.bajada}>
          *Te diseñamos gratis la <strong>propuesta de tu página principal</strong> y te la enseñamos. Hacer la web completa{" "}
          <strong>tiene coste</strong>: te pasamos presupuesto y tú decides.
        </p>
      </section>

      <aside className={s.lateral} aria-label="Cuestionario">
        <Cuestionario />
      </aside>

      <div className={s.resto}>
        <section aria-labelledby="titulo-webs">
          <h2 id="titulo-webs" className="sr-only">
            Webs que hemos hecho
          </h2>
          <div className={s.carril}>
            <div className={s.cinta}>
              {[0, 1].map((vuelta) => (
                <ul key={vuelta} className={s.webs} aria-hidden={vuelta === 1 || undefined}>
                  {WEBS.map((w, i) => (
                    <li key={w.nombre} className={s.navegador}>
                      <div className={s.barra} aria-hidden>
                        <i />
                        <i />
                        <i />
                      </div>
                      <div className={s.pantalla}>
                        <Image src={w.src} alt={vuelta === 0 ? `Web de ${w.nombre}` : ""} fill sizes="(min-width: 1024px) 520px, 80vw" className="object-cover object-top" priority={vuelta === 0 && i === 0} />
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
          <p className={s.pie}>Webs reales que hemos hecho.</p>
        </section>

        <section className={s.seccion} aria-labelledby="titulo-pasos">
          <h2 id="titulo-pasos" className={s.grande}>
            Así de fácil
          </h2>
          <ol className={s.pasos}>
            {PASOS.map((p, i) => (
              <li key={p.titulo}>
                <span className={s.numero} aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <h3>{p.titulo}</h3>
                  <p>{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className={s.seccion} aria-labelledby="titulo-claro">
          <h2 id="titulo-claro" className={s.grande}>
            Las cosas claras
          </h2>
          <div className={s.claro}>
            <div className={s.blanco}>
              <h3>Gratis</h3>
              <p>La propuesta de diseño de tu página principal. Te la enseñamos sin compromiso.</p>
            </div>
            <div className={s.marino}>
              <h3>Con presupuesto</h3>
              <p>Hacer y publicar la web completa. No empezamos hasta que aceptes el precio.</p>
            </div>
          </div>
        </section>

        <footer className={s.legal}>
          <p>© {new Date().getFullYear()} Dinkbit Marketing S.L.</p>
          <nav aria-label="Información legal">
            {[
              [WEB_GRATIS_CONDICIONES_PATH, "Condiciones"],
              ["/aviso-legal", "Aviso legal"],
              ["/privacidad", "Privacidad"],
              ["/cookies", "Cookies"],
            ].map(([href, texto]) => (
              <a key={href} href={href} target="_blank" rel="noopener">
                {texto}
              </a>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}
