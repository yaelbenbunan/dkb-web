import { z } from "zod";
import { CONTACT_INFO } from "./contact-info";
import { sanitizeRichText } from "./rich-text";
import { limpiarHtmlCampana, MAX_HTML_CAMPANA } from "./campaign-html";

// Alineación disponible en todos los bloques con contenido. Es opcional en
// todos: sin ella cada bloque mantiene la alineación que tenía de siempre, así
// que las campañas y plantillas ya guardadas se siguen viendo igual.
const align = z.enum(["left", "center", "right", "justify"]);
export const ALIGNMENTS = align.options;
export type BlockAlign = z.infer<typeof align>;

/** Color en hexadecimal, con o sin almohadilla. */
const hex = z.string().regex(/^#?[0-9a-fA-F]{6}$/);

/** Texto con formato inline (negrita, cursiva, color, enlaces). Se sanea al
 *  guardar y otra vez al renderizar: aquí solo se comprueba que sea texto. */
const richText = z.string();

/**
 * Estilo de UN elemento de texto. A diferencia de `align`, que es del bloque
 * entero, esto viaja pegado al nodo: el título del hero puede ir en rojo a 34px
 * centrado y la bajada del mismo hero en gris a 15px a la izquierda.
 * Todo opcional — sin nada puesto, cada nodo pinta como pintaba siempre.
 */
const textStyle = z.object({
  color: hex.optional(),
  /** Tamaño en píxeles: en email no valen rem ni em, que Outlook ignora. */
  size: z.number().int().min(10).max(60).optional(),
  align: align.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
});
export type TextStyle = z.infer<typeof textStyle>;

/** Espaciado vertical entre secciones, en píxeles. 0 = pegadas. */
export const MIN_SECTION_SPACING = 0;
export const MAX_SECTION_SPACING = 60;
export const DEFAULT_SECTION_SPACING = 20;
const sectionSpacing = z
  .number()
  .int()
  .min(MIN_SECTION_SPACING)
  .max(MAX_SECTION_SPACING);

/** Ancho de una imagen: en porcentaje del ancho útil o en píxeles. */
const imageWidth = z.object({
  unit: z.enum(["pct", "px"]),
  value: z.number().int().min(5).max(2000),
});
export type ImageWidth = z.infer<typeof imageWidth>;

/** Botón opcional dentro del hero. Es un nodo más del bloque, con su propio
 *  estilo, para poder maquetar la cabecera entera sin añadir otro bloque. */
const heroCta = z.object({
  label: z.string(),
  url: z.string().url(),
  background: hex.optional(),
  style: textStyle.optional(),
});
export type HeroCta = z.infer<typeof heroCta>;

const hero = z.object({
  eyebrow: z.string().optional(),
  title: z.string(),
  body: z.string().optional(),
  /** Versión enriquecida de `body`. Si está, manda sobre el texto plano. */
  bodyHtml: richText.optional(),
  accent: z.string().optional(),
  align: align.optional(),
  /** Estilo independiente de cada nodo de texto del hero. */
  eyebrowStyle: textStyle.optional(),
  titleStyle: textStyle.optional(),
  bodyStyle: textStyle.optional(),
  cta: heroCta.optional(),
});
const paragraph = z.object({
  text: z.string(),
  /** Versión enriquecida de `text`. Si está, manda sobre el texto plano. */
  html: richText.optional(),
  align: align.optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
});
const textbox = z.object({
  html: richText,
  align: align.optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  background: hex.optional(),
  borderColor: hex.optional(),
});
const checklist = z.object({
  label: z.string().optional(),
  items: z.array(z.string()).min(1),
  accent: z.string().optional(),
  align: align.optional(),
});
const button = z.object({
  label: z.string(),
  url: z.string().url(),
  accent: z.string().optional(),
  align: align.optional(),
});
const image = z.object({
  src: z.string().url(),
  alt: z.string().optional(),
  href: z.string().url().optional(),
  width: imageWidth.optional(),
  align: align.optional(),
});
const divider = z.object({});
/** Correo entero con HTML propio. No es una sección más: si la campaña lleva
 *  uno, el correo ES ese HTML y los demás bloques se quedan guardados sin
 *  pintarse, por si se vuelve al editor de bloques. */
const rawhtml = z.object({ html: z.string().max(MAX_HTML_CAMPANA) });
const footer = z.object({ orgLine: z.string(), unsubscribe: z.literal(true) });

const propsByType = { hero, paragraph, textbox, checklist, button, image, divider, rawhtml, footer } as const;
export type BlockType = keyof typeof propsByType;

// `spacing` va fuera de `props` a propósito: no es contenido del bloque, es
// cuánto aire se deja alrededor de él. Como vive dentro del array de bloques,
// se guarda con la campaña Y con la plantilla sin tocar la base de datos.
const blockBase = { id: z.string(), spacing: sectionSpacing.optional() };

export const blockSchema = z.discriminatedUnion("type", [
  z.object({ ...blockBase, type: z.literal("hero"), props: hero }),
  z.object({ ...blockBase, type: z.literal("paragraph"), props: paragraph }),
  z.object({ ...blockBase, type: z.literal("textbox"), props: textbox }),
  z.object({ ...blockBase, type: z.literal("checklist"), props: checklist }),
  z.object({ ...blockBase, type: z.literal("button"), props: button }),
  z.object({ ...blockBase, type: z.literal("image"), props: image }),
  z.object({ ...blockBase, type: z.literal("divider"), props: divider }),
  z.object({ ...blockBase, type: z.literal("rawhtml"), props: rawhtml }),
  z.object({ ...blockBase, type: z.literal("footer"), props: footer }),
]);
export type Block = z.infer<typeof blockSchema>;
export const blocksSchema = z.array(blockSchema);

export const campaignStyleSchema = z.object({
  accentHex: z.string().regex(/^#?[0-9a-fA-F]{6}$/),
  fontStack: z.string().optional(),
});
export type CampaignStyle = z.infer<typeof campaignStyleSchema>;

export const DEFAULT_STYLE: CampaignStyle = {
  accentHex: "#187bef",
  fontStack: "'Source Sans Pro','Source Sans 3',Helvetica,Arial,sans-serif",
};
export const DEFAULT_FOOTER_BLOCK: Block = {
  id: "footer", type: "footer", props: { orgLine: `dinkbit · www.dinkbit.es · ${CONTACT_INFO.email}`, unsubscribe: true },
};

// id sin Date.now()/random prohibidos en workflows, pero aquí (app) sí valen.
export function newBlock(type: BlockType): Block {
  const id = `b_${Math.random().toString(36).slice(2, 9)}`;
  const defaults: Record<BlockType, unknown> = {
    hero: { title: "Título", body: "" },
    paragraph: { text: "Texto…" },
    textbox: { html: "Escribe aquí", background: "#f8fafc", borderColor: "#e2e8f0" },
    checklist: { items: ["Punto 1"] },
    button: { label: "Botón", url: "https://www.dinkbit.es" },
    image: { src: "https://www.dinkbit.es/img/logo/dinkbit-email.png" },
    divider: {},
    rawhtml: { html: "" },
    footer: DEFAULT_FOOTER_BLOCK.props,
  };
  return blockSchema.parse({ id, type, props: defaults[type] });
}

/** El HTML propio de la campaña, o `null` si se monta con bloques. */
export function getHtmlPropio(blocks: Block[]): string | null {
  for (const b of blocks) if (b.type === "rawhtml") return b.props.html;
  return null;
}

/** Pone, cambia o (con `null`) quita el HTML propio sin tocar los demás bloques. */
export function setHtmlPropio(blocks: Block[], html: string | null): Block[] {
  const resto = blocks.filter((b) => b.type !== "rawhtml");
  return html === null ? resto : [...resto, { id: "html", type: "rawhtml", props: { html } }];
}

/** Espaciado que tiene puesto el diseño ahora mismo, o `undefined` si ningún
 *  bloque lo declara (campañas de antes del control deslizante). */
export function getSectionSpacing(blocks: Block[]): number | undefined {
  const withSpacing = blocks.find((b) => typeof b.spacing === "number");
  return withSpacing?.spacing;
}

/** Aplica el mismo espaciado a todas las secciones. El slider del editor es
 *  global, así que el valor se escribe en cada bloque y viaja con ellos. */
export function setSectionSpacing(blocks: Block[], spacing: number): Block[] {
  const clamped = Math.round(
    Math.min(MAX_SECTION_SPACING, Math.max(MIN_SECTION_SPACING, spacing)),
  );
  return blocks.map((b) => ({ ...b, spacing: clamped }));
}

/**
 * Sanea el texto enriquecido de todos los bloques. Se llama al GUARDAR, para
 * que en la base de datos no llegue a existir HTML que no queramos; el
 * renderizador vuelve a sanear por si acaso, pero esto evita almacenar basura
 * de un editor viejo, de un pegado raro o de la IA.
 */
export function sanitizeBlocks(blocks: Block[]): Block[] {
  return blocks.map((b) => {
    switch (b.type) {
      case "paragraph":
        return b.props.html === undefined
          ? b
          : { ...b, props: { ...b.props, html: sanitizeRichText(b.props.html) } };
      case "hero":
        return b.props.bodyHtml === undefined
          ? b
          : { ...b, props: { ...b.props, bodyHtml: sanitizeRichText(b.props.bodyHtml) } };
      case "textbox":
        return { ...b, props: { ...b.props, html: sanitizeRichText(b.props.html) } };
      case "rawhtml":
        return { ...b, props: { html: limpiarHtmlCampana(b.props.html) } };
      default:
        return b;
    }
  });
}
