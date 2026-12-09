import { describe, expect, test } from "vitest";
import { aPendienteDto, clasificar, FASES_TRABAJABLES, leerEstadoPropuesta, sumarDiasLaborables } from "../web-gratis-agente";

const DESDE = "2026-12-02T12:00:00Z";
const AHORA = new Date("2026-12-03T09:00:00Z");
const envio = (extra: Record<string, unknown> = {}) => ({
  requisitos_web: { negocio: "Bar Sol", servicios: "Tapas", telefono: "600112233", archivos: [], enviado_en: "2026-12-02T13:00:00Z", origen: "web-gratis" },
  ...extra,
});
const lead = (c: Partial<{ fase: string; archivado: boolean; excluido: boolean; extra: Record<string, unknown> | null }> = {}) =>
  ({ fase: "nuevo", archivado: false, excluido: false, extra: envio(), ...c }) as Parameters<typeof clasificar>[0];

describe("clasificar", () => {
  test("fuera: fase avanzada, archivado, excluido, otro formulario o envío anterior a la activación", () => {
    expect(clasificar(lead({ fase: "interesado" }), [], AHORA, DESDE)).toBe("fuera");
    expect(clasificar(lead({ archivado: true }), [], AHORA, DESDE)).toBe("fuera");
    expect(clasificar(lead({ excluido: true }), [], AHORA, DESDE)).toBe("fuera");
    const otro = envio(); (otro.requisitos_web as Record<string, unknown>).origen = "tu-web-gratis";
    expect(clasificar(lead({ extra: otro }), [], AHORA, DESDE)).toBe("fuera");
    const sinOrigen = envio(); delete (sinOrigen.requisitos_web as Record<string, unknown>).origen;
    expect(clasificar(lead({ extra: sinOrigen }), [], AHORA, DESDE)).toBe("fuera");
    expect(clasificar(lead(), [], AHORA, "2026-12-02T14:00:00Z")).toBe("fuera");
    expect(clasificar(lead({ extra: null }), [], AHORA, DESDE)).toBe("fuera");
  });

  test("trabajar: envío nuevo sin propuesta, en contactado o volver a llamar también", () => {
    for (const fase of ["nuevo", "contactado", "volver_a_llamar"]) expect(clasificar(lead({ fase }), [], AHORA, DESDE)).toBe("trabajar");
  });

  test("un envío nuevo tras la entrega no vuelve a pendientes", () => {
    const entregada = { propuesta_web: { estado: "entregada", envio: "2026-12-02T12:30:00Z", entregada_at: "2026-12-02T15:00:00Z" } };
    expect(clasificar(lead({ extra: envio(entregada) }), [], AHORA, DESDE)).toBe("fuera");
    const misma = { propuesta_web: { ...entregada.propuesta_web, envio: "2026-12-02T13:00:00Z" } };
    expect(clasificar(lead({ extra: envio(misma) }), [], AHORA, DESDE)).toBe("fuera");
  });

  test("falta_info: espera, sigue con una nota del equipo y recuerda una vez a los 2 días laborables", () => {
    const pedido = { estado: "falta_info", envio: "2026-12-02T13:00:00Z", pedido_at: "2026-12-02T15:00:00Z", preguntas: ["¿Qué ofrece?"] };
    const l = lead({ extra: envio({ propuesta_web: pedido }) });
    expect(clasificar(l, [], AHORA, DESDE)).toBe("esperando");
    expect(clasificar(l, [{ created_at: "2026-12-02T14:00:00Z" }], AHORA, DESDE)).toBe("esperando");
    expect(clasificar(l, [{ created_at: "2026-12-03T08:00:00Z" }], AHORA, DESDE)).toBe("trabajar");
    expect(clasificar(l, [], new Date("2026-12-04T23:30:00Z"), DESDE)).toBe("recordar");
    const recordado = lead({ extra: envio({ propuesta_web: { ...pedido, recordado_at: "2026-12-05T08:00:00Z" } }) });
    expect(clasificar(recordado, [], new Date("2026-12-09T09:00:00Z"), DESDE)).toBe("esperando");
  });
});

