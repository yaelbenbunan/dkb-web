import { beforeEach, describe, expect, test, vi } from "vitest";

const m = vi.hoisted(() => ({
  accesoMarcaAccion: vi.fn(),
  getLead: vi.fn(),
  mezclarExtraLead: vi.fn(),
  cambiarFaseManual: vi.fn(),
  revalidatePath: vi.fn(),
  enviar: vi.fn(),
}));
vi.mock("@/lib/ventas/auth", () => ({ accesoMarcaAccion: m.accesoMarcaAccion }));
vi.mock("@/lib/ventas/db", () => ({ getLead: m.getLead, mezclarExtraLead: m.mezclarExtraLead }));
vi.mock("@/lib/ventas/servicios", () => ({ cambiarFaseManual: m.cambiarFaseManual }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("resend", () => ({ Resend: class { emails = { send: m.enviar }; } }));

import { pasarAClienteAction, rechazarAction } from "@/app/(site)/panel/(app)/[slug]/leads/[id]/acciones-cierre";

const PAULA = { id: "u1", nombre: "Paula Garcia", rol: "comercial", activa: true };
const DINKBIT = { id: "m2", slug: "dinkbit" };
const LEAD = { id: "11111111-1111-4111-8111-111111111111", marca_id: "m2", negocio: "Bar Sol", fase: "revision_cliente", origen_detalle: "web-gratis", extra: null };
const fd = (c: Record<string, string>) => {
  const f = new FormData();
  Object.entries(c).forEach(([k, v]) => f.set(k, v));
  return f;
};
const FACT = { razon_social: "Bar Sol SL", nif: "B12345678", direccion: "Calle 1, Valencia", email: "f@barsol.es", concepto: "Web", precio: "900", pago: "unico" };

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  vi.stubEnv("RESEND_API_KEY", "re_x");
  vi.stubEnv("CONTACT_EMAIL_FROM", "dinkbit <hola@dinkbit.es>");
  m.accesoMarcaAccion.mockResolvedValue({ ok: true, usuaria: PAULA, marca: DINKBIT });
  m.getLead.mockResolvedValue(LEAD);
  m.mezclarExtraLead.mockResolvedValue({ ok: true });
  m.cambiarFaseManual.mockResolvedValue({ ok: true });
  m.enviar.mockResolvedValue({ data: { id: "e1" }, error: null });
});

describe("rechazar", () => {
  test("guarda el motivo y pasa a Rechazado con el motivo en el historial", async () => {
    expect(await rechazarAction("dinkbit", LEAD.id, null, fd({ motivo: "precio", nota: "Le parece caro" }))).toEqual({ ok: true, mensaje: "Rechazado. Motivo guardado." });
    expect(m.mezclarExtraLead).toHaveBeenCalledWith(LEAD.id, { rechazo: expect.objectContaining({ motivo: "precio", nota: "Le parece caro", por: "Paula Garcia" }) });
    expect(m.cambiarFaseManual).toHaveBeenCalledWith({ usuaria: PAULA, leadId: LEAD.id, cambio: { fase: "rechazado", nota: "Motivo: Precio. Le parece caro" } });
  });
  test("sin motivo no hace nada", async () => {
    expect((await rechazarAction("dinkbit", LEAD.id, null, fd({ motivo: "" }))).ok).toBe(false);
    expect(m.cambiarFaseManual).not.toHaveBeenCalled();
  });
  test("solo leads de «Web gratis» del equipo", async () => {
    m.getLead.mockResolvedValue({ ...LEAD, origen_detalle: null });
    expect((await rechazarAction("dinkbit", LEAD.id, null, fd({ motivo: "precio" }))).ok).toBe(false);
    m.getLead.mockResolvedValue(LEAD);
    m.accesoMarcaAccion.mockResolvedValue({ ok: true, usuaria: { ...PAULA, rol: "cliente" }, marca: DINKBIT });
    expect((await rechazarAction("dinkbit", LEAD.id, null, fd({ motivo: "precio" }))).ok).toBe(false);
    expect(m.cambiarFaseManual).not.toHaveBeenCalled();
  });
});

describe("pasar a Cliente", () => {
  test("guarda la facturación, pasa a Cliente y avisa a Alicia y Yael una sola vez", async () => {
    const r = await pasarAClienteAction("dinkbit", LEAD.id, null, fd(FACT));
    expect(r.ok).toBe(true);
    expect(m.mezclarExtraLead).toHaveBeenCalledWith(LEAD.id, { facturacion: expect.objectContaining({ nif: "B12345678", precio: 900, por: "Paula Garcia" }) });
    expect(m.cambiarFaseManual).toHaveBeenCalledWith(expect.objectContaining({ cambio: expect.objectContaining({ fase: "cliente" }) }));
    const [correo, opciones] = m.enviar.mock.calls[0];
    expect(correo.to).toEqual(["alicia.ruiz@dinkbit.com", "yael@dinkbit.com"]);
    expect(correo.subject).toBe("Facturar a Bar Sol");
    expect(opciones).toEqual({ idempotencyKey: `facturacion-${LEAD.id}` });
  });
  test("datos incompletos: no cambia nada", async () => {
    expect((await pasarAClienteAction("dinkbit", LEAD.id, null, fd({ ...FACT, nif: "" }))).ok).toBe(false);
    expect(m.mezclarExtraLead).not.toHaveBeenCalled();
    expect(m.cambiarFaseManual).not.toHaveBeenCalled();
    expect(m.enviar).not.toHaveBeenCalled();
  });
  test("si el email falla, ya es cliente y se avisa", async () => {
    m.enviar.mockResolvedValue({ data: null, error: { message: "x" } });
    const r = await pasarAClienteAction("dinkbit", LEAD.id, null, fd(FACT));
    expect(r).toEqual(expect.objectContaining({ ok: true }));
    expect(r.ok && r.mensaje).toContain("no ha salido");
  });
});
