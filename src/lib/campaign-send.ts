import "server-only";
import { Resend } from "resend";
import {
  getCampaign,
  updateCampaign,
  setCampaignStatus,
  claimCampaignForSending,
  insertCampaignRecipients,
  listDueScheduledCampaigns,
} from "./campaigns";
import { listEmailableLeads, type LeadRow } from "./imagina-leads";
import { renderCampaignEmail } from "./campaign-render";
import { mintUnsubscribeToken } from "./unsubscribe-token";
import { blocksSchema, DEFAULT_STYLE, getHtmlPropio, type Block } from "./campaign-blocks";
import { htmlCampanaVacio } from "./campaign-html";
import { formatFromHeader, DEFAULT_SENDER_NAME } from "./email-from";
import { sanitizePreheader } from "./email-preheader";
import { MODULO_CAMPANAS, remitentesDeMarca, tieneModulo } from "./ventas/campanas";
import { getMarcaPorId } from "./ventas/db";
import { listEmailableLeadsDeMarca } from "./ventas/leads-web";

const SITE = "https://www.dinkbit.es";
const BATCH_SIZE = 100;

/** Remitentes autorizados para envío de campañas. Lista blanca — nunca se
 *  manda con un `from` fuera de este conjunto. */
export const ALLOWED_SENDERS = (process.env.CAMPAIGN_SENDERS ?? "hola@dinkbit.es")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

/** Filtro de emailable en código — defensa en profundidad además del filtro
 *  ya aplicado por `listEmailableLeads` en la query. */
function isEmailableLead(lead: LeadRow): lead is LeadRow & { email: string } {
  if (lead.consent !== true) return false;
  if (!lead.email) return false;
  const status = lead.email_status ?? "";
  return status !== "bounced" && status !== "complained";
}

