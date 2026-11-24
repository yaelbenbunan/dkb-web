# Ficha automática, archivos del cliente y sección Web del alta — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Al pasar un lead de Dinkbit a «Cliente» se crea su ficha con lo que sabemos; la ficha gana archivos (con presupuesto en PDF), edición y notas; el alta gana servicios y una sección «Web» condicionada.

**Architecture:** Next.js App Router (server components + server actions), Supabase con service role (`src/lib/ventas/db.ts`, `src/lib/altas/db.ts`), Storage privado con subida directa por URL firmada. Todo lo que dependa de la migración nueva degrada a «como antes» con aviso (`tolerarMigracionPendiente`, códigos `FALTA_EN_LA_BASE`).

**Tech Stack:** Next 16, React, TypeScript, zod, Supabase JS, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-24-fichas-automaticas-design.md` (leer entero, incluida «Respuestas a la revisión»).

## Global Constraints

- Worktree `../dkb-web-fichas`, rama `feat/fichas-automaticas`. Antes de la tarea 1: `npm ci` (no hay node_modules).
- Comandos: `npm test` (vitest run), `npm run typecheck`, `npm run lint`, `npm run build`.
- SQL único y manual: `docs/sql/2026-11-24-fichas-automaticas.sql`, idempotente, en transacción, solo añade; termina con `notify pgrst, 'reload schema';` y una consulta de comprobación comentada. Yael lo ejecuta; no se despliega sin el resultado de la comprobación.
- Constante `SQL_FICHAS_AUTO = "docs/sql/2026-11-24-fichas-automaticas.sql"` en `src/lib/ventas/db.ts`; todo aviso de migración pendiente la cita.
- Solo la marca con slug `MARCA_DINKBIT_SLUG` (`"dinkbit"`) crea fichas automáticas.
- Permisos: todo lo nuevo con `requireUsuaria("equipo")` / `accesoMarcaAccion` (admin y comercial). El rol `cliente` no ve Archivos, notas, presupuesto ni edición. Las acciones de alta existentes pasan de `"admin"` a `"equipo"`.
- Bucket nuevo privado `fichas-clientes`, 50 MB por archivo. Carpetas: `admin`, `assets`, `entregables`.
- Textos de interfaz en español, tono del panel actual. Estilos con `_componentes/estilos`.
- Comentarios y mensajes de commit en español, terminando en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Mover a «Cliente», atrás y otra vez a «Cliente» (o dos clics a la vez) → una sola ficha. Test en tarea 2 (choque del índice único tratado como «ya existía»).
- Migración sin ejecutar → mover leads, ver la ficha y enviar un alta funcionan igual que hoy. Tests de tolerancia en tareas 2, 4 y 7.
- Subida de archivos con ruta manipulada (de otra marca, otra carpeta, `../`) → rechazada. Test en tarea 5.
- Alta con servicios sin `web` que recibe respuestas de la sección Web → se descartan en el servidor. Test en tarea 7.
- El cliente reenvía el alta después de que el equipo la editara → imposible mientras el enlace siga desactivado. Test en tarea 8.

---

### Task 1: Migración SQL y acceso a datos

**Files:**
- Create: `docs/sql/2026-11-24-fichas-automaticas.sql`
- Modify: `src/lib/ventas/db.ts` (tipo `Marca`, funciones nuevas junto a `setServiciosMarca` ~l.751)
- Modify: `src/lib/altas/db.ts` (tipo `AltaCliente`, `crearAlta`, funciones nuevas)
- Test: `src/lib/__tests__/fichas-db.test.ts`

**Interfaces — Produces:**
- `Marca` gana `lead_origen_id?: string | null; notas_ficha?: string | null; notas_ficha_editadas_por?: string | null; notas_ficha_editadas_en?: string | null`.
- `AltaCliente` gana `servicios?: string[] | null; editada_por?: string | null; editada_en?: string | null; rellenada_por_equipo?: boolean`.
- `getMarcaPorLeadOrigen(leadId: string): Promise<Marca | null>` — null también sin la columna.
- `crearMarcaDesdeLead(m: { nombre: string; slug: string; leadId: string }): Promise<{ ok: true; marca: Marca } | { ok: false; error: string; yaExiste?: true }>` — `yaExiste` cuando choca el índice único de `lead_origen_id` (código 23505 sobre ese índice).
- `unirMarcaALead(marcaId: string, leadId: string): Promise<Escritura>` — solo si `lead_origen_id is null`.
- `setNotasFicha(marcaId: string, notas: string, usuariaId: string): Promise<Escritura>`.
- `listLeadsClienteSinFicha(marcaDinkbitId: string): Promise<Lead[]>` — leads en `cliente` de esa marca sin marca que los apunte.
- Altas: `crearAlta(a: { cliente; token; creadaPor; servicios?: string[]; marcaId?: string | null; rellenadaPorEquipo?: boolean; respuestas?: RespuestasAlta; enviadaEn?: string | null })`; `setServiciosAlta(altaId: string, servicios: string[]): Promise<Escritura>`; `guardarEdicionEquipo(altaId: string, respuestas: RespuestasAlta, usuariaId: string): Promise<Escritura>` (pone `editada_por`, `editada_en`, `activa=false` en la misma update).
- `ficha_archivos` (ver SQL) + en `src/lib/ventas/archivos-ficha-db.ts`: `listArchivosFicha(marcaId): Promise<{ estado: "ok"; archivos: ArchivoFicha[] } | { estado: "falta_migracion" }>`, `registrarArchivoFicha(a: Omit<ArchivoFicha, "id" | "created_at">)`, `borrarArchivoFicha(id, marcaId)`, `marcarPresupuesto(id: string | null, marcaId)`, `firmarSubidaFicha(ruta)`, `infoArchivoFicha(ruta)`, `firmarDescargasFicha(archivos)`, con `ArchivoFicha = { id; marca_id; carpeta: CarpetaFicha; nombre; ruta; bytes; tipo_mime; es_presupuesto; subido_por: string | null; created_at }`.

- [ ] **Step 1: Escribir el SQL.** Contenido exacto según el spec («Base de datos»): `ventas_marcas.lead_origen_id uuid references ventas_leads(id) on delete set null` + `create unique index if not exists ventas_marcas_lead_origen_unico on ventas_marcas(lead_origen_id) where lead_origen_id is not null`; `ventas_marcas.notas_ficha text check (char_length(notas_ficha) <= 20000)`, `notas_ficha_editadas_por uuid references ventas_usuarias(id) on delete set null`, `notas_ficha_editadas_en timestamptz`; `alta_clientes.servicios text[] not null default '{}'`, `editada_por uuid references ventas_usuarias(id) on delete set null`, `editada_en timestamptz`, `rellenada_por_equipo boolean not null default false`; tabla `ficha_archivos` (`carpeta` con check `in ('admin','assets','entregables')`, `ruta` única, `bytes bigint`, `es_presupuesto boolean not null default false`, índice único parcial `(marca_id) where es_presupuesto`, `marca_id ... on delete cascade`, RLS activado sin políticas); bucket `insert into storage.buckets (id, name, public, file_size_limit) values ('fichas-clientes','fichas-clientes', false, 52428800) on conflict (id) do nothing`. Comprobación: consulta que devuelva 9 columnas + 1 tabla + 1 bucket (escribir el `select` exacto).
- [ ] **Step 2: Tests que fallan** en `fichas-db.test.ts` (mock de `getSupabaseAdmin` como en `altas-db.test.ts`): `crearMarcaDesdeLead` con error `{ code: "23505", message: "...ventas_marcas_lead_origen_unico..." }` → `{ ok:false, yaExiste:true }`; `getMarcaPorLeadOrigen` con error `42703` → `null`; `guardarEdicionEquipo` manda `activa:false`, `editada_por`, `editada_en`; `crearAlta` sin servicios no manda la clave `servicios` (para que funcione sin migración) y con servicios sí.
- [ ] **Step 3: `npm test -- fichas-db`** → FAIL.
- [ ] **Step 4: Implementar** las funciones listadas (mismo estilo `comprobar`/`escritura`/`escrituraFichas`; los avisos de migración citan `SQL_FICHAS_AUTO`).
- [ ] **Step 5: `npm test -- fichas-db`** → PASS; `npm run typecheck` limpio.
- [ ] **Step 6: Commit** `feat(panel): SQL y acceso a datos de fichas automáticas, archivos y servicios del alta`.

### Task 2: Ficha automática al pasar a Cliente

**Files:**
- Create: `src/lib/ventas/fichas.ts`
- Modify: `src/lib/ventas/servicios.ts` (`registrarLlamada` ~l.365, `cambiarFaseManual` ~l.411, `moverLead` ~l.429)
- Modify: `src/lib/whatsapp/procesar.ts` (~l.920, tras `registrarActividad` con `faseNueva: cambios.faseNueva`)
- Test: `src/lib/__tests__/ventas-fichas-auto.test.ts`; ampliar `ventas-servicios.test.ts`

**Interfaces:**
- Consumes: Task 1 (`getMarcaPorLeadOrigen`, `crearMarcaDesdeLead`), `getLead`, `getMarcaPorId`, `listMarcas`, `slugLibre`, `anclarAlCrear`, `getUsuaria`.
- Produces: `asegurarFichaDeLead(leadId: string, usuaria: Usuaria | null): Promise<FichaDeLead>` con `type FichaDeLead = { estado: "creada" | "existia"; marca: Marca } | { estado: "no_aplica" } | { estado: "falta_migracion" } | { estado: "error"; error: string }`; `trasCambioDeFase(leadId: string, faseNueva: Fase | null | undefined, usuaria: Usuaria | null): Promise<FichaDeLead | null>` (null si `faseNueva !== "cliente"`; nunca lanza).
- `Escritura` de `cambiarFaseManual`/`moverLead`/`registrarLlamada` gana campo opcional `ficha?: { slug: string; nombre: string; creada: boolean }` cuando se creó o ya existía; `aviso?: string` si falló.

- [ ] **Step 1: Tests que fallan** (`ventas-fichas-auto.test.ts`, mocks de `@/lib/ventas/db` y `anclaje`):
  - lead de marca `dinkbit` en `cliente`, sin ficha → `crearMarcaDesdeLead({ nombre: lead.negocio, slug: <slugLibre>, leadId })`, `anclarAlCrear(usuaria, id)`, estado `creada`.
  - ya hay `getMarcaPorLeadOrigen` → `existia`, no crea.
  - `crearMarcaDesdeLead` devuelve `yaExiste` → relee y devuelve `existia`.
  - lead de otra marca (Hydrup) → `no_aplica`, no crea.
  - lead que no está en `cliente` → `no_aplica`.
  - `usuaria` null (bot) → crea y NO llama a `anclarAlCrear`.
  - `getMarcaPorLeadOrigen` sin columna → `falta_migracion`, no crea.
  - `trasCambioDeFase(id, "interesado", u)` → null sin consultas; si `asegurarFichaDeLead` lanza → `{ estado: "error" }`.
- [ ] **Step 2: Tests en `ventas-servicios.test.ts`:** `moverLead` a `cliente` OK → llama `trasCambioDeFase` y devuelve `ficha`; si `registrarActividad` falla → no llama; a `interesado` → no añade `ficha`.
- [ ] **Step 3: `npm test -- ventas-fichas-auto ventas-servicios`** → FAIL.
- [ ] **Step 4: Implementar** `fichas.ts` (`import "server-only"`) y engancharlo en los tres servicios y en `procesar.ts` (allí con `usuaria = null`, resultado solo a `console.error` si `error`).
- [ ] **Step 5:** tests → PASS; `npm test` entero sin regresiones (anotar el total).
- [ ] **Step 6: Commit** `feat(panel): un lead de Dinkbit que pasa a Cliente crea su ficha`.

### Task 3: Avisos, «Crear ficha» en el lead y «Unir al lead» en la ficha

**Files:**
- Create: `src/app/(site)/panel/acciones-fichas.ts`
- Modify: `src/app/(site)/panel/acciones-leads.ts` (`cambiarFaseAction` l.148, `moverLeadAction` l.161: pasar `ficha`/`aviso` al `ResultadoAccion`)
- Modify: `src/app/(site)/panel/(app)/[slug]/leads/[id]/page.tsx` + `AccionesLead.tsx` (botón «Crear ficha» / enlace «Ver ficha»)
- Modify: tablero (donde se pinta el resultado de `moverLeadAction`) para enseñar «Se ha creado la ficha de X» con enlace.
- Test: `src/lib/__tests__/ventas-acciones-fichas-auto.test.ts`

**Interfaces:**
- Consumes: Task 2 `asegurarFichaDeLead`; Task 1 `unirMarcaALead`, `listLeadsClienteSinFicha`.
- Produces: `crearFichaDeLeadAction(leadId: string): Promise<ResultadoAccion>` (redirige a `/panel/<slug>/ficha` si creada/existía); `unirFichaALeadAction(marcaId: string, leadId: string): Promise<ResultadoAccion>`. `ResultadoAccion` acepta `enlace?: { href: string; texto: string }` (añadir al tipo en `src/lib/ventas/resultado.ts` si no existe).

- [ ] **Step 1: Tests que fallan:** comercial puede `crearFichaDeLeadAction`; rol `cliente` → error de permiso; lead que no está en `cliente` → «Este lead aún no es cliente.»; `unirFichaALeadAction` con lead de otra marca o no-cliente → error; con ficha ya unida → error de `unirMarcaALead`.
- [ ] **Step 2:** `npm test -- ventas-acciones-fichas-auto` → FAIL.
- [ ] **Step 3: Implementar** acciones (`requireUsuaria("equipo")`, `revalidatePath("/panel", "layout")`) y UI: en el lead de Dinkbit en `cliente`, «Ver ficha» si existe, si no «Crear ficha».
- [ ] **Step 4:** tests → PASS.
- [ ] **Step 5: Commit** `feat(panel): crear ficha desde el lead y unir una ficha antigua a su lead`.

### Task 4: Ficha — bloque «Del lead» y notas

**Files:**
- Modify: `src/app/(site)/panel/(app)/[slug]/ficha/page.tsx`
- Create: `src/app/(site)/panel/(app)/[slug]/ficha/DelLead.tsx`, `NotasFicha.tsx`, `UnirLead.tsx`
- Modify: `src/app/(site)/panel/acciones-fichas.ts` (+ `guardarNotasFichaAction`)
- Test: `src/lib/__tests__/ficha-pagina.test.tsx`

**Interfaces:**
- Consumes: `getLead`, `listActividadLead`, `getUsuaria`, Task 1 `setNotasFicha`, `listLeadsClienteSinFicha`, Task 3 `unirFichaALeadAction`.
- Produces: `guardarNotasFichaAction(marcaId: string, _prev, fd: FormData): Promise<ResultadoAccion>` (campo `notas`, máx. 20 000 caracteres).

- [ ] **Step 1: Tests que fallan** (render del server component con mocks): con `lead_origen_id` pinta negocio, contacto, teléfono, email, ciudad, CIF, web, origen, quién lo llevaba (`asignada_a` → nombre), las 5 últimas actividades y enlace «Ver todo» a `/panel/dinkbit/leads/<id>`; sin `lead_origen_id` y con leads sin ficha → «Unir al lead»; marca sin la columna (`lead_origen_id` ausente) → no rompe y no enseña el bloque; notas con «Editado por <nombre> el <dd/mm>». `guardarNotasFichaAction` con 20 001 caracteres → error.
- [ ] **Step 2:** FAIL. **Step 3:** implementar en el orden del spec (Presupuesto lo añade la tarea 6). Enlace a WhatsApp: el mismo que usa la página del lead para su conversación. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(panel): la ficha enseña lo que sabemos del lead y tiene notas`.

