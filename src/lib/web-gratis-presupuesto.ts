/**
 * Presupuesto del embudo «Web gratis», que se manda tras la presentación.
 * Paula lo rellena en la ficha (todo editable) y se guarda en
 * `extra.presupuesto_web`; el PDF se genera desde ahí (web-gratis-presupuesto-pdf).
 * Puro: lo usan la ficha, el servidor y el WhatsApp.
 */
import { z } from "zod";
import { leerPrecio } from "./web-gratis-cierre";

export const PRESUPUESTO_POR_DEFECTO = { concepto: "Diseño y desarrollo de web one page", precio: 290, dias: 7 } as const;

export type PresupuestoWeb = {
  concepto: string;
  /** Sin IVA, en euros. */
  precio: number;
  /** AAAA-MM-DD: si confirma antes, el hosting del primer año va incluido. */
  confirmar_antes: string;
  /** Sin IVA, en euros al año: lo que cuesta el hosting si confirma tarde, y desde el segundo año. */
  hosting_anual: number;
  notas: string | null;
};

export type PresupuestoGuardado = PresupuestoWeb & { numero: string; fecha: string };

type Leido<T> = { ok: true; datos: T } | { ok: false; error: string };

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Hoy en Madrid, AAAA-MM-DD. */
export function hoyMadrid(ahora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

export function fechaPorDefecto(ahora: Date): string {
  const d = new Date(`${hoyMadrid(ahora)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + PRESUPUESTO_POR_DEFECTO.dias);
  return d.toISOString().slice(0, 10);
}

const campo = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

export function leerPresupuesto(fd: FormData, ahora: Date): Leido<PresupuestoWeb> {
  const concepto = campo(fd, "concepto").trim();
  if (!concepto) return { ok: false, error: "Falta el concepto." };
  if (concepto.length > 300) return { ok: false, error: "El concepto es demasiado largo." };
  const precio = leerPrecio(campo(fd, "precio"));
  if (precio === null) return { ok: false, error: "El precio no es válido (por ejemplo, 290 o 1.200,50)." };
  const confirmar_antes = campo(fd, "confirmar_antes").trim();
  if (!DIA.test(confirmar_antes) || Number.isNaN(Date.parse(`${confirmar_antes}T12:00:00Z`))) return { ok: false, error: "Falta la fecha para confirmar." };
  if (confirmar_antes < hoyMadrid(ahora)) return { ok: false, error: "La fecha para confirmar no puede haber pasado." };
  const h = campo(fd, "hosting_anual");
  if (!h.trim()) return { ok: false, error: "Falta el coste del hosting si no confirma a tiempo." };
  const hosting_anual = leerPrecio(h);
  if (hosting_anual === null) return { ok: false, error: "El coste del hosting no es válido (por ejemplo, 120)." };
  const notas = campo(fd, "notas").trim();
  if (notas.length > 1000) return { ok: false, error: "Las notas son demasiado largas." };
  return { ok: true, datos: { concepto, precio, confirmar_antes, hosting_anual, notas: notas || null } };
}

const Guardado = z.object({
  concepto: z.string(),
  precio: z.number(),
  confirmar_antes: z.string().regex(DIA),
  hosting_anual: z.number(),
  notas: z.string().nullable(),
  numero: z.string(),
  fecha: z.string().regex(DIA),
});

/** El presupuesto guardado del lead, o null si no hay (o no cuadra). */
export function leerPresupuestoGuardado(extra: Record<string, unknown> | null | undefined): PresupuestoGuardado | null {
  const r = Guardado.safeParse(extra?.presupuesto_web);
  return r.success ? r.data : null;
}

/** «P-20261210-DKB-0042»: la fecha de hoy (Madrid) y el código del cliente. */
export function numeroPresupuesto(codigoCliente: string | null | undefined, ahora: Date): string {
  const base = `P-${hoyMadrid(ahora).replace(/-/g, "")}`;
  return codigoCliente ? `${base}-${codigoCliente}` : base;
}

const LARGA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** «2026-12-17» → «17 de diciembre de 2026». */
export function fechaLarga(dia: string): string {
  return LARGA.format(new Date(`${dia}T12:00:00Z`));
}

/** «290 €», «1.200,50 €». */
export function importe(n: number): string {
  const entero = Number.isInteger(n);
  return `${n.toLocaleString("es-ES", { minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: 2, useGrouping: "always" })} €`;
}

export function textoHosting(p: { confirmar_antes: string; hosting_anual: number }): string {
  const coste = `${importe(p.hosting_anual)} + IVA al año`;
  return `El hosting del primer año va incluido si confirmas antes del ${fechaLarga(p.confirmar_antes)}. Si confirmas después, el hosting cuesta ${coste}. A partir del segundo año, ${coste}.`;
}
