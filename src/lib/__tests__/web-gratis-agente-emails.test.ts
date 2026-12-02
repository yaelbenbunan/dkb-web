import { describe, expect, test } from "vitest";
import { correoFaltaInfo, correoPropuestaLista } from "../web-gratis-agente-emails";

const base = {
  negocio: "Bar Sol",
  contacto: "José",
  resumen: "La portada es una barra de bar que se llena.",
  porConfirmar: ["Horario de cocina", "Si quiere precios"],
  fotos: ["Unsplash · Ana Ruiz · https://unsplash.com/photos/abc"],
  mensaje: "Hola, José. Soy Paula, de dinkbit.",
  aviso: { web: "https://web.whatsapp.com/send?phone=34600112233&text=Hola", app: "https://wa.me/34600112233?text=Hola", fijo: false },
  fichaUrl: "https://www.dinkbit.es/panel/dinkbit/leads/l1",
  vence: "2026-12-04",
  archivo: "bar-sol.html",
};

describe("correoPropuestaLista", () => {
  test("asunto, botón de WhatsApp, lo que hay que confirmar y el origen de las fotos", () => {
    const c = correoPropuestaLista(base);
    expect(c.subject).toBe("Landing lista para revisar: Bar Sol");
    expect(c.html).toContain('href="https://web.whatsapp.com/send?phone=34600112233&amp;text=Hola"');
    for (const x of [...base.porConfirmar, ...base.fotos, "bar-sol.html", "04/12/2026", "657", "no se le ha avisado"]) expect(c.html).toContain(x);
    expect(c.text).toContain(base.aviso.web);
  });

  test("escapa el texto del lead", () => {
    const c = correoPropuestaLista({ ...base, negocio: "<script>x</script>", porConfirmar: ["<img src=x onerror=1>"] });
    expect(c.html).not.toMatch(/<script>|<img src=x/);
    expect(c.html).toContain("&lt;script&gt;");
  });

  test("sin móvil válido no hay botón y lo avisa; un fijo también se avisa", () => {
    const sin = correoPropuestaLista({ ...base, aviso: null });
    expect(sin.html).not.toContain("web.whatsapp.com");
    expect(sin.html).toContain("no tiene un móvil válido: llámale o escríbele por email");
    expect(correoPropuestaLista({ ...base, aviso: { ...base.aviso, fijo: true } }).html).toContain("es un fijo");
  });
});

describe("correoFaltaInfo", () => {
  test("lista las preguntas y pide la respuesta en una nota del lead", () => {
    const c = correoFaltaInfo({ negocio: "Bar Sol", contacto: "José", preguntas: ["¿Qué ofrece?", "<b>zona</b>"], fichaUrl: base.fichaUrl, recordatorio: false });
    expect(c.subject).toBe("Falta información para la propuesta de Bar Sol");
    expect(c.html).toContain("¿Qué ofrece?");
    expect(c.html).toContain("&lt;b&gt;zona&lt;/b&gt;");
    expect(c.html).toContain("en una nota del lead");
    expect(c.text).toContain("en una nota del lead");
  });

  test("el recordatorio lo dice en el asunto", () => {
    expect(correoFaltaInfo({ negocio: "Bar Sol", contacto: "", preguntas: ["x"], fichaUrl: base.fichaUrl, recordatorio: true }).subject).toBe(
      "Recordatorio: Falta información para la propuesta de Bar Sol",
    );
  });
});
