import { describe, expect, test } from "vitest";
import {
  BUCKET_REQUISITOS,
  MAX_BYTES_REQUISITO,
  construirRutaRequisitos,
  leerRequisitos,
  notaRequisitos,
  rutaEsDeRequisitos,
  validarArchivoRequisitos,
  leerRequisitosGuardados,
  extraConRequisitos,
  historialRequisitos,
  cabeEnElDia,
  tipoCasaConExtension,
  MAX_ARCHIVOS_DIA,
  MAX_BYTES_DIA,
  type RequisitosWeb,
} from "../requisitos-web";

const ENVIO = "11111111-2222-4333-8444-555555555555";
const OTRO_ENVIO = "99999999-2222-4333-8444-555555555555";
const UUID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const DIA = "2026-11-28";
const DIR = `requisitos-web/${DIA}`;

const base = {
  negocio: "Peluquería Lola, en Getafe: cortes, color y peinados de novia",
  servicios: "Cortes, mechas, peinados de novia",
  telefono: "612 398 457",
  privacidad: "on",
  website: "",
  formLoadedAt: String(Date.now() - 60_000),
  envioId: ENVIO,
};

describe("leerRequisitos", () => {
  test("un envío correcto pasa y recorta los textos", () => {
    const r = leerRequisitos({ ...base, negocio: `  ${base.negocio}  ` });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.negocio).toBe(base.negocio);
      expect(r.datos.telefono).toBe("612 398 457");
      expect(r.datos.envioId).toBe(ENVIO);
    }
  });

  test.each([
    ["negocio", { negocio: "" }],
    ["servicios", { servicios: "  " }],
    ["telefono", { telefono: "" }],
  ])("falta %s → error en ese campo", (campo, cambio) => {
    const r = leerRequisitos({ ...base, ...cambio });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.campo).toBe(campo);
      expect(r.trampa).toBe(false);
    }
  });

  test.each(["12345", "512345678", "+1 9428314176", "19428314176", "666666666", "612398457901"])("teléfono no español o falso (%s) → error", (telefono) => {
    const r = leerRequisitos({ ...base, telefono });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campo).toBe("telefono");
  });

  test.each(["+34 612 398 457", "612-39-84-57", "712398457", "0034612398457"])("teléfono español válido (%s)", (telefono) => {
    expect(leerRequisitos({ ...base, telefono }).ok).toBe(true);
  });

  test("sin aceptar la privacidad → error", () => {
    const r = leerRequisitos({ ...base, privacidad: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campo).toBe("privacidad");
  });

  test("campo trampa relleno → trampa, sin decir por qué", () => {
    const r = leerRequisitos({ ...base, website: "http://spam.example" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.trampa).toBe(true);
      expect(r.error).not.toMatch(/honeypot|trampa|rápido/i);
    }
  });

  test("enviado al instante → trampa", () => {
    const r = leerRequisitos({ ...base, formLoadedAt: String(Date.now() - 300) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.trampa).toBe(true);
  });

  test("sin hora de carga → trampa", () => {
    const r = leerRequisitos({ ...base, formLoadedAt: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.trampa).toBe(true);
  });

  test("id de envío que no es un uuid → error", () => {
    expect(leerRequisitos({ ...base, envioId: "../otra" }).ok).toBe(false);
  });
});

describe("archivos de requisitos", () => {
  test("usa el bucket privado de las altas", () => {
    expect(BUCKET_REQUISITOS).toBe("altas-clientes");
  });

  test("ruta: requisitos-web/<día>/<envío>_<campo>_<uuid>-<nombre saneado>", () => {
    expect(construirRutaRequisitos(ENVIO, "logo", "Mi Logo Ñ.SVG", UUID, DIA)).toBe(`${DIR}/${ENVIO}_logo_${UUID}-mi-logo-n.svg`);
    expect(construirRutaRequisitos(ENVIO, "fotos", "../../etc/passwd.jpg", UUID, DIA)).toBe(`${DIR}/${ENVIO}_fotos_${UUID}-passwd.jpg`);
    // Sin día, el de hoy (UTC).
    expect(construirRutaRequisitos(ENVIO, "logo", "l.svg", UUID)).toMatch(/^requisitos-web\/\d{4}-\d{2}-\d{2}\//);
  });

  test("acepta la ruta que firma el servidor para ese envío y campo", () => {
    const ruta = construirRutaRequisitos(ENVIO, "fotos", "local.jpg", UUID, DIA);
    expect(rutaEsDeRequisitos(ruta, ENVIO, "fotos")).toBe(true);
  });

  test.each([
    ["otro envío", `${DIR}/${OTRO_ENVIO}_fotos_${UUID}-local.jpg`],
    ["otro prefijo (un alta)", `${ENVIO}/diseno/${UUID}-local.jpg`],
    ["prefijo parecido", `requisitos-webx/${DIA}/${ENVIO}_fotos_${UUID}-local.jpg`],
    ["subida de carpeta", `${DIR}/../${DIA}/${ENVIO}_fotos_${UUID}-local.jpg`],
    ["sin carpeta de día", `requisitos-web/${ENVIO}_fotos_${UUID}-local.jpg`],
    ["día con otra forma", `requisitos-web/28-11-2026/${ENVIO}_fotos_${UUID}-local.jpg`],
    ["punto punto en el nombre", `${DIR}/${ENVIO}_fotos_${UUID}-..jpg`],
    ["campo cambiado", `${DIR}/${ENVIO}_logo_${UUID}-local.jpg`],
    ["extensión no admitida", `${DIR}/${ENVIO}_fotos_${UUID}-local.exe`],
    ["sin uuid", `${DIR}/${ENVIO}_fotos_local.jpg`],
    ["barra inicial", `/${DIR}/${ENVIO}_fotos_${UUID}-local.jpg`],
  ])("rechaza una ruta manipulada: %s", (_caso, ruta) => {
    expect(rutaEsDeRequisitos(ruta, ENVIO, "fotos")).toBe(false);
  });

  test("rechaza lo que no es texto", () => {
    expect(rutaEsDeRequisitos(42, ENVIO, "fotos")).toBe(false);
    expect(rutaEsDeRequisitos(null, ENVIO, "logo")).toBe(false);
  });

  test("logo: imagen, SVG o PDF; fotos: imágenes", () => {
    expect(validarArchivoRequisitos("logo", "logo.svg", 1000, "image/svg+xml").ok).toBe(true);
    expect(validarArchivoRequisitos("logo", "logo.pdf", 1000, "application/pdf").ok).toBe(true);
    expect(validarArchivoRequisitos("logo", "logo.png", 1000, "image/png").ok).toBe(true);
    expect(validarArchivoRequisitos("fotos", "foto.heic", 1000, "").ok).toBe(true);
    expect(validarArchivoRequisitos("fotos", "foto.pdf", 1000, "application/pdf").ok).toBe(false);
    expect(validarArchivoRequisitos("fotos", "video.mp4", 1000, "video/mp4").ok).toBe(false);
    expect(validarArchivoRequisitos("otro", "foto.jpg", 1000, "image/jpeg").ok).toBe(false);
  });

  test("tipo que no casa con la extensión → error", () => {
    expect(validarArchivoRequisitos("fotos", "foto.jpg", 1000, "text/html").ok).toBe(false);
  });

  test("20 MB por archivo como mucho, y no vacío", () => {
    expect(MAX_BYTES_REQUISITO).toBe(20 * 1024 * 1024);
    expect(validarArchivoRequisitos("fotos", "foto.jpg", MAX_BYTES_REQUISITO, "image/jpeg").ok).toBe(true);
    expect(validarArchivoRequisitos("fotos", "foto.jpg", MAX_BYTES_REQUISITO + 1, "image/jpeg").ok).toBe(false);
    expect(validarArchivoRequisitos("fotos", "foto.jpg", 0, "image/jpeg").ok).toBe(false);
  });
});

describe("notaRequisitos", () => {
  test("lleva el negocio, los servicios, el teléfono y cuántos archivos", () => {
    const nota = notaRequisitos(
      { negocio: "Peluquería Lola", servicios: "Cortes, mechas", telefono: "612398457" },
      [
        { campo: "logo", ruta: "r1", nombre: "logo.svg", tamano: 1, tipo: "image/svg+xml" },
        { campo: "fotos", ruta: "r2", nombre: "a.jpg", tamano: 1, tipo: "image/jpeg" },
        { campo: "fotos", ruta: "r3", nombre: "b.jpg", tamano: 1, tipo: "image/jpeg" },
      ],
    );
    expect(nota).toContain("Tu web gratis");
    expect(nota).toContain("Peluquería Lola");
    expect(nota).toContain("Cortes, mechas");
    expect(nota).toContain("612398457");
    expect(nota).toMatch(/Logo: sí/);
    expect(nota).toMatch(/Fotos: 2/);
    // Siempre con las rutas: es la copia que otro envío no puede pisar.
    expect(nota).toContain("r1");
    expect(nota).toContain("r3");
  });
});

describe("leerRequisitosGuardados", () => {
  test("lee lo guardado y descarta archivos mal formados", () => {
    const r = leerRequisitosGuardados({
      negocio: "Lola",
      servicios: "Cortes",
      telefono: "612398457",
      enviado_en: "2026-11-28T10:00:00Z",
      archivos: [{ campo: "logo", ruta: "r1", nombre: "l.svg", tamano: 10, tipo: "image/svg+xml" }, { campo: "manual", ruta: "x" }, null, "basura"],
    });
    expect(r?.archivos).toEqual([{ campo: "logo", ruta: "r1", nombre: "l.svg", tamano: 10, tipo: "image/svg+xml" }]);
    expect(r?.negocio).toBe("Lola");
  });

  test("sin datos o con basura → null", () => {
    expect(leerRequisitosGuardados(undefined)).toBeNull();
    expect(leerRequisitosGuardados("texto")).toBeNull();
    expect(leerRequisitosGuardados([])).toBeNull();
  });
});

describe("tope diario y tipo guardado", () => {
  test("cabe hasta 300 archivos o 2 GB al día", () => {
    expect(MAX_ARCHIVOS_DIA).toBe(300);
    expect(MAX_BYTES_DIA).toBe(2 * 1024 * 1024 * 1024);
    expect(cabeEnElDia({ archivos: 299, bytes: 0 }, 10)).toBe(true);
    expect(cabeEnElDia({ archivos: 300, bytes: 0 }, 10)).toBe(false);
    expect(cabeEnElDia({ archivos: 0, bytes: MAX_BYTES_DIA - 5 }, 10)).toBe(false);
  });

  test("tipo MIME guardado frente a la extensión", () => {
    expect(tipoCasaConExtension("jpg", "image/jpeg")).toBe(true);
    expect(tipoCasaConExtension("svg", "image/svg+xml; charset=utf-8")).toBe(true);
    expect(tipoCasaConExtension("heic", "application/octet-stream")).toBe(true);
    expect(tipoCasaConExtension("jpg", "text/html")).toBe(false);
    expect(tipoCasaConExtension("pdf", "image/png")).toBe(false);
  });
});

describe("historial de envíos", () => {
  const envio = (n: string, ruta: string): RequisitosWeb => ({
    negocio: n, servicios: "s", telefono: "612398457", enviado_en: "2026-11-28T10:00:00Z",
    archivos: [{ campo: "logo", ruta, nombre: "l.svg", tamano: 1, tipo: "image/svg+xml" }],
  });

  test("el primer envío va a requisitos_web sin anteriores", () => {
    expect(extraConRequisitos({ redes: "@x" }, envio("A", "r1"))).toEqual({ requisitos_web: envio("A", "r1") });
  });

  test("un segundo envío no borra el primero: pasa a anteriores", () => {
    const tras1: Record<string, unknown> = { redes: "@x", ...extraConRequisitos({ redes: "@x" }, envio("A", "r1")) };
    const tras2 = { ...tras1, ...extraConRequisitos(tras1, envio("B", "r2")) };
    expect((tras2.requisitos_web as RequisitosWeb).negocio).toBe("B");
    const historial = historialRequisitos(tras2);
    expect(historial.map((h) => h.negocio)).toEqual(["B", "A"]);
    expect(historial[1].archivos[0].ruta).toBe("r1");
  });

  test("se guardan como mucho 5 anteriores", () => {
    let extra: Record<string, unknown> = {};
    for (let i = 0; i < 8; i++) extra = { ...extra, ...extraConRequisitos(extra, envio(`E${i}`, `r${i}`)) };
    expect((extra.requisitos_web_anteriores as unknown[]).length).toBe(5);
    expect(historialRequisitos(extra).map((h) => h.negocio)).toEqual(["E7", "E6", "E5", "E4", "E3", "E2"]);
  });
});

describe("origen del envío", () => {
  const base = { negocio: "Bar Sol", servicios: "Tapas", telefono: "600112233", archivos: [], enviado_en: "2026-12-02T10:00:00Z" };

  test("leerRequisitosGuardados conserva origen y descarta valores desconocidos", () => {
    expect(leerRequisitosGuardados({ ...base, origen: "web-gratis" })?.origen).toBe("web-gratis");
    expect(leerRequisitosGuardados({ ...base, origen: "tu-web-gratis" })?.origen).toBe("tu-web-gratis");
    expect(leerRequisitosGuardados({ ...base, origen: "otra" })?.origen).toBeUndefined();
    expect(leerRequisitosGuardados(base)).not.toHaveProperty("origen");
  });
});