function buildUnsubscribeUrl(leadId: string): string {
  const token = mintUnsubscribeToken(leadId);
  return `${SITE}/api/unsubscribe?id=${leadId}&token=${token}`;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function validateCampaign(
  campaign: {
    subject: string | null;
    from_email: string | null;
    from_name?: string | null;
    preheader?: string | null;
    blocks: unknown;
  },
  remitentes: readonly string[] = ALLOWED_SENDERS,
):
  | { ok: true; subject: string; from: string; preheader: string; blocks: Block[] }
  | { ok: false; error: string } {
  const subject = campaign.subject?.trim();
  if (!subject) return { ok: false, error: "missing_subject" };
  if (!campaign.from_email || !remitentes.includes(campaign.from_email.trim().toLowerCase())) {
    return { ok: false, error: "from_email_not_allowed" };
  }
  const parsed = blocksSchema.safeParse(campaign.blocks);
  if (!parsed.success || parsed.data.length === 0) {
    return { ok: false, error: "invalid_blocks" };
  }
  const propio = getHtmlPropio(parsed.data);
  if (propio !== null && htmlCampanaVacio(propio)) return { ok: false, error: "invalid_blocks" };
  // La dirección está en lista blanca, pero el nombre lo escribe una persona:
  // se limpia aquí (y no solo al guardarlo) para que ninguna fila antigua ni
  // ninguna escritura directa en la base pueda colar una cabecera partida.
  const from = formatFromHeader(campaign.from_name, campaign.from_email, DEFAULT_SENDER_NAME);
  // Vacío es una respuesta válida: el render cae entonces a la primera línea
  // del cuerpo, que es mejor vista previa que repetir el asunto.
  const preheader = sanitizePreheader(campaign.preheader);
  return { ok: true, subject, from, preheader, blocks: parsed.data };
}

function getResendClient(): Resend {
  return new Resend(process.env.RESEND_API_KEY ?? "");
}

/** Error de `sendCampaign` cuando otro envío (manual o del cron) ya tiene la
 *  campaña, o está programada y se intenta mandar a mano. */
export const CAMPAIGN_NOT_CLAIMABLE = "campaign_not_claimable";

/**
 * De quién es la campaña y, por tanto, a quién puede ir y desde qué remitentes.
 * Lo decide la marca guardada en la campaña, no la pantalla desde la que se
 * pulsa: así ni el cron ni el /panel viejo pueden mandar una campaña de una
 * marca a los leads de otra. Sin marca (las de antes de 2026-10-16, o sin la
 * migración) es de dinkbit, como siempre.
 */
export async function contextoDeEnvio(campaign: { marca_id?: string | null }): Promise<
  | { ok: true; remitentes: readonly string[]; destinatarios: () => Promise<LeadRow[]> }
  | { ok: false; error: "marca_not_found" | "modulo_inactivo" }
> {
  if (!campaign.marca_id) return { ok: true, remitentes: ALLOWED_SENDERS, destinatarios: () => listEmailableLeads() };
  const marcaId = campaign.marca_id;
  let marca: Awaited<ReturnType<typeof getMarcaPorId>>;
  try {
    marca = await getMarcaPorId(marcaId);
  } catch (error) {
    console.error("[campaign-send] no se pudo leer la marca de la campaña", error);
    marca = null;
  }
  if (!marca) return { ok: false, error: "marca_not_found" };
  if (!tieneModulo(marca, MODULO_CAMPANAS)) return { ok: false, error: "modulo_inactivo" };
  return {
    ok: true,
    remitentes: remitentesDeMarca(marca, ALLOWED_SENDERS),
    destinatarios: () => listEmailableLeadsDeMarca(marcaId),
  };
}

/** Envía una campaña por lotes de 100 a los leads indicados, tras filtrar por
 *  consentimiento/email/no-rebote. Best-effort por lote: un lote que falla se
 *  registra como `failed` sin abortar el resto.
 *
 *  `scheduled: true` es el envío del cron: solo coge campañas programadas. Sin
 *  él, solo borradores o campañas que fallaron — nunca una programada, que
 *  saldría dos veces. */
export async function sendCampaign(
  campaignId: string,
  leadIds: string[],
  opts: { scheduled?: boolean } = {},
): Promise<{ ok: boolean; sent: number; skipped: number; error?: string }> {
  const campaign = await getCampaign(campaignId);
  if (!campaign) return { ok: false, sent: 0, skipped: 0, error: "campaign_not_found" };

  const contexto = await contextoDeEnvio(campaign);
  if (!contexto.ok) return { ok: false, sent: 0, skipped: 0, error: contexto.error };

  const validated = validateCampaign(campaign, contexto.remitentes);
  if (!validated.ok) return { ok: false, sent: 0, skipped: 0, error: validated.error };
  const { subject, from, preheader, blocks } = validated;

  // Guard contra doble envío: un reintento (doble clic, doble llamada) sobre una
  // campaña ya enviada no debe volver a mandar los emails.
  if (campaign.status === "sent") {
    return { ok: false, sent: 0, skipped: 0, error: "La campaña ya fue enviada." };
  }

  const claimed = await claimCampaignForSending(
    campaignId,
    opts.scheduled ? ["scheduled"] : ["draft", "failed"],
  );
  if (!claimed) return { ok: false, sent: 0, skipped: 0, error: CAMPAIGN_NOT_CLAIMABLE };

  const wanted = new Set(leadIds);
  const allEmailable = await contexto.destinatarios();
  // Una campaña programada antes de unificar el CRM guarda ids de imagina_leads:
  // el lead migrado los conserva como alternativos.
  const emailable = allEmailable.filter(
    (lead) => (wanted.has(lead.id) || (lead.ids_alternativos ?? []).some((id) => wanted.has(id))) && isEmailableLead(lead),
  );
  const skipped = leadIds.length - emailable.length;

  const resend = getResendClient();
  let sent = 0;

  for (const batch of chunk(emailable, BATCH_SIZE)) {
    const payloads = batch.map((lead) => {
      const { html, text } = renderCampaignEmail(blocks, DEFAULT_STYLE, {
        preheader,
        unsubscribeUrl: buildUnsubscribeUrl(lead.id),
      });
      return { from, to: lead.email as string, subject, html, text };
    });

    try {
      const { data, error } = await resend.batch.send(payloads);
      if (error) {
        console.error("[campaign-send] batch error:", error);
        await insertCampaignRecipients(
          batch.map((lead) => ({
            campaign_id: campaignId,
            lead_id: lead.id,
            email: lead.email as string,
            status: "failed",
          })),
        );
        continue;
      }
      const results = data?.data ?? [];
      await insertCampaignRecipients(
        batch.map((lead, idx) => ({
          campaign_id: campaignId,
          lead_id: lead.id,
          email: lead.email as string,
          message_id: results[idx]?.id ?? null,
          status: "sent",
        })),
      );
      sent += batch.length;
    } catch (err) {
      console.error("[campaign-send] batch threw:", err);
      await insertCampaignRecipients(
        batch.map((lead) => ({
          campaign_id: campaignId,
          lead_id: lead.id,
          email: lead.email as string,
          status: "failed",
        })),
      );
    }
  }

  await setCampaignStatus(campaignId, "sent");
  await updateCampaign(campaignId, { recipients_total: sent, sent_at: new Date().toISOString() });

  return { ok: true, sent, skipped };
}

/** Lo que ejecuta el cron: manda, una detrás de otra, las campañas programadas
 *  cuya hora ya llegó. Si una no se puede enviar (le borraron el asunto, el
 *  remitente ya no está permitido…) se marca `failed`: así aparece como Error
 *  en el panel en vez de reintentarse cada cinco minutos. */
export async function sendDueScheduledCampaigns(
  now: Date = new Date(),
): Promise<{ id: string; ok: boolean; sent: number; skipped: number; error?: string }[]> {
  const due = await listDueScheduledCampaigns(now.toISOString());
  const results = [];
  for (const campaign of due) {
    const res = await sendCampaign(campaign.id, campaign.scheduled_lead_ids ?? [], {
      scheduled: true,
    });
    // Perder la carrera no es un fallo: otra ejecución la está enviando.
    if (!res.ok && res.error !== CAMPAIGN_NOT_CLAIMABLE) {
      await setCampaignStatus(campaign.id, "failed");
    }
    results.push({ id: campaign.id, ...res });
  }
  return results;
}

/** Envío de prueba a direcciones sueltas (QA de plantilla). No toca el CRM ni
 *  `campaign_recipients`. */
export async function sendCampaignTest(input: {
  subject: string;
  from_email: string;
  from_name?: string | null;
  preheader?: string | null;
  blocks: unknown;
  toEmails: string[];
  /** Remitentes de la marca (ver `contextoDeEnvio`); sin ellos, la lista global. */
  remitentes?: readonly string[];
}): Promise<{ ok: boolean; error?: string }> {
  const validated = validateCampaign(
    {
      subject: input.subject,
      from_email: input.from_email,
      from_name: input.from_name,
      preheader: input.preheader,
      blocks: input.blocks,
    },
    input.remitentes,
  );
  if (!validated.ok) return { ok: false, error: validated.error };
  if (input.toEmails.length === 0) return { ok: false, error: "no_recipients" };

  const { html, text } = renderCampaignEmail(validated.blocks, DEFAULT_STYLE, {
    preheader: validated.preheader,
    unsubscribeUrl: `${SITE}/api/unsubscribe?id=test&token=test`,
  });

  const resend = getResendClient();
  const payloads = input.toEmails.map((to) => ({
    from: validated.from,
    to,
    subject: validated.subject,
    html,
    text,
  }));

  try {
    const { error } = await resend.batch.send(payloads);
    if (error) {
      console.error("[campaign-send] test send error:", error);
      return { ok: false, error: "send_failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("[campaign-send] test send threw:", err);
    return { ok: false, error: "send_threw" };
  }
}
