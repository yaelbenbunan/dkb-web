"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { validarArchivoFicha, type CarpetaFicha } from "@/lib/ventas/archivos-ficha";
import { confirmarArchivoFichaAction, pedirSubidaFichaAction } from "../../../acciones-fichas";
import { campo, etiqueta } from "../../../_componentes/estilos";

/** Sube un archivo con la URL firmada (multipart, como supabase-js), con XHR
 *  para enseñar el progreso. Mismo patrón que el formulario del alta. */
function subir(url: string, archivo: File, alProgresar: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const cuerpo = new FormData();
    cuerpo.append("cacheControl", "3600");
    cuerpo.append("", archivo);
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) alProgresar(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("red"));
    xhr.send(cuerpo);
  });
}

interface Item {
  clave: number;
  nombre: string;
  estado: "subiendo" | "listo" | "error";
  progreso: number;
  texto?: string;
}

/**
 * Elegir carpeta + archivo(s) + «Es el presupuesto» (un solo PDF). Cada
 * archivo: el servidor firma la ruta, el navegador sube directo al bucket y el
 * servidor lo registra tras comprobar que está.
 */
export function SubirArchivos({ marcaId, carpetas }: { marcaId: string; carpetas: { clave: CarpetaFicha; texto: string }[] }) {
  const router = useRouter();
  const [carpeta, setCarpeta] = useState<CarpetaFicha>(carpetas[0]?.clave ?? "admin");
  const [presupuesto, setPresupuesto] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const contador = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const subiendo = items.some((i) => i.estado === "subiendo");

  const actualizar = (clave: number, cambios: Partial<Item>) => setItems((l) => l.map((i) => (i.clave === clave ? { ...i, ...cambios } : i)));

  async function anadir(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    const archivos = Array.from(lista);
    let alguno = false;
    for (const archivo of archivos) {
      const clave = contador.current++;
      setItems((l) => [...l, { clave, nombre: archivo.name, estado: "subiendo", progreso: 0 }]);
      const v = validarArchivoFicha(archivo.name, archivo.size, archivo.type, { presupuesto });
      if (!v.ok) {
        actualizar(clave, { estado: "error", texto: v.error });
        continue;
      }
      try {
        const firmada = await pedirSubidaFichaAction(marcaId, { carpeta, nombre: archivo.name, tamano: archivo.size, tipo: archivo.type, presupuesto });
        if (!firmada.ok) {
          actualizar(clave, { estado: "error", texto: firmada.error });
          continue;
        }
        await subir(firmada.url, archivo, (progreso) => actualizar(clave, { progreso }));
        const r = await confirmarArchivoFichaAction(marcaId, { carpeta, ruta: firmada.ruta, nombre: archivo.name, presupuesto });
        if (r.ok) {
          alguno = true;
          actualizar(clave, { estado: "listo", progreso: 100, texto: r.mensaje });
        } else {
          actualizar(clave, { estado: "error", texto: r.error });
        }
      } catch {
        actualizar(clave, { estado: "error", texto: "No se pudo subir. Comprueba la conexión y vuelve a intentarlo." });
      }
    }
    if (input.current) input.current.value = "";
    if (alguno) {
      setPresupuesto(false);
      router.refresh();
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={etiqueta}>
          Carpeta
          <select value={carpeta} onChange={(e) => setCarpeta(e.target.value as CarpetaFicha)} disabled={subiendo} style={campo}>
            {carpetas.map((c) => (
              <option key={c.clave} value={c.clave}>
                {c.texto}
              </option>
            ))}
          </select>
        </label>
        <label style={etiqueta}>
          Archivo{presupuesto ? " (PDF)" : "s"}
          <input
            ref={input}
            type="file"
            multiple={!presupuesto}
            accept={presupuesto ? ".pdf,application/pdf" : undefined}
            disabled={subiendo}
            onChange={(e) => void anadir(e.target.files)}
            style={{ fontSize: 14 }}
          />
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, color: "#334155" }}>
          <input type="checkbox" checked={presupuesto} onChange={(e) => setPresupuesto(e.target.checked)} disabled={subiendo} />
          Es el presupuesto (solo PDF)
        </label>
      </div>
      <p style={{ margin: 0, fontSize: 12, color: "#64748b" }}>Cualquier formato, hasta 50 MB por archivo.</p>
      {items.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
          {items.map((i) => (
            <li key={i.clave} role="status" style={{ color: i.estado === "error" ? "#b91c1c" : i.estado === "listo" ? "#16a34a" : "#475569" }}>
              {i.estado === "subiendo" ? `Subiendo «${i.nombre}»… ${i.progreso}%` : i.estado === "error" ? `«${i.nombre}»: ${i.texto ?? "error"}` : (i.texto ?? `«${i.nombre}» subido.`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
