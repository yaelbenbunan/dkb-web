# «Tu web gratis» — secuencia y formulario corto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Secuencia de WhatsApp con filtros para la campaña «Tu web gratis» y formulario público corto `/tu-web-gratis` que se une al lead.

**Architecture:** Motor de secuencias existente (`src/lib/ventas/secuencias.ts`, `src/lib/whatsapp/procesar.ts`) + página pública Next App Router con server actions y subida firmada a Supabase Storage.

**Tech Stack:** Next 16, TypeScript, zod, Supabase JS, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-web-gratis-ctwa-design.md` (textos de la secuencia literales).

## Global Constraints
- Worktree `/Users/yaelbenbunan/Documents/CLAUDE/dkb-web-webgratis`, rama `feat/web-gratis-ctwa` (desde origin/main). `npm ci --cache /private/tmp/claude-501/-Users-yaelbenbunan-Documents-CLAUDE-dkb-web/5623ed9e-73ad-4b1c-96be-be4ffc512d42/scratchpad/npm-cache --legacy-peer-deps` antes de la tarea 1.
- Sin SQL nuevo. Todo lo que dependa de columnas recientes (`extra`) degrada a nota de actividad.
- Textos de la secuencia exactamente como en el spec. Botones ≤ 20 caracteres.
- Marca `dinkbit` (`MARCA_DINKBIT_SLUG`). Nada se escribe en producción desde el código de los tests ni del agente: el script lo ejecuta Yael.
- Comentarios y commits en español, terminando en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
- Quien pulsa «Lo dejo aquí» o «Solo estoy mirando» no crea lead (test de ruta).
- Formulario con teléfono de un lead existente → se une a ese lead, no duplica (test).
- Ruta de archivo manipulada (otro prefijo, `..`) → rechazada (test).
- Bot de spam (honeypot o envío instantáneo) → descartado sin crear lead (test).
- Sin columna `extra` → los datos van a nota y nada rompe (test).

---

### Task 1: `campo_lead` web/redes y la secuencia como datos
**Files:** `src/lib/ventas/secuencias.ts`, donde se aplica `campo_lead` (procesar/ejecución), editor de secuencias (opción en el desplegable), nuevo `src/lib/ventas/secuencias/web-gratis.ts` (o `src/lib/ventas/secuencia-web-gratis.ts`) exportando `SECUENCIA_WEB_GRATIS: Secuencia` y `NOMBRE_SECUENCIA_WEB_GRATIS = "Tu web gratis · Black Friday"`, `scripts/secuencia-web-gratis.mjs` (inserta como borrador en la marca dinkbit si no existe una con ese nombre; imprime el id), tests.
- [ ] Tests que fallan: `parsearSecuencia(SECUENCIA_WEB_GRATIS)` ok; recorrido «Lo dejo aquí» y «Solo estoy mirando» → terminan sin `crear_lead`; «Cuanto antes»/«En 1-3 meses» → ruta con `crear_lead`; `campo_lead: "web"` escribe `lead.web`; `campo_lead: "redes"` escribe `extra.redes` y, sin columna, una nota.
- [ ] Implementar; el valor de «tipo» y «cuando» se guarda con el mecanismo existente más adecuado (documentar la elección).
- [ ] `npm test` + typecheck; commit `feat(secuencias): campos web y redes, y la secuencia «Tu web gratis»`.

### Task 2: Formulario `/tu-web-gratis`
**Files:** `src/app/(landing)/tu-web-gratis/page.tsx` (o el grupo de rutas público que corresponda) + componente cliente, `src/lib/requisitos-web.ts` (validación zod pura, `construirRutaRequisitos`, `rutaEsDeRequisitos`), `src/lib/requisitos-web-action.ts` (server actions `pedirSubidaRequisitosAction`, `enviarRequisitosAction`), tests.
- [ ] Tests que fallan: validación (obligatorios, teléfono, honeypot, tiempo mínimo), ruta manipulada rechazada, lead existente por teléfono → actualiza + nota (no crea), sin lead → crea con `origen_detalle` «tu-web-gratis», sin `extra` → nota, aviso a Paula llamado.
- [ ] Implementar (bucket `altas-clientes`, prefijo `requisitos-web/<uuid>/`; máx. logo 1 + fotos 5, 20 MB c/u, imágenes/SVG/PDF); `noindex`; sin GTM; página de gracias. Datos visibles en la ficha del lead (enlaces firmados).
- [ ] `npm test` + typecheck + lint (sin errores nuevos) + `npm run build`; commit `feat(web): formulario corto «Tu web gratis» que se une al lead`.

### Task 3: Verificación y entrega
- [ ] `npm run dev`: abrir `/tu-web-gratis` en el navegador, comprobar contraste/legibilidad en móvil y escritorio, envío sin archivos con un teléfono de prueba contra la BD real SOLO si Yael lo autoriza; si no, solo hasta la validación.
- [ ] Simulador del panel: recorrer la secuencia (si se puede en local).
- [ ] Merge a main (push) y entregar a Yael el comando del script.
