import { describe, expect, it } from "vitest";
import { conNombresMeta, nombreMeta } from "../ventas/nombres-meta";

describe("nombres de Meta", () => {
  it("traduce los números conocidos y deja igual lo demás", () => {
    expect(nombreMeta("120253194207230343")).toBe("anuncio 3 - blanco");
    expect(nombreMeta("999")).toBe("999");
    expect(nombreMeta("Tu web gratis")).toBe("Tu web gratis");
    expect(nombreMeta(null)).toBeNull();
    expect(nombreMeta("")).toBe("");
  });

  it("traduce campaña, conjunto y anuncio sin tocar el resto ni el original", () => {
    const lead = { id: "l1", campana: "120253193964710343", extra: { adset_name: "120253193964720343", ad_name: "120253193964730343", redes: "@x" } };
    const copia = structuredClone(lead);
    expect(conNombresMeta(lead)).toEqual({
      id: "l1",
      campana: "Conversiones - web gratis",
      extra: { adset_name: "Conversiones - web gratis - empresarios", ad_name: "anuncio 1 - tu web gratis", redes: "@x" },
    });
    expect(lead).toEqual(copia);
  });

  it("admite leads sin campaña ni extra", () => {
    expect(conNombresMeta({ campana: null })).toEqual({ campana: null, extra: undefined });
  });
});
