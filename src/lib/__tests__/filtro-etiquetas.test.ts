import { describe, expect, test } from "vitest";
import { casaEtiqueta, opcionesEtiqueta, SIN_ETIQUETA } from "../filtro-etiquetas";

const A = { etiquetas: ["clientes", "kit-digital"] };
const B = { etiquetas: ["clientes"] };
const SIN = { etiquetas: [] };

describe("filtro por etiqueta en campañas", () => {
  test("opciones sin repetir, en orden, y «Sin etiqueta» solo si hace falta", () => {
    expect(opcionesEtiqueta([A, B])).toEqual(["clientes", "kit-digital"]);
    expect(opcionesEtiqueta([B, SIN, {}])).toEqual(["clientes", SIN_ETIQUETA]);
    expect(opcionesEtiqueta([SIN, {}])).toEqual([]);
  });

  test("casa con cualquiera de las etiquetas del lead, por nombre exacto", () => {
    expect([A, B, SIN, {}].map((l) => casaEtiqueta(l, "kit-digital"))).toEqual([true, false, false, false]);
    expect(casaEtiqueta({ etiquetas: ["leads-kit-digital"] }, "kit-digital")).toBe(false);
    expect([A, SIN, {}].map((l) => casaEtiqueta(l, SIN_ETIQUETA))).toEqual([false, true, true]);
    expect([A, SIN, {}].every((l) => casaEtiqueta(l, "todos"))).toBe(true);
  });
});
