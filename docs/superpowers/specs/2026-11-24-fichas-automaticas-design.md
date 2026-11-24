# Ficha automática del cliente, archivos y sección Web del alta

Fecha: 2026-11-24 · Rama: `feat/fichas-automaticas` (worktree `../dkb-web-fichas`, desde origin/main) · Sigue a `2026-11-18-panel-espacios-design.md`.

## Por qué

La ficha de cliente (`/panel/<slug>/ficha`) existe, pero solo se crea a mano desde un alta enviada («Crear ficha de cliente»). Cuando cerramos una venta en el embudo de Dinkbit, el cliente no aparece en ningún sitio hasta que alguien se acuerda de crearle el alta. Yael quiere que, al pasar un lead a «Cliente», se abra solo su carpeta con todo lo que sabemos de él, que podamos guardar ahí sus archivos (logo, colores, presupuesto…) y que el alta pida los datos de la web solo a quien la ha contratado.

## Objetivos

1. **Ficha automática**: cuando un lead de la marca `dinkbit` pasa a la fase `cliente`, se crea su ficha (una fila en `ventas_marcas`) con los datos del lead, por cualquier camino que lo mueva (tablero, cambio de fase en la ficha del lead, etc.).
2. **Lo que sabemos del lead, ordenado en la ficha**: negocio, contacto, teléfono, email, ciudad, CIF, web, tipo de negocio, origen, quién lo llevaba, fecha en que pasó a cliente, sus notas y llamadas (actividades) y enlace a su conversación de WhatsApp si la hay, y enlace al lead.
3. **Pestaña Archivos** en cada cliente, con tres carpetas: Admin, Assets, Entregables. Subida de cualquier formato (hasta 50 MB), descarga y borrado. Lo que el cliente subió en su alta aparece también ahí (en Assets), sin copiarlo.
4. **Presupuesto**: al subir un archivo se puede marcar como «el presupuesto». La ficha lo enseña arriba, en una tarjeta «Presupuesto» con el PDF visible dentro de la página y un botón para descargar. Uno vigente por cliente (marcar otro sustituye la marca, no borra el anterior).
5. **Alta desde la ficha**: botón «Crear alta» en la ficha de un cliente sin alta. El alta nace ya unida al cliente (`alta_clientes.marca_id`) y su enlace se copia igual que hoy.
6. **Servicios en el alta**: al crear un alta suelta en `/panel/altas`, se marcan los servicios contratados (las mismas claves de `src/lib/ventas/proyectos.ts`). Si el alta está unida a una ficha, mandan los servicios de la ficha. Al crear la ficha desde un alta suelta, sus servicios pasan a la ficha.
7. **Sección «Web» del alta** (`src/lib/altas/preguntas.ts`), visible solo si los servicios del alta incluyen `web`. Campos (con el patrón de tipos, `visibleSi` y validación del resto):
   - `logo_vectorial` (archivos: SVG/AI/EPS) y `logo_negativo` (archivos; ayuda «versión en blanco para fondos oscuros»)
   - `tipografias` (texto: nombre de las fuentes corporativas, o «no tenemos»)
   - `cifras` (textoLargo: años, nº de clientes, certificaciones… que podamos publicar)
   - `testimonios` (textoLargo: nombre, cargo, empresa y frase; indicar si hay permiso)
   - `logos_clientes` (archivos) + `logos_clientes_permiso` (siNo: consentimiento para mostrarlos)
   - `dominio` (texto) y `dns_gestor` (texto: quién gestiona el DNS / dónde está comprado)
   - `contenido_migrar` (textoLargo: blog, páginas o URLs actuales que hay que conservar)
   - `whatsapp_web` (telefono: número para la burbuja de WhatsApp, con prefijo)
   - `email_avisos_leads` (email: dónde avisar de cada contacto nuevo)
   - `datos_registro_mercantil` (texto: tomo, folio, hoja, inscripción) y `email_privacidad` (email), para los textos legales
   - `servicios_prioritarios_web` (textoLargo: qué servicios protagonizan la web y cuáles solo se mencionan)

   Se muestra también en la vista del panel (`DatosAlta`), se actualizan los tests de altas.
