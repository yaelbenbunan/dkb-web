/**
 * Cierre de los leads del embudo «Web gratis»: el motivo al rechazar y los
 * datos de facturación al pasar a Cliente, con el email a quien factura. Puro.
 *
 * No hay conexión con finanzas (decisión de seguridad de Yael): el email lleva
 * los datos y la factura se hace a mano.
 */

import { z } from "zod";
import { boton, esc, marco, type Correo } from "./web-gratis-agente-emails";

export const DESTINATARIAS_FACTURACION = ["alicia.ruiz@dinkbit.com", "yael@dinkbit.com"];
const FICHA = "https://www.dinkbit.es/panel/dinkbit/leads/";

export const MOTIVOS_RECHAZO = [
  { valor: "precio", texto: "Precio" },
  { valor: "no_contesta", texto: "No contesta" },
  { valor: "ya_tiene", texto: "Ya tiene web o proveedor" },
  { valor: "no_era", texto: "No era lo que buscaba" },
  { valor: "mas_adelante", texto: "Lo deja para más adelante" },
  { valor: "otro", texto: "Otro" },
] as const;
export type MotivoRechazo = (typeof MOTIVOS_RECHAZO)[number]["valor"];
export const textoMotivo = (m: string) => MOTIVOS_RECHAZO.find((x) => x.valor === m)?.texto ?? m;

type Leido<T> = { ok: true; datos: T } | { ok: false; error: string };
const campo = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const opcional = (s: string) => (s.trim() ? s.trim() : null);

export function leerRechazo(fd: FormData): Leido<{ motivo: MotivoRechazo; nota: string | null }> {
  const motivo = campo(fd, "motivo");
  const nota = opcional(campo(fd, "nota"));
  if (!MOTIVOS_RECHAZO.some((m) => m.valor === motivo)) return { ok: false, error: "Elige el motivo." };
  if (motivo === "otro" && !nota) return { ok: false, error: "Con «Otro», explica el motivo en la nota." };
  if (nota && nota.length > 1000) return { ok: false, error: "La nota es demasiado larga." };
  return { ok: true, datos: { motivo: motivo as MotivoRechazo, nota } };
}

export type Facturacion = {
  razon_social: string;
  nif: string;
  direccion: string;
  email: string;
  concepto: string;
  /** Sin IVA, en euros. */
  precio: number;
  pago: "unico" | "mensual";
  notas: string | null;
};

/** «1.200,50», «1200.5» o «1200» → 1200.5. */
export function leerPrecio(s: string): number | null {
  const limpio = s.replace(/[€\s]/g, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(limpio)) return null;
  const n = Number(limpio.includes(",") ? limpio.replace(/\./g, "").replace(",", ".") : limpio);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const texto = (max: number, falta: string) => z.string().trim().min(1, falta).max(max, "Es demasiado largo.");

export function leerFacturacion(fd: FormData): Leido<Facturacion> {
  const r = z
    .object({
      razon_social: texto(200, "Falta la razón social."),
      nif: texto(20, "Falta el NIF/CIF.").transform((s) => s.toUpperCase().replace(/[\s-]/g, "")),
      direccion: texto(300, "Falta la dirección fiscal."),
      email: z.string().trim().email("El email de facturación no es válido."),
      concepto: texto(300, "Falta el concepto."),
      pago: z.enum(["unico", "mensual"], { message: "Elige si el pago es único o mensual." }),
      notas: z.string().max(1000, "Las notas son demasiado largas."),
    })
    .safeParse({
      razon_social: campo(fd, "razon_social"),
      nif: campo(fd, "nif"),
      direccion: campo(fd, "direccion"),
      email: campo(fd, "email"),
      concepto: campo(fd, "concepto"),
      pago: campo(fd, "pago"),
      notas: campo(fd, "notas"),
    });
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Revisa los datos." };
  const precio = leerPrecio(campo(fd, "precio"));
  if (precio === null) return { ok: false, error: "El precio no es válido (por ejemplo, 1.200 o 1200,50)." };
  const { notas, ...resto } = r.data;
  return { ok: true, datos: { ...resto, precio, notas: opcional(notas) } };
}

const euros = (n: number) => `${n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" })} €`;

export function correoFacturacion(i: { negocio: string; leadId: string; quien: string; datos: Facturacion }): Correo {
  const negocio = i.negocio.replace(/\s+/g, " ").trim();
  const d = i.datos;
  const filas: [string, string][] = [
    ["Razón social", d.razon_social],
    ["NIF/CIF", d.nif],
    ["Dirección fiscal", d.direccion],
    ["Email de facturación", d.email],
    ["Concepto", d.concepto],
    ["Precio (sin IVA)", euros(d.precio)],
    ["Pago", d.pago === "unico" ? "Pago único" : "Mensual"],
    ...(d.notas ? ([["Notas", d.notas]] as [string, string][]) : []),
  ];
  const subject = `Facturar a ${negocio}`;
  const html = marco(
    `<h2 style="margin:0 0 14px">${esc(subject)}</h2>` +
      `<p>${esc(i.quien)} ha pasado a <strong>${esc(negocio)}</strong> a Cliente. Estos son los datos para la factura:</p>` +
      `<table style="border-collapse:collapse;margin:0 0 16px">${filas
        .map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#64748b;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:bold">${esc(v)}</td></tr>`)
        .join("")}</table>` +
      `<p>${boton(FICHA + i.leadId, "Abrir la ficha", "#0f172a")}</p>`,
  );
  const text = `${subject}\n\n${i.quien} ha pasado a ${negocio} a Cliente.\n\n${filas.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nFicha: ${FICHA}${i.leadId}`;
  return { subject, html, text };
}