### Task 5: Pestaña Archivos

**Files:**
- Create: `src/lib/ventas/archivos-ficha.ts` (puro), `src/app/(site)/panel/(app)/[slug]/archivos/page.tsx`, `SubirArchivos.tsx`, `ListaArchivos.tsx`
- Modify: `src/lib/ventas/rutas.ts` (`SeccionMarca` + `"archivos"`), `src/lib/ventas/espacios.ts` (grupo `ficha` → `secciones: ["ficha", "archivos"]`, `TEXTO_SECCION.archivos = "Archivos"`), `acciones-fichas.ts`
- Test: `src/lib/__tests__/archivos-ficha.test.ts`, `ventas-acciones-archivos.test.ts`; actualizar `ventas-espacios.test.ts`

**Interfaces:**
- Produces (puro): `CARPETAS_FICHA = ["admin","assets","entregables"] as const`, `type CarpetaFicha`, `TEXTO_CARPETA: Record<CarpetaFicha,string>` (Admin, Assets, Entregables), `MAX_BYTES_FICHA = 50*1024*1024`, `construirRutaFicha(marcaId, carpeta, nombre, uuid): string` = `<marcaId>/<carpeta>/<uuid>-<sanearNombreArchivo(nombre)>` (reusar `sanearNombreArchivo` de `altas/archivos.ts`), `rutaEsDeFicha(ruta: unknown, marcaId: string, carpeta: CarpetaFicha): boolean`, `validarArchivoFicha(nombre, tamano, tipo, { presupuesto: boolean })` (cualquier extensión; presupuesto solo `pdf`).
- Produces (acciones): `pedirSubidaFichaAction(marcaId, a: { carpeta; nombre; tamano; tipo; presupuesto: boolean }): Promise<{ ok: true; ruta: string; url: string } | { ok: false; error: string }>`; `confirmarArchivoFichaAction(marcaId, a: { carpeta; ruta; nombre; presupuesto: boolean }): Promise<ResultadoAccion>` (comprueba `rutaEsDeFicha` + `infoArchivoFicha` existe y ≤ 50 MB, registra fila, si `presupuesto` llama `marcarPresupuesto`); `borrarArchivoFichaAction(marcaId, id)`; `marcarPresupuestoAction(marcaId, id | null)`.

