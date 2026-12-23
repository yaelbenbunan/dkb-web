"use client";

import { useEffect, useRef, useState } from "react";
import { useAccionesCampana } from "./AccionesCampana";
import { blocksSchema, DEFAULT_STYLE, getHtmlPropio, type Block, type CampaignStyle } from "@/lib/campaign-blocks";
import { DEFAULT_SENDER_NAME, isValidSenderName, sanitizeSenderName } from "@/lib/email-from";
import {
  MAX_PREHEADER_LENGTH,
  RECOMMENDED_MAX_LENGTH,
  RECOMMENDED_MIN_LENGTH,
  preheaderLengthHint,
  sanitizePreheader,
} from "@/lib/email-preheader";
import type { CampaignRow, EmailTemplateRow } from "@/lib/campaigns";
import type { LeadRow } from "@/lib/imagina-leads";
import { AvisosHtml } from "./HtmlDesign";
import { PreviewFrame } from "./PreviewFrame";
import { StepConcept } from "./StepConcept";
import { StepDesign } from "./StepDesign";
import { StepRecipients } from "./StepRecipients";
import { StepSend } from "./StepSend";

export type WizardStep = 1 | 2 | 3 | 4;

const STEPS: { step: WizardStep; label: string }[] = [
  { step: 1, label: "Concepto" },
  { step: 2, label: "Diseño" },
  { step: 3, label: "Destinatarios" },
  { step: 4, label: "Enviar" },
];

const SAVE_DEBOUNCE_MS = 600;

