"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { aceptRequisito, CAMPOS_REQUISITOS, validarArchivoRequisitos, type CampoRequisito } from "@/lib/requisitos-web";
import { enviarRequisitosAction, pedirSubidaRequisitosAction } from "@/lib/requisitos-web-action";
import { subirConUrlFirmada } from "@/lib/subida-firmada";

type ItemArchivo = {
  clave: string;
  campo: CampoRequisito;
  nombre: string;
  ruta?: string;
  estado: "subiendo" | "listo" | "error";
  progreso: number;
  error?: string;
};

const claseCampo =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-[#0b3ae7] focus:outline-none focus:ring-2 focus:ring-[#0b3ae7]/30";
const claseEtiqueta = "block text-base font-semibold text-slate-900";

function Obligatorio() {
  return (
    <>
      <span className="text-[#0b3ae7]" aria-hidden>
        {" "}
        *
      </span>
      <span className="sr-only"> (obligatorio)</span>
    </>
  );
}

/**
 * El formulario corto de «Tu web gratis». Los archivos suben al momento de
 * elegirlos (URL firmada, directo al bucket privado); al enviar solo viajan los
 * textos y las rutas. Todo lo comprueba otra vez el servidor.
 */
export function FormularioWebGratis() {
  // Se fijan al montar: el uuid del envío agrupa sus archivos en el bucket, y
  // la hora de carga sirve para descartar los envíos instantáneos de los bots.
  const envioId = useRef("");
  const cargado = useRef(0);
  useEffect(() => {
    envioId.current = crypto.randomUUID();
    cargado.current = Date.now();
  }, []);

  const [archivos, setArchivos] = useState<ItemArchivo[]>([]);
  const [error, setError] = useState<{ texto: string; campo?: string } | null>(null);
  const [listo, setListo] = useState(false);
  const [enviando, empezar] = useTransition();

  const subiendo = archivos.some((a) => a.estado === "subiendo");
  const cuantos = (campo: CampoRequisito) => archivos.filter((a) => a.campo === campo && a.estado !== "error").length;

  function actualizar(clave: string, cambio: Partial<ItemArchivo>) {
    setArchivos((lista) => lista.map((a) => (a.clave === clave ? { ...a, ...cambio } : a)));
  }

  async function subirUno(campo: CampoRequisito, archivo: File) {
    const clave = crypto.randomUUID();
    const v = validarArchivoRequisitos(campo, archivo.name, archivo.size, archivo.type);
    if (!v.ok) {
      setArchivos((l) => [...l, { clave, campo, nombre: archivo.name, estado: "error", progreso: 0, error: v.error }]);
      return;
    }
    setArchivos((l) => [...l, { clave, campo, nombre: archivo.name, estado: "subiendo", progreso: 0 }]);
    try {
      const firmada = await pedirSubidaRequisitosAction(envioId.current, { campo, nombre: archivo.name, tamano: archivo.size, tipo: archivo.type });
      if (!firmada.ok) return actualizar(clave, { estado: "error", error: firmada.error });
      await subirConUrlFirmada(firmada.url, archivo, (pct) => actualizar(clave, { progreso: pct }));
      actualizar(clave, { estado: "listo", progreso: 100, ruta: firmada.ruta });
    } catch {
      actualizar(clave, { estado: "error", error: "No se ha podido subir. Quítalo y vuelve a probar." });
    }
  }

  function elegir(campo: CampoRequisito, lista: FileList | null, input: HTMLInputElement) {
    const elegidos = Array.from(lista ?? []);
    input.value = "";
    const hueco = CAMPOS_REQUISITOS[campo].maxArchivos - cuantos(campo);
    if (elegidos.length > hueco) {
      setError({ texto: `${CAMPOS_REQUISITOS[campo].etiqueta}: como mucho ${CAMPOS_REQUISITOS[campo].maxArchivos}.`, campo });
    }
    for (const archivo of elegidos.slice(0, Math.max(0, hueco))) void subirUno(campo, archivo);
  }

  function quitar(clave: string) {
    // Lo ya subido se queda huérfano en el bucket privado: no se enlaza a ningún lead.
    setArchivos((l) => l.filter((a) => a.clave !== clave));
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (subiendo) {
      setError({ texto: "Espera a que terminen de subir los archivos." });
      return;
    }
    const fd = new FormData(e.currentTarget);
    fd.set("envioId", envioId.current);
    fd.set("formLoadedAt", String(cargado.current));
    fd.set("archivos", JSON.stringify(archivos.filter((a) => a.estado === "listo").map(({ campo, ruta, nombre }) => ({ campo, ruta, nombre }))));
    setError(null);
    empezar(async () => {
      const r = await enviarRequisitosAction(fd);
      if (r.ok) {
        setListo(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setError({ texto: r.error, campo: r.campo });
      }
    });
  }

  if (listo) {
    return (
      <div role="status" className="mt-8 rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
        <p className="text-4xl" aria-hidden>
          🎨
        </p>
        <h2 className="mt-3 text-2xl font-extrabold text-slate-900">¡Listo!</h2>
        <p className="mt-2 text-lg leading-relaxed text-slate-700">En 48-72 h laborables te enviamos el diseño por WhatsApp.</p>
      </div>
    );
  }

  const errorDe = (campo: string) =>
    error?.campo === campo ? (
      <p id={`error-${campo}`} className="mt-1.5 text-sm font-semibold text-[#b42318]">
        {error.texto}
      </p>
    ) : null;

  return (
    <form onSubmit={enviar} noValidate className="mt-8 space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div>
        <label htmlFor="negocio" className={claseEtiqueta}>
          ¿Cómo se llama tu negocio o proyecto y de qué trata?
          <Obligatorio />
        </label>
        <textarea
          id="negocio"
          name="negocio"
          required
          rows={3}
          maxLength={400}
          placeholder="Por ejemplo: Peluquería Lola, en Getafe. Cortes, color y peinados de novia."
          className={claseCampo}
          aria-invalid={error?.campo === "negocio" || undefined}
          aria-describedby={error?.campo === "negocio" ? "error-negocio" : undefined}
        />
        {errorDe("negocio")}
      </div>

      <div>
        <label htmlFor="servicios" className={claseEtiqueta}>
          Tus 3 servicios o productos principales
          <Obligatorio />
        </label>
        <textarea
          id="servicios"
          name="servicios"
          required
          rows={3}
          maxLength={600}
          placeholder="Por ejemplo: cortes, mechas y recogidos."
          className={claseCampo}
          aria-invalid={error?.campo === "servicios" || undefined}
          aria-describedby={error?.campo === "servicios" ? "error-servicios" : undefined}
        />
        {errorDe("servicios")}
      </div>

      <SelectorArchivos campo="logo" titulo="Tu logo (si tienes)" ayuda="Una imagen, SVG o PDF." archivos={archivos} alElegir={elegir} alQuitar={quitar} lleno={cuantos("logo") >= 1} />
      <SelectorArchivos campo="fotos" titulo="2 o 3 fotos de tu negocio (si tienes)" ayuda="Del local, tus productos o tu trabajo. Hasta 5." archivos={archivos} alElegir={elegir} alQuitar={quitar} lleno={cuantos("fotos") >= 5} />
      {errorDe("logo")}
      {errorDe("fotos")}

      <div>
        <label htmlFor="telefono" className={claseEtiqueta}>
          Tu WhatsApp
          <Obligatorio />
        </label>
        <p className="mt-0.5 text-sm text-slate-600">El mismo número con el que nos has escrito.</p>
        <input
          id="telefono"
          name="telefono"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="612 345 678"
          className={claseCampo}
          aria-invalid={error?.campo === "telefono" || undefined}
          aria-describedby={error?.campo === "telefono" ? "error-telefono" : undefined}
        />
        {errorDe("telefono")}
      </div>

      {/* Trampa para bots: fuera de la vista pero no con display:none, y sin foco de teclado. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          No rellenar
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div>
        <label className="flex items-start gap-3 text-base text-slate-800">
          <input type="checkbox" name="privacidad" required className="mt-1 h-5 w-5 shrink-0 accent-[#0b3ae7]" />
          <span>
            He leído y acepto la{" "}
            <a href="/privacidad" target="_blank" rel="noopener" className="font-semibold text-[#0b3ae7] underline underline-offset-4">
              política de privacidad
            </a>
            .
            <Obligatorio />
          </span>
        </label>
        {errorDe("privacidad")}
      </div>

      {error && !error.campo && (
        <p role="alert" className="text-base font-semibold text-[#b42318]">
          {error.texto}
        </p>
      )}
      {error?.campo && <p role="alert" className="sr-only">{error.texto}</p>}

      <button
        type="submit"
        disabled={enviando || subiendo}
        className="w-full rounded-xl bg-[#0b3ae7] px-6 py-4 text-lg font-extrabold text-white transition-opacity hover:bg-[#0930c4] disabled:opacity-60"
      >
        {enviando ? "Enviando…" : subiendo ? "Subiendo archivos…" : "Enviar"}
      </button>
    </form>
  );
}

function SelectorArchivos({
  campo,
  titulo,
  ayuda,
  archivos,
  alElegir,
  alQuitar,
  lleno,
}: {
  campo: CampoRequisito;
  titulo: string;
  ayuda: string;
  archivos: ItemArchivo[];
  alElegir: (campo: CampoRequisito, lista: FileList | null, input: HTMLInputElement) => void;
  alQuitar: (clave: string) => void;
  lleno: boolean;
}) {
  const id = `archivo-${campo}`;
  const propios = archivos.filter((a) => a.campo === campo);
  return (
    <div>
      <p className={claseEtiqueta}>{titulo}</p>
      <p className="mt-0.5 text-sm text-slate-600">{ayuda}</p>
      {!lleno && (
        <label
          htmlFor={id}
          className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-[#0b3ae7]/50 bg-[#f4f7fc] px-4 py-3 text-base font-semibold text-[#0b3ae7] focus-within:ring-2 focus-within:ring-[#0b3ae7]/40"
        >
          <span aria-hidden>＋</span> {propios.length ? "Añadir otra" : "Elegir archivo"}
          <input
            id={id}
            type="file"
            accept={aceptRequisito(campo)}
            multiple={CAMPOS_REQUISITOS[campo].maxArchivos > 1}
            className="sr-only"
            onChange={(e) => alElegir(campo, e.currentTarget.files, e.currentTarget)}
          />
        </label>
      )}
      {propios.length > 0 && (
        <ul className="mt-2 space-y-2">
          {propios.map((a) => (
            <li key={a.clave} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{a.nombre}</span>
                {a.estado === "subiendo" && <span className="text-slate-600">Subiendo… {a.progreso}%</span>}
                {a.estado === "listo" && <span className="text-emerald-700">Subido</span>}
                {a.estado === "error" && <span className="font-semibold text-[#b42318]">{a.error}</span>}
              </span>
              <button type="button" onClick={() => alQuitar(a.clave)} className="shrink-0 rounded-md px-2 py-1 font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900">
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
