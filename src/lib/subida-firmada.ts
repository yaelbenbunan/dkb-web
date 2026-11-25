/**
 * Subida de un archivo al bucket con la URL firmada que da el servidor
 * (`createSignedUploadUrl`). Lo usan el formulario público del alta y la
 * pestaña Archivos de la ficha. Solo navegador (XMLHttpRequest).
 */

/** Sube un archivo con la URL firmada, como lo hace supabase-js (multipart),
 *  pero con XHR para poder enseñar el progreso de archivos de hasta 50 MB. */
export function subirConUrlFirmada(url: string, archivo: File, alProgresar: (pct: number) => void): Promise<void> {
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
