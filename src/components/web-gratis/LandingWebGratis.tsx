import { WEB_GRATIS_CONDICIONES_PATH } from "@/lib/web-gratis-rutas";
import { Carrusel } from "./Carrusel";
import { Cuestionario } from "./Cuestionario";
import { Dudas } from "./Dudas";
import { Proceso } from "./Proceso";
import s from "./landing.module.css";

/** Una web que se monta sola, de frente, en el hueco que deja «tu web». Decorativa. */
function MiniWeb() {
  return (
    <span className={s.mini} aria-hidden>
      <i className={s.miniBarra} />
      <i className={s.miniFoto} />
      <i className={s.miniTitulo} />
      <i className={s.miniTexto} />
      <i className={s.miniBoton} />
      <svg className={s.miniCursor} viewBox="0 0 24 24">
        <path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function LandingWebGratis() {
  return (
    <div className={s.rejilla}>
      <section className={s.hero}>
        <h1 className={s.titular}>
          <span>Hacemos</span>{" "}
          <span className={s.linea}>
            tu web <MiniWeb />
          </span>{" "}
          <span className={s.gratis}>
            <span className={s.letras}>
              gratis<sup>*</sup>
            </span>
          </span>
        </h1>
        <a href={WEB_GRATIS_CONDICIONES_PATH} target="_blank" rel="noopener" className={s.condiciones}>
          *Ver condiciones
        </a>
      </section>

      <aside className={s.lateral} aria-label="Cuestionario">
        <Cuestionario />
      </aside>

      <div className={s.resto}>
        <section aria-labelledby="titulo-webs">
          <h2 id="titulo-webs" className="sr-only">
            Webs que hemos hecho
          </h2>
          <Carrusel />
          <p className={s.pie}>Webs reales que hemos hecho.</p>
        </section>

        {/* Solo decora: repite el titular. */}
        <div className={s.banda} aria-hidden>
          <div className={s.bandaTexto}>
            {[0, 1].map((vuelta) => (
              <span key={vuelta}>
                {[0, 1, 2].map((n) => (
                  <span key={n}>
                    Tu web <b>gratis*</b>
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>

        <Proceso />

        <Dudas />

        <footer className={s.legal}>
          <p className={s.nota}>
            *Te diseñamos gratis la propuesta de tu página principal y te la enseñamos. Hacer la web completa tiene coste: te pasamos
            presupuesto y tú decides.
          </p>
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
