"use client";

import { useState, type RefObject } from "react";
import { aceptRequisito, CAMPOS_REQUISITOS, validarArchivoRequisitos, type CampoRequisito } from "@/lib/requisitos-web";
import { pedirSubidaRequisitosAction } from "@/lib/requisitos-web-action";
import { subirConUrlFirmada } from "@/lib/subida-firmada";

/**
 * Subida de logo y fotos de los dos formularios de «Tu web gratis»
 * (/tu-web-gratis y /web-gratis): suben al elegirlos, con URL firmada y
 * directos al bucket privado. Al enviar solo viajan las rutas.
 */

type ItemArchivo = {
  clave: string;
  campo: CampoRequisito;
  nombre: string;
  ruta?: string;
  estado: "subiendo" | "listo" | "error";
  progreso: number;
  error?: string;
};

const claseEtiqueta = "block text-base font-semibold text-slate-900";

export function useSubidas(envioId: RefObject<string>, alFallar: (texto: string, campo: CampoRequisito) => void) {
  const [archivos, setArchivos] = useState<ItemArchivo[]>([]);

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
      alFallar(`${CAMPOS_REQUISITOS[campo].etiqueta}: como mucho ${CAMPOS_REQUISITOS[campo].maxArchivos}.`, campo);
    }
    for (const archivo of elegidos.slice(0, Math.max(0, hueco))) void subirUno(campo, archivo);
  }

  function quitar(clave: string) {
    // Lo ya subido se queda huérfano en el bucket privado: no se enlaza a ningún lead.
    setArchivos((l) => l.filter((a) => a.clave !== clave));
  }

  /** Lo que viaja al enviar: solo lo que terminó de subir. */
  function paraEnviar(): string {
    return JSON.stringify(archivos.filter((a) => a.estado === "listo").map(({ campo, ruta, nombre }) => ({ campo, ruta, nombre })));
  }

  return { archivos, subiendo, cuantos, elegir, quitar, paraEnviar };
}

export function SelectorArchivos({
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
          className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-[color:var(--subida,#0b3ae780)] bg-[#f4f7fc] px-4 py-3 text-base font-semibold text-[color:var(--subida,#0b3ae7)] focus-within:ring-2 focus-within:ring-[color:var(--subida,#0b3ae766)]"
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
