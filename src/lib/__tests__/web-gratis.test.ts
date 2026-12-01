import { describe, expect, test } from "vitest";
import { RESPUESTAS_VACIAS, errorDePaso, leerSolicitud, motivoDescarte, normalizarUrlWeb, pasosPara, type Respuestas } from "../web-gratis";

const CONTACTO = {
  nombre: "Lola Pérez",
  empresa: "Peluquería Lola",
  telefono: "612 398 457",
  email: "lola@peluquerialola.es",
  acepta: "on",
  website: "",
  formLoadedAt: "1000",
  envioId: "11111111-2222-4333-8444-555555555555",
};
const AHORA = 60_000;
const BASE: Respuestas = { ...RESPUESTAS_VACIAS, para_que: "negocio", objetivos: ["contactos"], cuando: "ya", coste: "si" };
const CON_WEB: Respuestas = { ...BASE, tiene_web: "si", url_web: "peluquerialola.es", mejorar: ["antigua"] };
const CON_REDES: Respuestas = { ...BASE, tiene_web: "no", redes_al_dia: "si", instagram: "@lola" };
const SIN_NADA: Respuestas = { ...BASE, tiene_web: "no", redes_al_dia: "no", que_haces: "Peluquería en Getafe", servicios: "Cortes y mechas", estilo: "moderno" };

const leer = (r: unknown, extra: Record<string, unknown> = {}) => leerSolicitud({ ...CONTACTO, respuestas: JSON.stringify(r), ...extra }, AHORA);

describe("pasosPara", () => {
  test("con web: pide el enlace y no pregunta por redes", () => {
    expect(pasosPara(CON_WEB)).toEqual(["para_que", "tiene_web", "web", "objetivos", "cuando", "coste", "contacto"]);
  });
  test("sin web y con redes: pide los perfiles", () => {
    expect(pasosPara(CON_REDES)).toEqual(["para_que", "tiene_web", "redes_al_dia", "redes", "objetivos", "cuando", "coste", "contacto"]);
  });
  test("sin web ni redes: pregunta más", () => {
    expect(pasosPara(SIN_NADA)).toEqual(["para_que", "tiene_web", "redes_al_dia", "negocio", "imagen", "objetivos", "cuando", "coste", "contacto"]);
  });
  test("si cambia a «sí tengo web», la respuesta vieja de redes no cuenta", () => {
    expect(pasosPara({ tiene_web: "si", redes_al_dia: "no" })).not.toContain("negocio");
  });
});

describe("filtros", () => {
  test("solo descartan «solo estoy mirando» y no aceptar el coste", () => {
    expect(motivoDescarte({ cuando: "mirando", coste: "" })).toBe("mirando");
    expect(motivoDescarte({ cuando: "ya", coste: "no" })).toBe("coste");
    expect(motivoDescarte({ cuando: "1-3-meses", coste: "si" })).toBeNull();
  });
  test("el servidor los rechaza aunque el navegador los mande", () => {
    expect(leer({ ...CON_WEB, cuando: "mirando" })).toMatchObject({ ok: false, motivo: "descartado" });
    expect(leer({ ...CON_WEB, coste: "no" })).toMatchObject({ ok: false, motivo: "descartado" });
  });
  test("sin contestar al coste no pasa", () => {
    expect(leer({ ...CON_WEB, coste: "" })).toMatchObject({ ok: false, paso: "coste" });
  });
});

describe("normalizarUrlWeb", () => {
  test("acepta dominios sueltos y enlaces", () => {
    expect(normalizarUrlWeb(" minegocio.es ")).toBe("https://minegocio.es/");
    expect(normalizarUrlWeb("http://www.minegocio.com/inicio")).toBe("http://www.minegocio.com/inicio");
  });
  test.each(["", "no tengo", "minegocio", "javascript:alert(1)", "javascript://minegocio.es/%0Aalert(1)", "ftp://minegocio.es", "https://a:b@minegocio.es"])("rechaza «%s»", (v) => {
    expect(normalizarUrlWeb(v)).toBeNull();
  });
});

describe("leerSolicitud", () => {
  test("con web: guarda el enlace y no admite archivos", () => {
    const r = leer(CON_WEB);
    expect(r).toMatchObject({ ok: true, datos: { web: "https://peluquerialola.es/", redes: null, admiteArchivos: false, queHaces: "" } });
    if (r.ok) expect(r.datos.detalles).toContainEqual({ pregunta: "Qué mejoraría", respuesta: "Se ve antigua" });
  });
  test("con redes: las junta", () => {
    expect(leer({ ...CON_REDES, facebook: "fb.com/lola" })).toMatchObject({ ok: true, datos: { web: null, redes: "Instagram: @lola · Facebook: fb.com/lola" } });
  });
  test("sin nada: guarda lo que hace y admite archivos", () => {
    expect(leer(SIN_NADA)).toMatchObject({ ok: true, datos: { queHaces: "Peluquería en Getafe", servicios: "Cortes y mechas", admiteArchivos: true } });
  });
  test("descarta lo contestado en una rama abandonada", () => {
    const r = leer({ ...SIN_NADA, tiene_web: "si", url_web: "lola.es", instagram: "@lola" });
    expect(r).toMatchObject({ ok: true, datos: { redes: null, queHaces: "", servicios: "", admiteArchivos: false } });
    if (r.ok) expect(r.datos.detalles.map((d) => d.pregunta)).not.toContain("Estilo");
  });
  test("pide lo que falta en cada rama", () => {
    expect(leer({ ...CON_WEB, url_web: "no sé" })).toMatchObject({ ok: false, paso: "web" });
    expect(leer({ ...CON_REDES, instagram: " " })).toMatchObject({ ok: false, paso: "redes" });
    expect(leer({ ...SIN_NADA, servicios: "" })).toMatchObject({ ok: false, paso: "negocio" });
    expect(errorDePaso("objetivos", { ...BASE, objetivos: ["inventado"] })).not.toBeNull();
  });
  test.each([
    ["telefono", "19428314176"],
    ["email", "lola"],
    ["nombre", ""],
    ["empresa", ""],
    ["acepta", ""],
  ])("%s no válido → error en su campo", (campo, valor) => {
    expect(leer(CON_WEB, { [campo]: valor })).toMatchObject({ ok: false, motivo: "datos", campo, paso: "contacto" });
  });
  test("trampa y envío instantáneo", () => {
    expect(leer(CON_WEB, { website: "x" })).toMatchObject({ ok: false, motivo: "trampa" });
    expect(leer(CON_WEB, { formLoadedAt: String(AHORA - 100) })).toMatchObject({ ok: false, motivo: "trampa" });
    expect(leer(CON_WEB, { formLoadedAt: "" })).toMatchObject({ ok: false, motivo: "trampa" });
  });
  test("respuestas rotas no rompen nada", () => {
    for (const respuestas of ["", "{", "[]", "null", '{"objetivos":"x","tiene_web":3}']) {
      expect(leerSolicitud({ ...CONTACTO, respuestas }, AHORA).ok).toBe(false);
    }
  });
});
