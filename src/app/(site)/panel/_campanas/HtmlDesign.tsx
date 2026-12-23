"use client";

import { useMemo, useRef, useState } from "react";
import { analizarHtmlCampana, decodificarHtml, MARCA_BAJA, MAX_HTML_CAMPANA } from "@/lib/campaign-html";

const DEMASIADO_LARGO = `El HTML es demasiado largo (máximo ${MAX_HTML_CAMPANA / 1000} KB). Suele pasar con imágenes metidas dentro del código: súbelas a internet y pon su dirección.`;

/** El correo entero como código: se sube un archivo .html o se pega, y se
 *  retoca aquí mismo con la vista previa al lado. */
export function HtmlDesign({ html, onChange }: { html: string; onChange: (html: string) => void }) {
  // El texto vive aquí mientras se edita: al guardar, el servidor devuelve la
  // campaña limpia y, si el campo la siguiera, movería el cursor a media línea.
  const [texto, setTexto] = useState(html);
  const [error, setError] = useState<string | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  const alElegir = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = ""; // para poder subir el mismo otra vez
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      setError("Ese archivo no es un HTML. Tiene que acabar en .html o .htm.");
      return;
    }
    // Un archivo así de grande no cabe de ninguna manera: ni se lee.
    if (file.size > MAX_HTML_CAMPANA * 4) {
      setError(DEMASIADO_LARGO);
      return;
    }
    if (texto.trim() && !window.confirm("Se cambiará el HTML que hay ahora por el del archivo. ¿Seguir?")) return;
    try {
      if (cambiar(decodificarHtml(await file.arrayBuffer()))) setArchivo(file.name);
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
        <span style={{ fontSize: 13, color: "#64748b" }}>{archivo ? `Cargado: ${archivo}` : "o pega el código aquí abajo"}</span>
      </div>

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, color: "#b91c1c" }}>
          {error}
        </p>
      )}

      <textarea
        aria-label="Código HTML del correo"
        value={texto}
        onChange={(e) => cambiar(e.target.value)}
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
