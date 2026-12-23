"use client";

import { useMemo, useRef, useState } from "react";
import {
  analizarHtmlCampana,
  archivoDeIncrustada,
  decodificarHtml,
  imagenesIncrustadas,
  imagenesLocales,
  MARCA_BAJA,
  MAX_HTML_CAMPANA,
  ponerImagenesLocales,
} from "@/lib/campaign-html";
import { useAccionesCampana } from "./AccionesCampana";

const DEMASIADO_LARGO = `El HTML es demasiado largo (máximo ${MAX_HTML_CAMPANA / 1000} KB). Suele pasar con imágenes metidas dentro del código.`;

/** Un diseño con las imágenes dentro pesa mucho más que el que se guarda. */
const MAX_ARCHIVO = 25 * 1024 * 1024;
/** Lo que cabe en una subida al servidor. */
const MAX_IMAGEN = 4 * 1024 * 1024;

/** El correo entero como código: se sube un archivo .html o se pega, y se
 *  retoca aquí mismo con la vista previa al lado. */
export function HtmlDesign({ campaignId, html, onChange }: { campaignId: string; html: string; onChange: (html: string) => void }) {
  // El texto vive aquí mientras se edita: al guardar, el servidor devuelve la
  // campaña limpia y, si el campo la siguiera, movería el cursor a media línea.
  const [texto, setTexto] = useState(html);
  const [error, setError] = useState<string | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [subidas, setSubidas] = useState(0);
  const acciones = useAccionesCampana();
  const inputRef = useRef<HTMLInputElement>(null);
  const imagenesRef = useRef<HTMLInputElement>(null);
  const incrustadas = useMemo(() => imagenesIncrustadas(texto).length, [texto]);
  const locales = useMemo(() => imagenesLocales(texto), [texto]);

  const cambiar = (siguiente: string): boolean => {
    setTexto(siguiente);
    if (siguiente.length > MAX_HTML_CAMPANA) {
      setError(`${DEMASIADO_LARGO} Este cambio no se ha guardado.`);
      return false;
    }
    setError(null);
    onChange(siguiente);
    return true;
  };

  /** Sube una imagen; devuelve su dirección o lanza con el motivo. */
  const subir = async (file: File): Promise<string> => {
    if (file.size > MAX_IMAGEN) throw new Error("pesa más de 4 MB; hazla más pequeña");
    const fd = new FormData();
    fd.append("campaignId", campaignId);
    fd.append("file", file);
    const res = await acciones.subirImagen(fd);
    if (!res.ok || !res.url) throw new Error(res.error || "no se pudo subir");
    return res.url;
  };

  /** Va subiendo de una en una; las que fallan no paran a las demás. */
  const subirVarias = async <T,>(lista: T[], una: (item: T, n: number) => Promise<void>) => {
    const fallos: string[] = [];
    for (const [i, item] of lista.entries()) {
      setSubiendo(`Subiendo imagen ${i + 1} de ${lista.length}…`);
      try {
        await una(item, i + 1);
      } catch (e) {
        fallos.push(e instanceof Error ? e.message : "no se pudo subir");
      }
    }
    setSubiendo(null);
    setSubidas(lista.length - fallos.length);
    return fallos;
  };

  /** Saca las imágenes metidas en el código, las sube y deja su dirección. */
  const sacarIncrustadas = async (origen: string): Promise<boolean> => {
    setTexto(origen);
    setError(null);
    let siguiente = origen;
    const fallos = await subirVarias(imagenesIncrustadas(origen), async (data, n) => {
      const file = archivoDeIncrustada(data, `imagen-${n}`);
      if (!file) throw new Error(`la imagen ${n} está dañada`);
      if (file.type === "image/svg+xml") throw new Error(`la imagen ${n} es un SVG y los correos no los enseñan; pásala a PNG`);
      const url = await subir(file);
      siguiente = siguiente.replaceAll(data, () => url);
    });
    const guardado = cambiar(siguiente);
    if (guardado && fallos.length > 0) setError(`No se han podido subir ${fallos.length} imágenes: ${fallos.join(". ")}.`);
    return guardado;
  };

  const recibir = (siguiente: string) => (imagenesIncrustadas(siguiente).length > 0 ? sacarIncrustadas(siguiente) : cambiar(siguiente));

  const alElegirImagenes = async (lista: FileList | null) => {
    const files = [...(lista ?? [])];
    if (imagenesRef.current) imagenesRef.current.value = "";
    if (files.length === 0) return;
    const nombre = (f: File) => f.name.normalize("NFC").toLowerCase();
    const usadas = files.filter((f) => locales.includes(nombre(f)));
    if (usadas.length === 0) {
      setError(`Ninguna se llama como las del diseño: ${locales.join(", ")}.`);
      return;
    }
    const urls = new Map<string, string>();
    const fallos = await subirVarias(usadas, async (f) => {
      try {
        urls.set(nombre(f), await subir(f));
      } catch (e) {
        throw new Error(`${f.name}: ${e instanceof Error ? e.message : "no se pudo subir"}`);
      }
    });
    if (cambiar(ponerImagenesLocales(texto, urls)) && fallos.length > 0) setError(`No se han podido subir ${fallos.length} imágenes. ${fallos.join(". ")}.`);
  };

  const alElegir = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = ""; // para poder subir el mismo otra vez
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      setError("Ese archivo no es un HTML. Tiene que acabar en .html o .htm.");
      return;
    }
    // Un archivo así de grande no cabe de ninguna manera: ni se lee.
    if (file.size > MAX_ARCHIVO) {
      setError(DEMASIADO_LARGO);
      return;
    }
    if (texto.trim() && !window.confirm("Se cambiará el HTML que hay ahora por el del archivo. ¿Seguir?")) return;
    try {
      if (await recibir(decodificarHtml(await file.arrayBuffer()))) setArchivo(file.name);
    } catch {
      setError("No se pudo leer el archivo. Vuelve a intentarlo.");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <input
          ref={inputRef}
          type="file"
          accept=".html,.htm,text/html"
          aria-label="Archivo HTML"
          hidden
          onChange={(e) => void alElegir(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={subiendo !== null}
          style={{
            background: "#187bef",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "8px 16px",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Subir archivo .html
        </button>
        <span role="status" style={{ fontSize: 13, color: "#64748b" }}>{subiendo ? subiendo : archivo ? `Cargado: ${archivo}` : "o pega el código aquí abajo"}</span>
      </div>

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, color: "#b91c1c" }}>
          {error}
        </p>
      )}

      {!subiendo && subidas > 0 && (
        <p style={{ margin: 0, fontSize: 13, color: "#15803d" }}>
          {subidas === 1 ? "Imagen subida y puesta en el diseño." : `${subidas} imágenes subidas y puestas en el diseño.`}
        </p>
      )}

      {!subiendo && incrustadas > 0 && (
        <button type="button" onClick={() => void sacarIncrustadas(texto)} style={botonImagenes}>
          Subir las imágenes que van dentro del código ({incrustadas})
        </button>
      )}

      {!subiendo && locales.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button type="button" onClick={() => imagenesRef.current?.click()} style={botonImagenes}>
            Subir las imágenes que faltan ({locales.length})
          </button>
          <span style={{ fontSize: 13, color: "#475569", overflowWrap: "anywhere" }}>Elige estos archivos de tu ordenador: {locales.join(", ")}</span>
        </div>
      )}
      <input
        ref={imagenesRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        aria-label="Imágenes del diseño"
        hidden
        onChange={(e) => void alElegirImagenes(e.target.files)}
      />

      <textarea
        aria-label="Código HTML del correo"
        value={texto}
        readOnly={subiendo !== null}
        onChange={(e) => void recibir(e.target.value)}
        rows={18}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder="<!doctype html>…"
        style={{
          width: "100%",
          padding: "10px 12px",
          border: "1px solid #e2e8f0",
          borderRadius: 8,
          fontSize: 12.5,
          lineHeight: 1.5,
          fontFamily: "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
          color: "#0f172a",
          background: "#f8fafc",
          boxSizing: "border-box",
          resize: "vertical",
          tabSize: 2,
        }}
      />

      <AvisosHtml html={texto} />
    </div>
  );
}