function parseInitialBlocks(raw: unknown): Block[] {
  const parsed = blocksSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function CampaignWizard({
  campaign,
  templates,
  emailableLeads,
}: {
  campaign: CampaignRow;
  templates: EmailTemplateRow[];
  emailableLeads: LeadRow[];
}) {
  const initialBlocks = parseInitialBlocks(campaign.blocks);
  const acciones = useAccionesCampana();
  const remitentePorDefecto = acciones.remitentes[0] ?? "hola@dinkbit.es";
  const [step, setStep] = useState<WizardStep>(initialBlocks.length > 0 ? 2 : 1);
  const [blocks, setBlocksState] = useState<Block[]>(initialBlocks);
  const [style] = useState<CampaignStyle>(DEFAULT_STYLE);
  const [subject, setSubject] = useState(campaign.subject ?? "");
  const [fromEmail, setFromEmail] = useState(campaign.from_email ?? remitentePorDefecto);
  const [fromName, setFromName] = useState(campaign.from_name ?? "");
  const [preheader, setPreheader] = useState(campaign.preheader ?? "");
  const [name, setName] = useState(campaign.name ?? "");
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());

  const [saveError, setSaveError] = useState<string | null>(null);
  const htmlPropio = getHtmlPropio(blocks);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const parsed = blocksSchema.safeParse(campaign.blocks);
    setBlocksState(parsed.success ? parsed.data : []);
    // depend on updated_at so it re-syncs whenever the server row changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign.updated_at]);

  const goTo = (next: WizardStep) => {
    // Persist name/subject/fromEmail before navigating away from a step where
    // they can be edited — the details row is shown on every step, but only
    // steps 1-3 are "before send", so this is a good boundary to flush.
    if (step >= 1 && step <= 3) {
      void acciones.guardarDatos(campaign.id, name, subject, fromEmail, fromName, preheader);
    }
    setStep(next);
  };

  const setBlocks = (next: Block[]) => {
    setBlocksState(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      acciones
        .guardarBloques(campaign.id, JSON.stringify(next))
        .then((res) => setSaveError(res.ok ? null : res.error || "No se pudo guardar el diseño."))
        .catch(() => setSaveError("No se pudo guardar el diseño. Revisa la conexión y vuelve a tocarlo."));
    }, SAVE_DEBOUNCE_MS);
  };

  // Lo que va a ver quien reciba el correo, calculado con las mismas reglas que
  // aplica el servidor al enviar: nombre limpio, y el de por defecto si está vacío.
  const cleanFromName = sanitizeSenderName(fromName) || DEFAULT_SENDER_NAME;
  const fromPreview = `${cleanFromName} <${fromEmail.trim() || remitentePorDefecto}>`;
  const nameWarning = !isValidSenderName(fromName);

  // Contador del texto previo: cuenta lo que se va a guardar de verdad (ya
  // limpio), no lo que hay tecleado con espacios de más.
  const cleanPreheader = sanitizePreheader(preheader);
  const preheaderHint = preheaderLengthHint(preheader);
  const PREHEADER_HINT: Record<typeof preheaderHint, { color: string; text: string }> = {
    vacio: {
      color: "#94a3b8",
      text: "Si lo dejas vacío se usará la primera línea del correo.",
    },
    corto: {
      color: "#b45309",
      text: `Se queda corto: a partir de ${RECOMMENDED_MIN_LENGTH} caracteres se aprovecha mejor la bandeja.`,
    },
    ok: { color: "#16a34a", text: "Longitud ideal para móvil." },
    largo: {
      color: "#b45309",
      text: `Los móviles cortan a partir de ${RECOMMENDED_MAX_LENGTH} caracteres.`,
    },
  };

  const stepIndex = STEPS.findIndex((s) => s.step === step);
  const canGoPrev = stepIndex > 0;
  const canGoNext = stepIndex < STEPS.length - 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 12,
          padding: "12px 16px",
        }}
      >
        {STEPS.map((s, i) => (
          <div key={s.step} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => goTo(s.step)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: 6,
                color: s.step === step ? "#187bef" : "#64748b",
                fontWeight: s.step === step ? 700 : 500,
                fontSize: 13,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  background: s.step === step ? "#187bef" : "#e2e8f0",
                  color: s.step === step ? "#fff" : "#475569",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {s.step}
              </span>
              {s.label}
            </button>
            {i < STEPS.length - 1 && (
              <span style={{ color: "#cbd5e1", fontSize: 13 }}>·</span>
            )}
          </div>
        ))}
      </div>

      <div
        style={{
          display: "flex",
          gap: 16,
          flexWrap: "wrap",
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 12,
          padding: "14px 16px",
        }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 180px", fontSize: 12, color: "#64748b" }}>
          Nombre interno
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Newsletter julio"
            style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, color: "#0f172a" }}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px", fontSize: 12, color: "#64748b" }}>
          Asunto
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Asunto del email"
            style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, color: "#0f172a" }}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 200px", fontSize: 12, color: "#64748b" }}>
          Nombre del remitente
          <input
            value={fromName}
            onChange={(e) => setFromName(e.target.value)}
            placeholder={DEFAULT_SENDER_NAME}
            maxLength={64}
            style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, color: "#0f172a" }}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 180px", fontSize: 12, color: "#64748b" }}>
          Email de envío
          <input
            value={fromEmail}
            onChange={(e) => setFromEmail(e.target.value)}
            placeholder={remitentePorDefecto}
            list="remitentes-campana"
            style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, color: "#0f172a" }}
          />
          <datalist id="remitentes-campana">
            {acciones.remitentes.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <label
          style={{ display: "flex", flexDirection: "column", gap: 4, flexBasis: "100%", fontSize: 12, color: "#64748b" }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            Texto previo / Preheader
            <span
              title="Texto corto que aparece junto al asunto en la bandeja de entrada de dispositivos móviles. Si no lo rellenas, el cliente de correo repite el asunto o arrastra el principio del mensaje."
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 15,
                height: 15,
                borderRadius: "50%",
                border: "1px solid #cbd5e1",
                color: "#94a3b8",
                fontSize: 10,
                fontWeight: 700,
                cursor: "help",
              }}
            >
              ?
            </span>
            <span style={{ marginLeft: "auto", color: PREHEADER_HINT[preheaderHint].color, fontWeight: 600 }}>
              {cleanPreheader.length} · recomendado {RECOMMENDED_MIN_LENGTH}–{RECOMMENDED_MAX_LENGTH}
            </span>
          </span>
          <input
            value={preheader}
            onChange={(e) => setPreheader(e.target.value)}
            placeholder="Ej: Dos plazas libres en mayo — te contamos cómo las aprovechamos"
            maxLength={MAX_PREHEADER_LENGTH}
            style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, color: "#0f172a" }}
          />
          <span style={{ fontSize: 12, color: PREHEADER_HINT[preheaderHint].color }}>
            Texto corto que se ve junto al asunto en la bandeja de entrada del móvil.{" "}
            {PREHEADER_HINT[preheaderHint].text}
          </span>
        </label>
        <p style={{ flexBasis: "100%", margin: 0, fontSize: 12, color: nameWarning ? "#b45309" : "#94a3b8" }}>
          {nameWarning
            ? "Se quitarán los caracteres que no valen en una cabecera de email: "
            : "En la bandeja de entrada se verá: "}
          <strong style={{ color: nameWarning ? "#b45309" : "#475569" }}>{fromPreview}</strong>
        </p>
      </div>

      <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div
          style={{
            flex: "1 1 420px",
            minWidth: 320,
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            padding: 20,
          }}
        >
          {saveError && (
            <p role="alert" style={{ margin: "0 0 16px", fontSize: 13, color: "#b91c1c" }}>
              {saveError}
            </p>
          )}
          {step === 4 && htmlPropio !== null && <AvisosHtml html={htmlPropio} soloAvisos />}
          {step === 1 && (
            <StepConcept
              campaignId={campaign.id}
              templates={templates}
              blocks={blocks}
              setBlocks={setBlocks}
              goTo={goTo}
            />
          )}
          {step === 2 && (
            <StepDesign campaignId={campaign.id} blocks={blocks} setBlocks={setBlocks} />
          )}
          {step === 3 && (
            <StepRecipients
              campaignId={campaign.id}
              emailableLeads={emailableLeads}
              selected={selectedLeadIds}
              setSelected={setSelectedLeadIds}
              subject={subject}
              fromEmail={fromEmail}
            />
          )}
          {step === 4 && (
            <StepSend
              campaignId={campaign.id}
              status={campaign.status}
              scheduledAt={campaign.scheduled_at ?? null}
              scheduledCount={campaign.scheduled_lead_ids?.length ?? 0}
              sentAt={campaign.sent_at}
              recipientsTotal={campaign.recipients_total ?? 0}
              subject={subject}
              fromEmail={fromEmail}
              fromName={fromName}
              preheader={cleanPreheader}
              selectedCount={selectedLeadIds.size}
              selectedIds={[...selectedLeadIds]}
            />
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginTop: 24,
              paddingTop: 16,
              borderTop: "1px solid #e2e8f0",
            }}
          >
            <button
              type="button"
              onClick={() => canGoPrev && goTo(STEPS[stepIndex - 1].step)}
              disabled={!canGoPrev}
              style={{
                background: "none",
                border: "1px solid #e2e8f0",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 13,
                fontWeight: 600,
                color: "#334155",
                cursor: canGoPrev ? "pointer" : "not-allowed",
                opacity: canGoPrev ? 1 : 0.5,
              }}
            >
              ← Anterior
            </button>
            <button
              type="button"
              onClick={() => canGoNext && goTo(STEPS[stepIndex + 1].step)}
              disabled={!canGoNext}
              style={{
                background: "#187bef",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 13,
                fontWeight: 600,
                color: "#fff",
                cursor: canGoNext ? "pointer" : "not-allowed",
                opacity: canGoNext ? 1 : 0.5,
              }}
            >
              Siguiente →
            </button>
          </div>
        </div>

        <div style={{ flex: "1 1 420px", minWidth: 320 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: "#64748b", margin: "0 0 8px" }}>
            Previsualización
          </p>
          <PreviewFrame blocks={blocks} style={style} preheader={preheader} />
        </div>
      </div>
    </div>
  );
}
