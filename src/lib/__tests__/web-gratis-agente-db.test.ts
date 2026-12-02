import { describe, expect, test, vi } from "vitest";

const subir = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../supabase-admin", () => ({ getSupabaseAdmin: () => ({ storage: { from: () => ({ upload: subir }) } }) }));

import { guardarPropuesta } from "../web-gratis-agente-db";

describe("guardarPropuesta", () => {
  test("solo guarda con un id de lead válido, dentro de su carpeta", async () => {
    subir.mockResolvedValue({ error: null });
    expect(await guardarPropuesta("../../otra", "2026-12-02T13:00:00.000Z", "<!doctype html>")).toEqual({ ok: false, error: "lead_no_valido" });
    expect(subir).not.toHaveBeenCalled();
    const r = await guardarPropuesta("3f2b8c1e-7a4d-4e6b-9c21-5d8e0a1b2c3d", "2026-12-02T13:00:00.000Z/../x", "<!doctype html>");
    expect(r).toEqual({ ok: true, ruta: "propuestas-web-gratis/3f2b8c1e-7a4d-4e6b-9c21-5d8e0a1b2c3d/2026-12-02T130000.000Z..x.html" });
  });
});