const botonImagenes: React.CSSProperties = {
  alignSelf: "flex-start",
  border: "1px solid #187bef",
  background: "#fff",
  color: "#187bef",
  borderRadius: 8,
  padding: "8px 14px",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};

/** Qué se ha quitado, qué se vería mal y qué pasa con el enlace de baja. En el
 *  paso de enviar solo salen los avisos, que es lo que aún se puede arreglar. */
export function AvisosHtml({ html, soloAvisos = false }: { html: string; soloAvisos?: boolean }) {
  const { quitado, avisos, tieneBaja } = useMemo(() => analizarHtmlCampana(html), [html]);
  if (!html.trim()) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: soloAvisos && avisos.length > 0 ? 16 : 0 }}>
      {avisos.length > 0 && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "10px 12px", fontSize: 13, color: "#92400e" }}>
          <strong>Revisa esto antes de enviar</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18, listStyle: "disc" }}>
            {avisos.map((a) => (
              <li key={a} style={{ overflowWrap: "anywhere" }}>
                {a}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!soloAvisos && quitado.length > 0 && (
        <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>Quitado del correo porque no se puede enviar: {quitado.join(", ")}.</p>
      )}
      {!soloAvisos && (
        <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>
          {tieneBaja ? (
            "El enlace de baja de tu diseño funcionará con cada persona."
          ) : (
            <>
              Añadimos el enlace de baja al final del correo. Si lo quieres en otro sitio, pon <code>{MARCA_BAJA}</code> como dirección de un enlace.
            </>
          )}
        </p>
      )}
    </div>
  );
}