- [ ] **Step 1: Tests puros que fallan:** `rutaEsDeFicha` rechaza otra marca, otra carpeta, `..`, sin uuid, >300 chars; `validarArchivoFicha` acepta `.docx` y `.zip`, rechaza vacío y >50 MB, con `presupuesto:true` rechaza `.png`.
- [ ] **Step 2: Tests de acciones que fallan:** rol `cliente` → permiso; carpeta `"otra"` → error; `confirmar` con objeto inexistente → «no se llegó a subir»; con `presupuesto:true` y `.pdf` → llama `marcarPresupuesto`; `borrar` de un id de otra marca → error y no borra del bucket.
- [ ] **Step 3:** FAIL. **Step 4:** implementar; la página lista por carpeta (nombre, tamaño, fecha, quién, Descargar, Borrar con `confirm`, «Es el presupuesto») y, en Assets, «Del alta» de solo lectura con `firmarDescargas` del alta unida. Sin migración: aviso con `SQL_FICHAS_AUTO` y sin formulario. **Step 5:** PASS (+ `ventas-espacios` actualizado).
- [ ] **Step 6: Commit** `feat(panel): pestaña Archivos en la ficha del cliente`.

### Task 6: Tarjeta «Presupuesto» en la ficha

**Files:** Modify `ficha/page.tsx`; Create `ficha/Presupuesto.tsx`; Test: ampliar `ficha-pagina.test.tsx`.

