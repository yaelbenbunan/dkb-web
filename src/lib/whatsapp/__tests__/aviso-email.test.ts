import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../ventas/db", () => ({ getLead: vi.fn(), getMarcaPorId: vi.fn() }));

import { construirAvisoLead, construirAvisoRequisitosWeb, destinatariasAviso } from "../aviso-email";

describe("destinatariasAviso", () => {
  it("lee emails separados por comas y descarta lo que no lo es", () => {
    expect(destinatariasAviso(" paula@dinkbit.com, nada ,yael@dinkbit.com")).toEqual(["paula@dinkbit.com", "yael@dinkbit.com"]);
    expect(destinatariasAviso(undefined)).toEqual([]);
  });
});

describe("construirAvisoLead", () => {
  it("dice quién espera, su teléfono, qué pasó y enlaza a su ficha", () => {
    const c = construirAvisoLead({ leadId: "l1", negocio: "Clínica Sonrisas", telefono: "611222333", nota: "El lead respondió: «Llamadme hoy»." });
    expect(c.subject).toBe("WhatsApp: Clínica Sonrisas espera respuesta");
    expect(c.text).toContain("611222333");
    expect(c.text).toContain("Llamadme hoy");
    expect(c.html).toContain("/panel/dinkbit/leads/l1");
  });
});

describe("construirAvisoRequisitosWeb", () => {
  it("dice que el lead ha mandado el formulario «Tu web gratis», con sus datos y su ficha", () => {
    const c = construirAvisoRequisitosWeb({ leadId: "l9", negocio: "Peluquería Lola", telefono: "612345678", nota: "Servicios: cortes, mechas" });
    expect(c.subject).toBe("Tu web gratis: Peluquería Lola ha mandado sus datos");
    expect(c.text).toContain("612345678");
    expect(c.text).toContain("cortes, mechas");
    expect(c.text).toContain("48-72 h");
    expect(c.html).toContain("/panel/dinkbit/leads/l9");
  });
});
