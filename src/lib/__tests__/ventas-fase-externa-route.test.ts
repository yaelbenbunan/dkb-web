// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const { cambiarMock, autenticarMock } = vi.hoisted(() => ({ cambiarMock: vi.fn(), autenticarMock: vi.fn() }));
vi.mock("@/lib/ventas/servicios", () => ({ cambiarFaseExterna: cambiarMock, autenticarWebhook: autenticarMock }));

import { POST } from "@/app/api/ventas/leads/[slug]/fase/route";

const params = Promise.resolve({ slug: "vitapets" });
const URL_FASE = "https://www.dinkbit.es/api/ventas/leads/vitapets/fase";

describe("POST /api/ventas/leads/[slug]/fase", () => {
  beforeEach(() => {
    cambiarMock.mockReset().mockResolvedValue({ status: 200, body: { ok: true, cambiado: true, fase: "contactado" } });
    autenticarMock.mockReset().mockResolvedValue(true);
  });

  test("secreto incorrecto → 401 sin leer el cuerpo", async () => {
    autenticarMock.mockResolvedValue(false);
    const req = new NextRequest(URL_FASE, { method: "POST", headers: { "content-type": "application/json", "x-webhook-secret": "malo" }, body: "{roto" });
    const res = await POST(req, { params });
    expect(res.status).toBe(401);
    expect(cambiarMock).not.toHaveBeenCalled();
  });

  test("JSON roto → 400", async () => {
    const req = new NextRequest(URL_FASE, { method: "POST", headers: { "content-type": "application/json", "x-webhook-secret": "s" }, body: "{roto" });
    expect((await POST(req, { params })).status).toBe(400);
  });

  test("pasa slug, secreto y cuerpo al servicio y devuelve su respuesta", async () => {
    const req = new NextRequest(URL_FASE, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": "s3cret" },
      body: JSON.stringify({ email: "a@b.es", fase: "contactado" }),
    });
    const res = await POST(req, { params });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, cambiado: true, fase: "contactado" });
    expect(cambiarMock).toHaveBeenCalledWith({ slug: "vitapets", secreto: "s3cret", datos: { email: "a@b.es", fase: "contactado" } });
  });
});