**Interfaces:** Consumes `listArchivosFicha`, `firmarDescargasFicha` (Task 1). Visor: `<iframe src={urlFirmadaSinDownload} title="Presupuesto">` con altura 720 px + botón Descargar (URL con `download`). `firmarDescargasFicha` debe poder firmar con y sin `download` (parámetro `{ descargar: boolean }`).

- [ ] **Step 1: Tests que fallan:** con presupuesto → iframe con la URL firmada y enlace Descargar; sin presupuesto → «Sube el presupuesto en Archivos» con enlace a `/panel/<slug>/archivos`; sin migración → no aparece la tarjeta.
- [ ] **Step 2:** FAIL. **Step 3:** implementar arriba del todo. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(panel): el presupuesto se ve en la ficha`.

### Task 7: Servicios del alta, sección Web y «Crear alta» desde la ficha

**Files:**
- Modify: `src/lib/altas/preguntas.ts`, `src/lib/altas/archivos.ts`, `src/app/(alta)/alta/[token]/page.tsx`, `FormularioAlta.tsx`, `acciones.ts`, `src/app/(site)/panel/_componentes/DatosAlta.tsx`, `src/app/(site)/panel/(app)/altas/NuevaAltaForm.tsx`, `src/app/(site)/panel/acciones-altas.ts`, `ficha/page.tsx`
- Create: `src/lib/altas/servicios.ts`
- Test: actualizar `altas-respuestas.test.ts`, `altas-token-archivos.test.ts`, `altas-acciones.test.ts`, `altas-formulario.test.tsx`, `altas-panel.test.tsx`, `ventas-acciones-fichas.test.ts`

**Interfaces:**
- `SeccionAlta` gana `visibleSiServicio?: string`. Sección nueva `{ id: "web", titulo: "Web", visibleSiServicio: "web", campos: [...] }` justo después de «Identidad»/diseño, con los campos y tipos EXACTOS del spec (objetivo 7); ids: `logo_vectorial`, `logo_negativo`, `tipografias`, `cifras`, `testimonios`, `logos_clientes`, `logos_clientes_permiso`, `dominio`, `dns_gestor`, `contenido_migrar`, `whatsapp_web`, `email_avisos_leads`, `datos_registro_mercantil`, `email_privacidad`, `servicios_prioritarios_web`. Ninguno obligatorio. `logos_clientes_permiso` es `siNo` sin `visibleSi` (los archivos no van en las respuestas, así que no puede depender de ellos).
- `CAMPOS_ARCHIVO` gana `logo_vectorial` (`seccion: "web"`, `["svg","ai","eps"]`, «SVG, AI o EPS», máx. 5), `logo_negativo` (`seccion: "web"`, mismas extensiones que `logo`, máx. 5), `logos_clientes` (`seccion: "web"`, `["svg","png","jpg","jpeg","webp","pdf"]`, máx. 30).
- `seccionVisible(seccion: SeccionAlta, servicios: readonly string[]): boolean`; `leerRespuestasAlta(entrada: unknown, servicios: readonly string[] = []): LeidoAlta` — ignora (descarta) los campos de secciones no visibles; `camposVisibles(servicios)`.
- `serviciosEfectivos(alta: Pick<AltaCliente,"servicios">, marca: Pick<Marca,"servicios"> | null): string[]` en `src/lib/altas/servicios.ts` (los de la ficha si tiene alguno; si no, los del alta; limpiados con `limpiarServicios`).
- `crearAltaAction` lee casillas `servicios` (claves de `SERVICIOS`); `crearAltaDesdeFichaAction(marcaId: string): Promise<ResultadoAccion>` crea alta con `cliente = marca.nombre`, `marcaId`, servicios de la ficha y devuelve `enlace` al alta; `crearFichaDesdeAltaAction` y `vincularAltaAction` copian `alta.servicios` a la ficha si la ficha no tiene ninguno. Las tres con `requireUsuaria("equipo")`.
- `crearFichaDesdeAltaAction(altaId, { forzar?: boolean })`: si hay fichas sin alta con nombre parecido (`slugify` de uno contiene al otro) y no `forzar` → `{ ok:false, error, parecidas: {id, nombre}[] }`; la UI (`CrearFicha.tsx`) ofrece «Unir a esta» (`vincularAltaAction`) o «Crear otra igualmente».

- [ ] **Step 1: Tests que fallan:** `leerRespuestasAlta({ dominio: "x.es" }, [])` → sin `dominio`; con `["web"]` → con `dominio`; `email_avisos_leads: "no"` con `["web"]` → error de email; `validarArchivo("logo_vectorial","a.png",...)` → error «SVG, AI o EPS»; `serviciosEfectivos({servicios:["web"]},{servicios:[]})` → `["web"]`, `({servicios:["web"]},{servicios:["rrss"]})` → `["rrss"]`; `crearAltaAction` como comercial OK y guarda servicios; `crearFichaDesdeAltaAction` con parecida → `parecidas`, con `forzar` crea y copia servicios; formulario público sin `web` no pinta «Web», con `web` sí; `DatosAlta` pinta la sección Web solo si hay alguna respuesta o archivo de ella.
- [ ] **Step 2:** FAIL. **Step 3: Implementar.** La página pública calcula `serviciosEfectivos` (alta + marca unida vía `getMarcaPorId`) y los pasa a `FormularioAlta` (prop `servicios`) y `enviarAltaAction` los recalcula en el servidor (nunca del navegador). En la ficha, sin alta: botones «Crear alta» y «Rellenar nosotros» (este último lo implementa la tarea 8; aquí solo «Crear alta»). **Step 4:** PASS + `npm test` entero.
- [ ] **Step 5: Commit** `feat(altas): servicios en el alta, sección Web y alta creada desde la ficha`.

### Task 8: Editar el alta y «Rellenar nosotros»

**Files:**
- Create: `src/app/(site)/panel/(app)/[slug]/ficha/editar/page.tsx`, `EditarAlta.tsx`
- Modify: `acciones-altas.ts`, `ficha/page.tsx` (botón «Editar» + «Editado por … el …»; «Rellenar nosotros»)
- Test: `src/lib/__tests__/altas-edicion-equipo.test.ts`

**Interfaces:**
- `guardarAltaEquipoAction(marcaId: string, respuestas: unknown): Promise<ResultadoAccion>`: alta unida a la ficha; si no hay alta → crea una con `rellenadaPorEquipo: true`, `activa: false`, `enviadaEn: now`, `marcaId`, servicios de la ficha (eso es «Rellenar nosotros»); si hay alta sin enviar → error «El cliente aún no la ha enviado: espera a que lo haga o desactiva su enlace y rellénala vosotros.»; si enviada → `leerRespuestasAlta(respuestas, serviciosEfectivos)` y `guardarEdicionEquipo` (desactiva el enlace). Mensaje OK: «Guardado. El enlace del cliente queda desactivado para que no sustituya estos cambios.»
- `EditarAlta.tsx` reutiliza los componentes de campo de `FormularioAlta.tsx` (extraer los de campo a `src/app/(alta)/alta/[token]/Campos.tsx` si hace falta) sin los campos de archivos (con nota «Los archivos se suben en la pestaña Archivos»).

- [ ] **Step 1: Tests que fallan:** sin alta → crea con `rellenada_por_equipo`, `activa:false`, enviada; alta sin enviar → error textual de arriba; alta enviada → `guardarEdicionEquipo` con respuestas validadas; respuesta inválida → error del campo y no guarda; rol `cliente` → permiso; tras guardar, `enviarAltaAction` con el token → «Este enlace no es válido.».
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(panel): editar el alta desde la ficha y rellenarla nosotros`.

### Task 9: Verificación final y SQL a Yael

- [ ] **Step 1:** `npm run typecheck && npm run lint && npm test && npm run build` → todo limpio; anotar nº de tests.
- [ ] **Step 2:** Arrancar en local (`npm run dev`) y comprobar con el navegador, sin migración: mover un lead de Dinkbit a Cliente funciona y avisa de la migración; la ficha y el alta pública cargan como antes.
- [ ] **Step 3:** Copiar el SQL con `pbcopy < docs/sql/2026-11-24-fichas-automaticas.sql`, pedir a Yael que lo ejecute y que pegue el resultado de la comprobación. No desplegar sin él.
- [ ] **Step 4:** Tras la comprobación: probar en preview el flujo completo (lead de prueba → Cliente → ficha creada; subir PDF como presupuesto y verlo; crear alta desde la ficha con Web; editar el alta). Borrar después el lead y la ficha de prueba.