8. **Editar y completar desde la ficha** (petición de Yael: «por si luego nos han mandado algo por correo o corregir algo si está mal»). El equipo puede:
   - corregir o rellenar cualquier respuesta del alta desde el panel, con los mismos campos y la misma validación del formulario (archivos nuevos van a la pestaña Archivos);
   - si el cliente no tiene alta, rellenar los datos el equipo mismo («Rellenar nosotros»): crea el alta unida a la ficha y la marca como enviada por el equipo;
   - escribir **notas libres** de la ficha (texto largo, para lo que no encaje en ninguna pregunta).
   Cada edición guarda quién y cuándo («Editado por Yael el 24/11»). Lo que llegó del lead se edita en el lead (como hoy); la ficha lo lee en vivo.

## No objetivos

- **Ninguna conexión con el análisis financiero** (`dkb-analisis-financiero`, Supabase `khathnaehiqchjjfmrqk`). Decisión de Yael: es un hueco de seguridad (esa base tiene IBAN, facturas y nóminas). El PDF del presupuesto lo subimos a mano.
- No leer ni extraer datos del PDF: se enseña tal cual.
- No crear fichas para leads de otras marcas (Hydrup, etc.): su «Cliente» es cliente de esa marca, no nuestro.
- No guardar colores como códigos ni un «kit de marca» estructurado: van como archivos en Assets.
- No dar acceso a la pestaña Archivos al rol `cliente` (solo el equipo, como la Ficha).

## Anti-objetivos (fallaría aunque funcione)

- Fichas duplicadas: mover un lead a Cliente, atrás y otra vez a Cliente; o crear la ficha desde el alta de un cliente que ya tiene ficha automática.
- Que un fallo al crear la ficha impida mover el lead: el cambio de fase manda; si la ficha falla, se avisa y se puede reintentar.
- Que falte la migración y el tablero se rompa (ver [[migraciones-manuales]]: pasó en octubre, tres días de 500 en producción). Todo lo nuevo debe degradar a «como antes» y avisar en pantalla.
- Archivos de clientes accesibles sin sesión: bucket privado, descargas con URL firmada de corta vida.

## Enfoques considerados

**Datos del presupuesto**
- A) Leer directamente la base de finanzas con su clave de servicio — descartado: el panel tendría una llave a toda la contabilidad.
- B) Endpoint mínimo en la app de finanzas con secreto compartido que sugiere el presupuesto más parecido — propuesto y **descartado por Yael** (sigue siendo una conexión).
- **C) Subida manual del PDF a la ficha — elegido.**

**Sección Web según servicios**
- **A) Servicios elegidos al crear el alta (o heredados de la ficha unida) — elegido.**
- B) Solo los servicios de la ficha — descartado: el alta suele existir antes que la ficha, la sección casi nunca saldría.

**Ficha automática**: una sola forma sensata — crearla en el servidor al pasar a `cliente`, con la unión lead→ficha guardada en una columna única (idempotencia en la base, no en el texto de una nota, como `promocionado_at`).

## Cómo funciona hoy (para quien lo construya)

- Fases: `src/lib/ventas/dominio.ts` (`cliente` es fase final; `MARCA_DINKBIT_SLUG = "dinkbit"`). Los cambios de fase pasan por `src/lib/ventas/servicios.ts` (`cambiarFaseManual`, `moverLead`, `marcarMuestrasEnviadas`…) y acaban en `registrarActividad` (`src/lib/ventas/db.ts:588`). `src/lib/ventas/leads-web.ts` también la usa.
- Fichas: `ventas_marcas` (con `servicios text[]`), `crearMarca`, `slugLibre`, `anclarAlCrear` en `src/app/(site)/panel/acciones-altas.ts` (`crearFichaDesdeAltaAction` es el modelo a seguir).
- Ficha: `src/app/(site)/panel/(app)/[slug]/ficha/page.tsx`; pestañas en `MarcaCabecera.tsx` y `src/lib/ventas/espacios.ts`.
- Altas: `src/lib/altas/` (preguntas, archivos con bucket privado `altas-clientes` y subida directa con URL firmada para saltar el límite de 4,5 MB de Vercel, db). Formulario público `src/app/(alta)/alta/[token]/FormularioAlta.tsx`; vista en el panel `_componentes/DatosAlta.tsx`.
- `visibleSi` hoy es por campo y mira otras respuestas. La sección Web necesita visibilidad **por sección** que mire los servicios del alta; el servidor debe descartar/validar igual que con `visibleSi` (no fiarse del navegador).

