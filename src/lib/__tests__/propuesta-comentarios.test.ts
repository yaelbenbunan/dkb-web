import { describe, expect, test } from "vitest";
import { correoComentarios, dispositivo, EnvioComentarios, LIMITES } from "../propuesta-comentarios";

const TANDA = "0b6f6a7e-2c1d-4f3e-9a8b-7c6d5e4f3a2b";
const uno = { x_pct: 42.5, y_px: 1200, ancho_vista: 1440, texto: "Pon mi logo aquí" };

describe("EnvioComentarios", () => {
  test("acepta un envío normal y recorta el texto", () => {
    const r = EnvioComentarios.safeParse({ tanda: TANDA, comentarios: [{ ...uno, texto: "  hola  " }] });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.comentarios[0].texto).toBe("hola");
  });

  test("rechaza lo que se sale de los límites", () => {
    expect(LIMITES).toEqual({ texto: 1000, porTanda: 30, tandasDia: 10 });
    const malos = [
      { tanda: TANDA, comentarios: Array.from({ length: 31 }, () => uno) },
      { tanda: TANDA, comentarios: [] },
      { tanda: TANDA, comentarios: [{ ...uno, texto: "x".repeat(1001) }] },
      { tanda: TANDA, comentarios: [{ ...uno, texto: "   " }] },
      { tanda: TANDA, comentarios: [{ ...uno, x_pct: 101 }] },
      { tanda: TANDA, comentarios: [{ ...uno, x_pct: Number.NaN }] },
      { tanda: TANDA, comentarios: [{ ...uno, y_px: -1 }] },
      { tanda: TANDA, comentarios: [{ ...uno, ancho_vista: 50 }] },
      { tanda: "no-es-uuid", comentarios: [uno] },
    ];
    for (const m of malos) expect(EnvioComentarios.safeParse(m).success).toBe(false);
  });
});

describe("correoComentarios", () => {
  test("escapa lo que escribe el cliente", () => {
    const c = correoComentarios("Bar <b>", "11111111-1111-4111-8111-111111111111", [{ numero: 1, texto: '<script>alert("x")</script>', ancho_vista: 390 }]);
    expect(c.html).not.toContain("<script>");
    expect(c.html).toContain("&lt;script&gt;");
    expect(c.html).toContain("&quot;x&quot;");
    expect(c.html).toContain("https://www.dinkbit.es/panel/dinkbit/leads/11111111-1111-4111-8111-111111111111");
    expect(c.text).toContain("móvil");
  });

  test("asunto en singular y en plural, en una sola línea", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(correoComentarios("Bar\nPepe", id, [{ numero: 1, texto: "a", ancho_vista: 1440 }]).subject).toBe("Bar Pepe ha dejado 1 comentario en su propuesta");
    expect(correoComentarios("Bar", id, [1, 2].map((n) => ({ numero: n, texto: "a", ancho_vista: 1440 }))).subject).toBe("Bar ha dejado 2 comentarios en su propuesta");
  });

  test("dispositivo según el ancho", () => {
    expect(dispositivo(390)).toBe("móvil");
    expect(dispositivo(767)).toBe("móvil");
    expect(dispositivo(768)).toBe("ordenador");
  });
});
