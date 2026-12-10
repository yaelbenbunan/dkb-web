/**
 * El presupuesto de «Web gratis» en PDF (A4), a partir de lo guardado en
 * `extra.presupuesto_web`. Aparte de web-gratis-presupuesto para que pdf-lib
 * no acabe en el navegador.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import { CONTACT_INFO } from "./contact-info";
import { EMPRESA, paraWinAnsi, partir } from "./prospeccion/carta";
import { fechaLarga, textoHosting, type PresupuestoGuardado } from "./web-gratis-presupuesto";

const IVA = 0.21;
const AZUL = rgb(5 / 255, 124 / 255, 246 / 255);
const OSCURO = rgb(15 / 255, 23 / 255, 42 / 255);
const GRIS = rgb(0.39, 0.45, 0.53);
const LINEA = rgb(0.89, 0.91, 0.94);
const FONDO = rgb(0.97, 0.98, 0.99);

const redondear = (n: number) => Math.round(n * 100) / 100;
const conDecimales = (n: number) => `${n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" })} €`;

export async function pdfPresupuesto(i: { presupuesto: PresupuestoGuardado; negocio: string; contacto: string | null; enlace: string | null }): Promise<Uint8Array> {
  const p = i.presupuesto;
  const doc = await PDFDocument.create();
  doc.setTitle(paraWinAnsi(`Presupuesto ${p.numero} · ${i.negocio}`));
  doc.setAuthor(EMPRESA.nombre);
  const pagina = doc.addPage([595.28, 841.89]);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 56;
  const ANCHO = 595.28 - M * 2;
  const DER = 595.28 - M;

  const escribir = (t: string, x: number, y: number, o: { f?: PDFFont; tam?: number; color?: ReturnType<typeof rgb> } = {}) =>
    pagina.drawText(paraWinAnsi(t), { x, y, font: o.f ?? normal, size: o.tam ?? 10.5, color: o.color ?? OSCURO });
  /** Alineado a la derecha, con el mismo margen interior que la tabla. */
  const aLaDerecha = (t: string, y: number, o: { f?: PDFFont; tam?: number; color?: ReturnType<typeof rgb> } = {}) => {
    const s = paraWinAnsi(t);
    escribir(s, DER - 10 - (o.f ?? normal).widthOfTextAtSize(s, o.tam ?? 10.5), y, o);
  };
  const parrafo = (t: string, y: number, o: { tam?: number; color?: ReturnType<typeof rgb>; alto?: number } = {}) => {
    for (const l of partir(paraWinAnsi(t), normal, o.tam ?? 10.5, ANCHO)) {
      escribir(l, M, y, { tam: o.tam, color: o.color });
      y -= o.alto ?? 15;
    }
    return y;
  };

  // Cabecera: marca y datos de la empresa.
  escribir("dinkbit", M, 772, { f: negrita, tam: 24, color: AZUL });
  let y = 786;
  for (const l of [EMPRESA.nombre, `NIF ${EMPRESA.nif}`, EMPRESA.domicilio, EMPRESA.poblacion, `${CONTACT_INFO.email} · ${CONTACT_INFO.phone}`]) {
    const s = paraWinAnsi(l);
    escribir(s, DER - normal.widthOfTextAtSize(s, 8.5), y, { tam: 8.5, color: GRIS });
    y -= 11;
  }

  y = 700;
  escribir("Presupuesto", M, y, { f: negrita, tam: 22 });
  y -= 20;
  escribir(`Nº ${p.numero} · ${fechaLarga(p.fecha)}`, M, y, { tam: 10, color: GRIS });

  y -= 34;
  escribir("PARA", M, y, { f: negrita, tam: 8.5, color: GRIS });
  y -= 16;
  escribir(i.negocio, M, y, { f: negrita, tam: 12 });
  if (i.contacto?.trim()) {
    y -= 15;
    escribir(`A la atención de ${i.contacto.trim()}`, M, y);
  }

  // Tabla: concepto e importe.
  y -= 34;
  pagina.drawRectangle({ x: M, y: y - 8, width: ANCHO, height: 24, color: FONDO });
  escribir("CONCEPTO", M + 10, y, { f: negrita, tam: 8.5, color: GRIS });
  aLaDerecha("IMPORTE", y, { f: negrita, tam: 8.5, color: GRIS });
  y -= 30;
  const lineasConcepto = partir(paraWinAnsi(p.concepto), normal, 10.5, ANCHO - 130);
  aLaDerecha(conDecimales(p.precio), y);
  for (const l of lineasConcepto) {
    escribir(l, M + 10, y);
    y -= 15;
  }
  y -= 4;
  pagina.drawLine({ start: { x: M, y }, end: { x: DER, y }, thickness: 1, color: LINEA });

  const iva = redondear(p.precio * IVA);
  y -= 20;
  for (const [etq, valor, fuerte] of [
    ["Base imponible", conDecimales(p.precio), false],
    ["IVA (21 %)", conDecimales(iva), false],
    ["Total", conDecimales(redondear(p.precio + iva)), true],
  ] as const) {
    escribir(etq, DER - 230, y, { f: fuerte ? negrita : normal, tam: fuerte ? 12 : 10.5 });
    aLaDerecha(valor, y, { f: fuerte ? negrita : normal, tam: fuerte ? 12 : 10.5, color: fuerte ? AZUL : OSCURO });
    y -= fuerte ? 18 : 16;
  }

  y -= 22;
  escribir("Hosting", M, y, { f: negrita, tam: 12 });
  y = parrafo(textoHosting(p), y - 18);

  if (i.enlace) {
    y -= 14;
    escribir("Tu web", M, y, { f: negrita, tam: 12 });
    y -= 18;
    escribir("Puedes verla aquí:", M, y);
    y -= 15;
    escribir(i.enlace, M, y, { tam: 9.5, color: AZUL });
    y -= 15;
  }

  if (p.notas) {
    y -= 14;
    escribir("Notas", M, y, { f: negrita, tam: 12 });
    y = parrafo(p.notas, y - 18);
  }

  y -= 14;
  parrafo(`Para confirmar, responde a nuestro WhatsApp o escribe a ${CONTACT_INFO.email}. Importes en euros.`, y, { tam: 9.5, color: GRIS, alto: 13 });

  pagina.drawLine({ start: { x: M, y: 56 }, end: { x: DER, y: 56 }, thickness: 1, color: LINEA });
  escribir(`${EMPRESA.nombre} · NIF ${EMPRESA.nif} · ${EMPRESA.domicilio}, ${EMPRESA.poblacion}`, M, 42, { tam: 7.5, color: GRIS });

  return doc.save();
}