## Diseño

### Base de datos (SQL manual: `docs/sql/2026-11-24-fichas-automaticas.sql`)

Idempotente, en transacción, solo añade:
- `ventas_marcas.lead_origen_id uuid references ventas_leads(id) on delete set null` + índice único parcial (`where lead_origen_id is not null`).
- `alta_clientes.servicios text[] not null default '{}'`.
- Tabla `ficha_archivos`: `id`, `marca_id` (fk, `on delete cascade`), `carpeta` (`admin|assets|entregables`), `nombre`, `ruta` (única), `bytes`, `tipo_mime`, `es_presupuesto boolean default false`, `subido_por` (usuaria), `created_at`. Índice único parcial «un presupuesto por marca» (`where es_presupuesto`). RLS activado sin políticas (solo service role, como el resto).
- Bucket privado `fichas-clientes`, 50 MB por archivo.
- `ventas_marcas.notas_ficha text` (tope razonable, p. ej. 20 000 caracteres).
- `alta_clientes.editada_por uuid` y `alta_clientes.editada_en timestamptz` (última edición del equipo); `alta_clientes.rellenada_por_equipo boolean default false`.
- Consulta de comprobación al final; se le da a Yael con `pbcopy` y se le pide el resultado antes de desplegar.

### Ficha automática

- Función de servidor `asegurarFichaDeLead(leadId)`: si el lead es de `dinkbit` y está en `cliente`, y no hay marca con ese `lead_origen_id`, crea la marca (nombre = `negocio`, slug con `slugLibre`, servicios vacíos), la une y la ancla a quien hizo el cambio. Si ya existe, no hace nada. La carrera entre dos clics la resuelve el índice único (tratar el choque como «ya existía»).
- Se llama después de un cambio de fase a `cliente` que haya ido bien, en todos los caminos. El resultado se enseña: «Se ha creado la ficha de <cliente>» con enlace; si falla, aviso y botón «Crear ficha» en el lead para reintentar (misma función).
- Volver atrás de fase no borra la ficha.
- Sin la migración: no se crea nada, el lead se mueve igual y el aviso dice qué SQL falta.

### Ficha (pestaña Ficha)

Orden de arriba abajo:
1. **Presupuesto** (si hay uno marcado): visor del PDF (`<iframe>`/`<object>` con URL firmada) + Descargar. Si no hay: «Sube el presupuesto en Archivos».
2. **Del lead** (si `lead_origen_id`): datos del lead, quién lo llevaba, cuándo pasó a cliente, últimas actividades (notas, llamadas) con «ver todo» al lead, enlace a su conversación de WhatsApp.
3. Servicios contratados (como hoy).
4. Datos del alta (como hoy) con botón **Editar** (abre los mismos campos en el panel, guarda con `leerRespuestasAlta` y los servicios efectivos; las respuestas de archivos no se editan aquí, se gestionan en Archivos) y la línea «Editado por … el …». Si no tiene alta: **«Crear alta»** (crea el alta unida y enseña su enlace para copiar) o **«Rellenar nosotros»**.
5. **Notas de la ficha**: texto libre editable, con quién y cuándo se cambió por última vez.

### Pestaña Archivos

- `/panel/<slug>/archivos`, solo equipo. Tres bloques: Admin, Assets, Entregables. En Assets, además, «Del alta» con los archivos del alta (de solo lectura, URLs firmadas como hoy).
- Subir: elegir carpeta + archivo(s) + casilla «Es el presupuesto» (solo PDF). Subida directa a Storage con URL firmada pedida al servidor (mismo patrón que altas; nombre saneado; ruta `<marca_id>/<carpeta>/<uuid>-<nombre>`). El servidor registra la fila tras comprobar que el objeto existe.
- Por archivo: descargar, borrar (con confirmación; borra fila y objeto), marcar/desmarcar como presupuesto.

### Alta y sección Web