describe("leerEstadoPropuesta", () => {
  test("lee solo estados válidos", () => {
    expect(leerEstadoPropuesta({ propuesta_web: { estado: "entregada", envio: "a", entregada_at: "b" } })?.estado).toBe("entregada");
    expect(leerEstadoPropuesta({ propuesta_web: { estado: "rara" } })).toBeNull();
    expect(leerEstadoPropuesta(null)).toBeNull();
  });
});

describe("sumarDiasLaborables", () => {
  test("cuenta de lunes a viernes, en hora de Madrid", () => {
    expect(sumarDiasLaborables(new Date("2026-12-02T10:00:00Z"), 2)).toBe("2026-12-04");
    expect(sumarDiasLaborables(new Date("2026-12-04T10:00:00Z"), 2)).toBe("2026-12-08");
    expect(sumarDiasLaborables(new Date("2026-12-05T10:00:00Z"), 2)).toBe("2026-12-08");
    expect(sumarDiasLaborables(new Date("2026-12-04T23:30:00Z"), 2)).toBe("2026-12-08");
  });
});

describe("aPendienteDto", () => {
  test("solo nombre de pila, sin email ni teléfono, con enlaces de archivos y notas del equipo", () => {
    const extra = envio({ redes: "Instagram: barsol" });
    (extra.requisitos_web as Record<string, unknown>).archivos = [{ campo: "logo", ruta: "requisitos-web/x/logo.png", nombre: "logo.png", tamano: 10, tipo: "image/png" }];
    const dto = aPendienteDto(
      { id: "l1", negocio: "Bar Sol", contacto: "José Luis Pérez", email: "a@b.es", telefono: "600112233", created_at: "2026-12-02T13:00:01Z", extra },
      [{ nota: "Hacen tapas y menús", created_at: "2026-12-03T08:00:00Z" }],
      new Map([["requisitos-web/x/logo.png", "https://firmada"]]),
      "trabajar",
    );
    expect(dto.contacto).toBe("José");
    expect(JSON.stringify(dto)).not.toMatch(/600112233|a@b\.es/);
    expect(dto.envio).toBe("2026-12-02T13:00:00Z");
    expect(dto.requisitos.archivos).toEqual([{ nombre: "logo.png", campo: "logo", url: "https://firmada" }]);
    expect(dto.redes).toBe("Instagram: barsol");
    expect(dto.notasEquipo).toEqual([]);
  });

  test("solo pasa las notas del equipo escritas después de pedir información", () => {
    const extra = envio({ propuesta_web: { estado: "falta_info", envio: "2026-12-02T13:00:00Z", pedido_at: "2026-12-02T15:00:00Z", preguntas: ["¿Qué ofrece?"] } });
    const dto = aPendienteDto(
      { id: "l1", negocio: "Bar Sol", contacto: "José", created_at: "2026-12-02T13:00:01Z", extra },
      [{ nota: "Nota interna antigua con un teléfono 600000000", created_at: "2026-12-01T10:00:00Z" }, { nota: "Hacen tapas y menús", created_at: "2026-12-03T08:00:00Z" }],
      new Map(),
      "trabajar",
    );
    expect(dto.notasEquipo).toEqual([{ texto: "Hacen tapas y menús", fecha: "2026-12-03T08:00:00Z" }]);
    expect(dto.preguntasPrevias).toEqual(["¿Qué ofrece?"]);
  });
});

describe("embudo «Web gratis»", () => {
  test("la propuesta se prepara también con la cita ya agendada", () => {
    expect(FASES_TRABAJABLES).toContain("cita_agendada");
    expect(FASES_TRABAJABLES).not.toContain("landing_lista");
  });
});
