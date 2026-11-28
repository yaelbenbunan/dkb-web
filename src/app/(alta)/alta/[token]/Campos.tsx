"use client";

import type { CampoAlta } from "@/lib/altas/preguntas";

/**
 * Los controles de cada pregunta del alta (menos los de archivos), compartidos
 * por el formulario público del cliente y el editor del equipo en la ficha.
 * Sin estado: el valor llega por props y cada cambio sale por `poner`.
 */

const MAX_COMPETIDORES = 5;

export const claseCampo =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#0b3ae7] focus:outline-none focus:ring-2 focus:ring-[#0b3ae7]/30";

export function Etiqueta({ campo, htmlFor }: { campo: CampoAlta; htmlFor?: string }) {
  const contenido = (
    <>
      {campo.etiqueta}
      {campo.obligatorio && (
        <span className="text-[#0b3ae7]" aria-hidden>
          {" "}
          *
        </span>
      )}
      {campo.obligatorio && <span className="sr-only"> (obligatorio)</span>}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className="block text-base font-semibold text-slate-900">
      {contenido}
    </label>
  ) : (
    <legend className="block text-base font-semibold text-slate-900">{contenido}</legend>
  );
}

export function Ayuda({ campo }: { campo: CampoAlta }) {
  return campo.ayuda ? (
    <p id={`${campo.id}-ayuda`} className="mt-1 text-sm text-slate-600">
      {campo.ayuda}
    </p>
  ) : null;
}

/** Control de una pregunta que no es de archivos. Para `archivos`, null. */
export function CampoControl({ campo, valor, poner }: { campo: CampoAlta; valor: unknown; poner: (id: string, valor: unknown) => void }) {
  const id = `campo-${campo.id}`;
  const describedBy = campo.ayuda ? `${campo.id}-ayuda` : undefined;
  switch (campo.tipo) {
    case "texto":
    case "email":
    case "telefono":
    case "url":
      return (
        <div id={id}>
          <Etiqueta campo={campo} htmlFor={`${id}-input`} />
          <Ayuda campo={campo} />
          <input
            id={`${id}-input`}
            type={campo.tipo === "texto" ? "text" : campo.tipo === "telefono" ? "tel" : campo.tipo}
            inputMode={campo.tipo === "url" ? "url" : undefined}
            value={typeof valor === "string" ? valor : ""}
            onChange={(e) => poner(campo.id, e.target.value)}
            maxLength={campo.tipo === "url" ? 500 : (campo.max ?? 200)}
            placeholder={campo.placeholder}
            aria-describedby={describedBy}
            aria-required={campo.obligatorio || undefined}
            autoComplete={campo.tipo === "email" ? "email" : campo.tipo === "telefono" ? "tel" : "off"}
            className={claseCampo}
          />
        </div>
      );
    case "textoLargo":
      return (
        <div id={id}>
          <Etiqueta campo={campo} htmlFor={`${id}-input`} />
          <Ayuda campo={campo} />
          <textarea
            id={`${id}-input`}
            rows={4}
            value={typeof valor === "string" ? valor : ""}
            onChange={(e) => poner(campo.id, e.target.value)}
            maxLength={campo.max ?? 4000}
            placeholder={campo.placeholder}
            aria-describedby={describedBy}
            aria-required={campo.obligatorio || undefined}
            className={claseCampo}
          />
        </div>
      );
    case "opcion":
    case "siNo": {
      const opciones = campo.tipo === "siNo" ? [{ valor: true, etiqueta: "Sí" }, { valor: false, etiqueta: "No" }] : (campo.opciones ?? []);
      return (
        <fieldset id={id} aria-describedby={describedBy}>
          <Etiqueta campo={campo} />
          <Ayuda campo={campo} />
          <div className={`mt-2 flex gap-2 ${campo.tipo === "siNo" ? "flex-row" : "flex-col sm:flex-row sm:flex-wrap"}`}>
            {opciones.map((o) => {
              const marcada = valor === o.valor;
              return (
                <label
                  key={String(o.valor)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-base ${
                    marcada ? "border-[#0b3ae7] bg-[#0b3ae7]/5 font-semibold text-slate-900" : "border-slate-300 bg-white text-slate-800"
                  }`}
                >
                  <input
                    type="radio"
                    name={campo.id}
                    checked={marcada}
                    onChange={() => poner(campo.id, o.valor)}
                    className="h-4 w-4 accent-[#0b3ae7]"
                  />
                  {o.etiqueta}
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    }
    case "casillas": {
      const marcadas = Array.isArray(valor) ? (valor as string[]) : [];
      return (
        <fieldset id={id} aria-describedby={describedBy}>
          <Etiqueta campo={campo} />
          <Ayuda campo={campo} />
          <p className="mt-1 text-sm text-slate-600">Puedes marcar varias.</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {(campo.opciones ?? []).map((o) => {
              const marcada = marcadas.includes(o.valor);
              return (
                <label
                  key={o.valor}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-base ${
                    marcada ? "border-[#0b3ae7] bg-[#0b3ae7]/5 font-semibold text-slate-900" : "border-slate-300 bg-white text-slate-800"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    onChange={(e) => poner(campo.id, e.target.checked ? [...marcadas, o.valor] : marcadas.filter((m) => m !== o.valor))}
                    className="h-4 w-4 accent-[#0b3ae7]"
                  />
                  {o.etiqueta}
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    }
    case "consentimiento":
      return (
        <div id={id}>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-300 bg-white p-4">
            <input
              type="checkbox"
              checked={valor === true}
              onChange={(e) => poner(campo.id, e.target.checked)}
              aria-required={campo.obligatorio || undefined}
              className="mt-1 h-4 w-4 shrink-0 accent-[#0b3ae7]"
            />
            <span className="text-base text-slate-900">
              {campo.etiqueta}
              {campo.obligatorio && (
                <span className="text-[#0b3ae7]" aria-hidden>
                  {" "}
                  *
                </span>
              )}
            </span>
          </label>
        </div>
      );
    case "competencia": {
      const filas = Array.isArray(valor) ? (valor as { nombre?: string; web?: string }[]) : [];
      const visibles = Array.from({ length: MAX_COMPETIDORES }, (_, i) => filas[i] ?? { nombre: "", web: "" });
      const cambiar = (i: number, clave: "nombre" | "web", texto: string) =>
        poner(
          campo.id,
          visibles.map((f, j) => (j === i ? { ...f, [clave]: texto } : f)),
        );
      return (
        <fieldset id={id} aria-describedby={describedBy}>
          <Etiqueta campo={campo} />
          <Ayuda campo={campo} />
          <div className="mt-2 space-y-2">
            {visibles.map((f, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-2">
                <input
                  aria-label={`Competidor ${i + 1}: nombre`}
                  placeholder={`Competidor ${i + 1}`}
                  value={f.nombre ?? ""}
                  maxLength={120}
                  onChange={(e) => cambiar(i, "nombre", e.target.value)}
                  className={`${claseCampo} mt-0`}
                />
                <input
                  aria-label={`Competidor ${i + 1}: web`}
                  placeholder="Web"
                  inputMode="url"
                  value={f.web ?? ""}
                  maxLength={500}
                  onChange={(e) => cambiar(i, "web", e.target.value)}
                  className={`${claseCampo} mt-0`}
                />
              </div>
            ))}
          </div>
        </fieldset>
      );
    }
    default:
      return null;
  }
}
