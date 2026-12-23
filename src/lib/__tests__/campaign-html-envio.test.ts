import { describe, expect, test } from "vitest";
import { blocksSchema, DEFAULT_FOOTER_BLOCK, DEFAULT_STYLE, getHtmlPropio, setHtmlPropio, type Block } from "../campaign-blocks";
import { MAX_HTML_CAMPANA } from "../campaign-html";
import { renderCampaignEmail } from "../campaign-render";
import { validateCampaign } from "../campaign-send";

const bloques: Block[] = [{ id: "a", type: "paragraph", props: { text: "Texto del bloque" } }, DEFAULT_FOOTER_BLOCK];
const campana = (blocks: unknown) => validateCampaign({ subject: "Hola", from_email: "hola@dinkbit.es", blocks }, ["hola@dinkbit.es"]);

describe("campaña con HTML propio", () => {
  test("el correo es solo ese HTML, sin el marco de la casa", () => {
    const { html, text } = renderCampaignEmail(setHtmlPropio(bloques, "<h1>Mío</h1>"), DEFAULT_STYLE, { unsubscribeUrl: "https://a.es/baja" });
    expect(html).toContain("<h1>Mío</h1>");
    expect(html).toContain("https://a.es/baja");
    expect(html).not.toContain("Texto del bloque");
    expect(html).not.toContain("border-top:6px");
    expect(text).toMatch(/^Mío/);
  });

  test("al volver a los bloques siguen estando", () => {
    const con = setHtmlPropio(bloques, "<p>x</p>");
    expect(getHtmlPropio(con)).toBe("<p>x</p>");
    expect(setHtmlPropio(con, "<p>y</p>")).toHaveLength(3);
    expect(setHtmlPropio(con, null)).toEqual(bloques);
  });

  test("vacío no se puede enviar; con contenido sí", () => {
    expect(campana(setHtmlPropio(bloques, "  "))).toEqual({ ok: false, error: "invalid_blocks" });
    expect(campana(setHtmlPropio([], "<p>Hola</p>")).ok).toBe(true);
  });

  test("hay un tope de tamaño", () => {
    expect(blocksSchema.safeParse(setHtmlPropio([], "a".repeat(MAX_HTML_CAMPANA + 1))).success).toBe(false);
  });
});