- `crearAlta` acepta `servicios` y `marcaId` opcionales. `NuevaAltaForm` añade casillas de servicios.
- Servicios efectivos del alta = los de la ficha unida si la hay, si no los del alta. La página pública `/alta/<token>` los recibe del servidor.
- `SeccionAlta` gana `visibleSiServicio?: string`. `leerRespuestasAlta` recibe los servicios efectivos y descarta los campos de secciones no visibles (y no exige sus obligatorios). Los tres campos de archivos nuevos se añaden a `CAMPOS_ARCHIVO` (`logo_vectorial`: svg/ai/eps; `logo_negativo`: como `logo`; `logos_clientes`: imágenes y PDF).
- Al crear la ficha desde un alta suelta, `alta.servicios` pasa a `marca.servicios`.

## Decisiones tomadas por mí (revisables)

- Nombre de la ficha = `negocio` del lead; si se repite, `slugLibre` añade sufijo.
- La ficha automática se ancla en el menú de quien movió el lead.
- Un único presupuesto «vigente» por cliente; los anteriores quedan en Admin.
- La pestaña Archivos es solo del equipo; el rol cliente no la ve.
- Ningún campo de la sección Web es obligatorio (el cliente puede no tener testimonios o cifras).


## Respuestas a la revisión (2026-11-24)

- **Caminos sin persona** (bot de WhatsApp que mueve a `cliente`): también crean ficha (mi decisión: «cualquier camino» = cualquier *cambio* de fase a `cliente`, que pasa siempre por `registrarActividad` con `faseNueva`). Los leads que *nacen* ya en `cliente` (sincronización del panel antiguo con `estado: ganado` en `leads-web.ts`) son legado y usan el botón «Crear ficha» bajo demanda. Sin persona no se ancla a nadie; la ficha aparece en Clientes. Solo en los caminos con persona se enseña el aviso en pantalla.
- **Alta suelta de un cliente que ya tiene ficha** (mi decisión): «Crear ficha de cliente» en un alta enseña antes las fichas sin alta cuyo nombre se parece y ofrece «Unir a esta» en vez de crear otra; crear una nueva sigue siendo posible tras confirmar. Las altas creadas desde la ficha nacen unidas y no tienen ese botón.
- **Servicios efectivos** (mi decisión): los de la ficha si tiene alguno; si la ficha no tiene ninguno, los del alta. Al unir un alta a una ficha sin servicios (crear o `vincularAltaAction`), los del alta se copian a la ficha. Si después cambian los servicios, las respuestas ya guardadas no se borran: se siguen viendo en el panel; solo el formulario deja de pedirlas.
- **Permisos** (ya decidido el 2026-11-18: «comercial trabaja en los dos espacios, solo Ajustes es admin»): todo lo nuevo (Archivos, presupuesto, Crear alta, Rellenar nosotros, editar el alta, notas) es para admin y comercial. Las acciones de alta que hoy exigen admin se abren también a comercial. El rol `cliente` no ve nada de esto.
- **Editar frente a enlace vivo** (mi decisión): el equipo solo edita un alta ya enviada. Hoy el cliente SÍ puede reenviar (sustituye lo anterior), así que al guardar una edición del equipo se desactiva el enlace público (`activa = false`) y se dice en pantalla; si se reactiva desde Altas, un reenvío del cliente sustituirá las ediciones. «Rellenar nosotros» crea el alta ya enviada y sin enlace activo. Un alta enviada por el cliente y luego editada por el equipo conserva `editada_por`/`editada_en`.
- **Clientes que ya existen** (decisión de Yael, opción A «bajo demanda»): no se crean fichas al desplegar. En la ficha de un lead de Dinkbit que ya está en `cliente` y no tiene ficha unida sale «Crear ficha» (misma `asegurarFichaDeLead`). En una ficha sin `lead_origen_id` sale «Unir al lead» (buscador de leads de Dinkbit en `cliente` sin ficha), que rellena `lead_origen_id`. Nada se crea solo para leads que ya estaban en `cliente` antes del despliegue.

## Lo que queda al constructor

- Componentes y estilos (seguir `_componentes/estilos`).
- Dónde exactamente engancha `asegurarFichaDeLead` (servicios vs acciones), siempre que cubra todos los caminos a `cliente`.
- Tests: idempotencia y marca ajena en la ficha automática; tolerancia sin migración; visibilidad por servicio en `leerRespuestasAlta`; validación de extensiones de los campos nuevos; acciones de archivos (permisos, carpeta inválida, presupuesto no-PDF).
