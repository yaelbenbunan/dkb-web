import s from "./proceso.module.css";

/**
 * Los personajes del proceso de /web-gratis, en SVG y de frente. Decorativos:
 * su contenedor lleva aria-hidden. Se mueven desde proceso.module.css.
 */

const TRAZO = { stroke: "#0f172a", strokeWidth: 5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Dos patas con zapatillas que corren. */
export function Patas({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 46" className={className} fill="none">
      {[32, 68].map((x) => (
        <g key={x} className={s.pata}>
          <path d={`M${x} 0V30`} stroke="#fff" strokeWidth="7" strokeLinecap="round" />
          <path d={`M${x - 6} 30h12c9 0 15 4 15 11H${x - 8}z`} fill="#fff" {...TRAZO} strokeWidth="3" />
        </g>
      ))}
    </svg>
  );
}

/** La idea: una bombilla contenta que llega corriendo. */
export function Idea() {
  return (
    <svg viewBox="0 0 120 158" fill="none">
      <g className={s.pata}>
        <path d="M48 116v26" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        <path d="M43 141h11c8 0 12 4 12 10H41z" fill="#8cc4ff" {...TRAZO} strokeWidth="3" />
      </g>
      <g className={s.pata}>
        <path d="M71 116v26" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        <path d="M66 141h11c8 0 12 4 12 10H64z" fill="#8cc4ff" {...TRAZO} strokeWidth="3" />
      </g>
      <path className={s.brazo} d="M22 74L4 52" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path className={s.brazo} d="M98 74l18-22" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path d="M60 5a45 45 0 0 0-27 81c6 5 8 9 8 15h38c0-6 2-10 8-15A45 45 0 0 0 60 5z" fill="#fff" {...TRAZO} />
      <path d="M42 102h36v8a9 9 0 0 1-9 9H51a9 9 0 0 1-9-9z" fill="#8cc4ff" {...TRAZO} />
      <circle cx="44" cy="46" r="7" fill="#0f172a" />
      <circle cx="76" cy="46" r="7" fill="#0f172a" />
      <circle cx="46.500" cy="43.500" r="2.400" fill="#fff" />
      <circle cx="78.500" cy="43.500" r="2.400" fill="#fff" />
      <path d="M43 60c5 16 29 16 34 0z" fill="#057cf6" {...TRAZO} strokeWidth="4" />
    </svg>
  );
}

/** La máquina de webs. Los ojos siguen al ratón con --ox y --oy. */
export function Maquina() {
  return (
    <svg viewBox="0 0 300 380" fill="none">
      {[
        [26, 246],
        [274, 246],
      ].map(([x, y]) => (
        <g key={x} className={s.engranaje}>
          <circle cx={x} cy={y} r="24" stroke="#8cc4ff" strokeWidth="14" strokeDasharray="10.800 8.050" />
          <circle cx={x} cy={y} r="18" fill="#cfe6ff" {...TRAZO} strokeWidth="4" />
        </g>
      ))}
      {/* Chimenea y antena */}
      <path d="M206 82V34h40v48z" fill="#8cc4ff" {...TRAZO} />
      <path d="M198 24h56v16h-56z" fill="#fff" {...TRAZO} />
      <path d="M88 80V42" {...TRAZO} strokeWidth="7" stroke="#8cc4ff" />
      <circle className={s.luz} cx="88" cy="30" r="15" fill="#fff" {...TRAZO} />

      <path className={s.brazoIzq} d="M38 206C6 198-2 166 14 144" stroke="#8cc4ff" strokeWidth="13" strokeLinecap="round" />
      <path className={s.brazoDer} d="M262 206c32-8 40-40 24-62" stroke="#8cc4ff" strokeWidth="13" strokeLinecap="round" />

      <path d="M76 340h46v30H66v-8c0-10 4-18 10-22zM178 340h46c6 4 10 12 10 22v8h-56z" fill="#0f172a" stroke="#8cc4ff" strokeWidth="4" />
      <rect x="36" y="76" width="228" height="272" rx="56" fill="#057cf6" {...TRAZO} strokeWidth="6" />
      <path d="M56 138c0-26 18-44 44-44h58" stroke="#fff" strokeOpacity="0.550" strokeWidth="9" strokeLinecap="round" />

      <g data-ojos className={s.ojos}>
        <circle cx="107" cy="150" r="35" fill="#fff" {...TRAZO} />
        <circle cx="193" cy="150" r="35" fill="#fff" {...TRAZO} />
        <g className={s.pupilas}>
          <circle cx="107" cy="150" r="15" fill="#0f172a" />
          <circle cx="193" cy="150" r="15" fill="#0f172a" />
          <circle cx="112" cy="144" r="5" fill="#fff" />
          <circle cx="198" cy="144" r="5" fill="#fff" />
        </g>
      </g>
      {/* Ojos contentos, para el final */}
      <g className={s.ojosFelices}>
        <path d="M78 160c8-34 50-34 58 0M164 160c8-34 50-34 58 0" stroke="#fff" strokeWidth="13" strokeLinecap="round" />
      </g>
      <circle cx="68" cy="208" r="13" fill="#8cc4ff" />
      <circle cx="232" cy="208" r="13" fill="#8cc4ff" />

      <g className={s.boca}>
        <path d="M92 204h116c6 0 9 4 8 10-5 32-30 48-66 48s-61-16-66-48c-1-6 2-10 8-10z" fill="#0f172a" stroke="#0f172a" strokeWidth="5" />
        <path d="M108 206h26v15h-26zM137 206h26v15h-26zM166 206h26v15h-26z" fill="#fff" />
        <path d="M118 250c10-14 54-14 64 0-18 11-46 11-64 0z" fill="#8cc4ff" />
      </g>
    </svg>
  );
}

export function GafasDeSol({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 72" className={className} fill="none">
      <path d="M6 10h188" stroke="#0f172a" strokeWidth="12" strokeLinecap="round" />
      <path d="M14 12h76v22a28 28 0 0 1-28 28H44a30 30 0 0 1-30-30zM110 12h76v20a30 30 0 0 1-30 30h-18a28 28 0 0 1-28-28z" fill="#0f172a" stroke="#fff" strokeWidth="4" />
      <path d="M28 24l18 24M44 22l14 19M124 24l18 24M140 22l14 19" stroke="#8cc4ff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}
