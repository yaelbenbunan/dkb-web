import Image from "next/image";
import s from "./disenos.module.css";

/**
 * Las webs que salen de la máquina. Cada una con su propia estructura, no la
 * misma con otros colores. Restaurante, moda y clínica son ejemplos, sin nombre
 * de negocio para no parecer clientes; deporte enseña webs reales. Decorativas:
 * su contenedor lleva aria-hidden. Se miden en cqw de la pantalla que las lleva.
 */

const TAMANO = "(min-width: 1024px) 400px, 78vw";
const TERCIO = "(min-width: 1024px) 160px, 32vw";

function Restaurante() {
  return (
    <div className={s.restaurante}>
      <b className={s.rMarca}>Tu marca</b>
      <p className={s.rMenu}>
        <span>Carta</span>
        <span>La casa</span>
        <span>Reservas</span>
      </p>
      <p className={s.rGigante}>
        <span>Qué</span>
        <span>rico</span>
      </p>
      <div className={s.rPlato}>
        <Image src="/img/imagina/restauracion/platos/fusion/47.jpg" alt="" fill sizes={TAMANO} />
      </div>
      <p className={s.rTexto}>
        Del mercado
        <br />a tu mesa.
      </p>
      <p className={s.rReserva}>
        <span>2 personas</span>
        <span>Viernes</span>
        <span>21:00</span>
        <b>Reservar mesa</b>
      </p>
    </div>
  );
}

function Moda() {
  return (
    <div className={s.moda}>
      <div className={s.mFoto1}>
        <Image src="/img/imagina/moda/valor-agregado/foto-3.png" alt="" fill sizes={TAMANO} />
      </div>
      <div className={s.mFoto2}>
        <Image src="/img/imagina/moda/valor-agregado/foto-4.png" alt="" fill sizes={TAMANO} />
      </div>
      <div className={s.mFoto3}>
        <Image src="/img/imagina/moda/valor-agregado/foto-2.png" alt="" fill sizes={TAMANO} />
      </div>
      <p className={s.mCabecera}>
        <span>Tienda</span>
        <b>TU MARCA</b>
        <span>Bolsa (2)</span>
      </p>
      <p className={s.mTitular}>
        La nueva <i>colección</i>
      </p>
      <p className={s.mNumero}>Nº 01</p>
      <p className={s.mBoton}>Comprar el look →</p>
    </div>
  );
}

function Clinica() {
  return (
    <div className={s.clinica}>
      <p className={s.cMenu}>
        <b>♥ Tu marca</b>
        <span>Servicios</span>
        <span>Equipo</span>
        <span>Contacto</span>
      </p>
      <div className={s.cFoto}>
        <Image src="/img/imagina/salud/equipo/1.jpg" alt="" fill sizes={TERCIO} />
      </div>
      <p className={s.cTitular}>Hola, ¿cómo te podemos ayudar?</p>
      <p className={s.cServicios}>
        <span>Revisión</span>
        <span>Consulta</span>
        <span>Seguimiento</span>
      </p>
      <div className={s.cCita}>
        <b>Elige tu hora</b>
        <p>
          <span>10:00</span>
          <span data-elegida>11:30</span>
          <span>12:15</span>
          <span>17:00</span>
        </p>
        <strong>Pedir cita</strong>
      </div>
    </div>
  );
}

function Captura({ src }: { src: string }) {
  return <Image src={src} alt="" fill sizes={TAMANO} className={s.captura} />;
}

export const DISENOS = {
  restaurante: <Restaurante />,
  moda: <Moda />,
  clinica: <Clinica />,
  marina: <Captura src="/img/web-gratis/marina-padel.webp" />,
  castellano: <Captura src="/img/web-gratis/castellano-trainer.webp" />,
} as const;

export type IdDiseno = keyof typeof DISENOS;
