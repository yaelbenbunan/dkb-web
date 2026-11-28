# «Tu web gratis» (Black Friday) — secuencia de WhatsApp y formulario corto de requisitos

## Por qué
Campaña de Meta clic-a-WhatsApp «Tu web gratis*» (Black Friday): diseñamos gratis la página principal; terminar la web tiene coste. Objetivo: muchas conversaciones iniciadas, pero que solo entren al CRM quienes aceptan que terminar la web se paga y la quieren ya. Atiende Paula (firma «Paula», número 604).

## Objetivos
1. Secuencia de la marca `dinkbit` con 3 preguntas iniciales (2 de ellas filtran) → lead → material para la propuesta (web, redes o formulario) → cierre y aviso a Paula.
2. Formulario público muy corto para quien no tiene web ni redes, que se une solo a su lead.
3. Guardar en el lead la web o las redes que escriban en el chat.

## No objetivos
- Generar la preview con IA (`/imagina-tu-web` queda como está).
- Crear o publicar la campaña en Meta, ni activar la secuencia: se crea como BORRADOR y Yael la activa y le pone los IDs de anuncio en el editor.

## Enfoques
- **A (elegido): formulario nuevo de 5 campos** en `dinkbit.es/tu-web-gratis`, reutilizando la subida firmada a Storage del alta. Corto, móvil, se une al lead por teléfono.
- B: reutilizar `/imagina-tu-web` — descartado: 6-7 pasos (se pierde gente) y genera la preview con IA, contra la promesa «te la diseñamos nosotros».

## La secuencia (textos aprobados por Yael el 2026-11-28)
Botones ≤ 20 caracteres. Sin variables de lead en los textos (el lead se crea a mitad).

1. **inicio** — «¡Hola! 👋 Soy Paula, de Dinkbit.\n🖤 *Promo Black Friday:* te diseñamos *gratis la página principal de tu web*, para que veas cómo quedaría tu negocio antes de decidir nada.\nSi te gusta, te pasamos presupuesto para terminarla. Si no, no pagas nada.\nSon 3 preguntas rápidas, ¿empezamos?» → [¡Empezamos!] → tipo · [¿Cuál es el truco?] → truco.
2. **truco** — explica en 2 líneas: el diseño de la página principal es gratis y sin compromiso; la web completa se presupuesta aparte → [¡Empezamos!] → tipo.
3. **tipo** (no filtra, se anota) — «¿Para qué sería la web?» → [Mi negocio] [Proyecto personal] [Voy a emprender], las tres → coste; el valor se guarda en el lead (etiqueta o dato).
4. **coste** (FILTRO) — «Te cuento cómo funciona para que no haya sorpresas 👇\n🎨 *El diseño de tu página principal es gratis*, sin compromiso.\n💶 Si después quieres la web completa, *eso ya tiene coste*: depende de cuántas secciones y funcionalidades necesites (reservas, tienda, formularios…) y te lo pasamos cerrado antes de empezar.\n¿Seguimos?» → [Sí, adelante] → cuando · [Lo dejo aquí] → fuera.
5. **cuando** (FILTRO) — «¿Para cuándo querrías tener la web?» → [Cuanto antes] / [En 1-3 meses] → nombre **con crear_lead** (valor guardado) · [Solo estoy mirando] → fuera.
6. **fuera** — «¡Gracias! Esta promo es para quien quiere su web ya. Si más adelante te encaja, escríbenos 🙌» → terminar. No crea lead.
7. **nombre** (texto libre → `negocio`) — «¿Cómo se llama tu negocio o proyecto y de qué trata? (Por ejemplo: «Peluquería Lola, en Getafe»)» → tieneweb.
8. **tieneweb** — «¿Tienes ya web?» → [Sí] → pideweb · [No] → redes.
9. **pideweb** (texto libre → `web`) — «Pásanos el enlace 👇» → cierre.
10. **redes** — «¿Tienes Instagram o Facebook actualizados?» → [Sí] → pideredes · [No] → formulario.
11. **pideredes** (texto libre → `redes`) — «Pásanos tu usuario o enlace 👇» → cierre.
12. **formulario** — «Sin problema 🙂 Rellena esto en 1 minuto y con eso diseñamos tu página: https://www.dinkbit.es/tu-web-gratis» → espera; texto libre → cierre.
13. **cierre** — «¡Perfecto! Con esto nos ponemos manos a la obra 🎨 En *48-72 h laborables* te enviamos por aquí el diseño de tu página principal. Si mientras tanto quieres contarnos algo más, escríbenos aquí mismo.» → avisar (Paula) + terminar.

## Cambios en el motor
- `CAMPOS_LEAD_RESPUESTA` gana `web` (→ `ventas_leads.web`) y `redes` (→ `lead.extra.redes`; si la columna `extra` no existe, se guarda como nota de actividad). El editor de secuencias los ofrece.
- El valor de «tipo» y «cuando»: usar lo que ya exista (`guardar_en_lead` con un campo adecuado o `guardar_respuesta_en` + nota); si no hay campo, añadir uno mínimo. Decisión del builder.

## Formulario `/tu-web-gratis`
- Campos: nombre del negocio/proyecto y de qué trata (obligatorio), 3 servicios o productos principales (obligatorio, texto), logo (opcional, imagen/SVG/PDF), 2-3 fotos (opcionales, máx. 5), WhatsApp (obligatorio, teléfono español). Consentimiento de privacidad. Antispam: honeypot + tiempo mínimo, como los demás formularios.
- Archivos: subida directa por URL firmada (`src/lib/subida-firmada.ts` si ya está en main; si no, el patrón del alta) al bucket privado existente `altas-clientes` bajo `requisitos-web/<día UTC>/<envío>_<campo>_<uuid>-<nombre>` (carpeta plana por día, para contar con un listado lo subido hoy) — sin SQL nuevo. Contra el abuso (el formulario no lleva token): 8 firmas por IP cada 10 min, tope diario de 300 archivos o 2 GB entre todos, y al enviar se comprueba el tamaño y el tipo que guardó Storage (si no casa, se borra).
- Al enviar: busca el lead de la marca `dinkbit` por teléfono (normalizado); si existe, guarda los datos en `extra.requisitos_web` (o nota si no hay `extra`) + nota de actividad con las rutas de los archivos; un envío nuevo no borra el anterior, que pasa a `extra.requisitos_web_anteriores` (los 5 últimos) — se une por teléfono y sin cuenta, así que cualquiera podría escribir el número de otro; si no existe, crea uno (origen web, `origen_detalle` «tu-web-gratis»). Avisa a Paula por correo como el aviso de WhatsApp existente (`whatsapp/aviso-email.ts`). La conversación de WhatsApp NO se toca (decisión W3, 2026-11-28): pasarla a una persona pararía el bot antes del «cierre», y no hay forma segura de encontrarla por lead; basta el correo. Página de gracias: «¡Listo! En 48-72 h laborables te enviamos el diseño por WhatsApp».
- Sin analítica/GTM, `noindex`. Estilo de la web pública de Dinkbit; texto legible (contraste verificado).
- En la ficha del lead se ven los datos y los archivos (enlaces firmados).

## Entrega
- La secuencia se crea con un script `scripts/secuencia-web-gratis.mjs` (inserta BORRADOR en `ventas_secuencias` de la marca `dinkbit`; la valida con `parsearSecuencia` en un test). Lo ejecuta Yael (`node --env-file=.env.local …`).
- Tests: parseo de la secuencia, rutas (los dos filtros no crean lead; pasar ambos sí), `campo_lead` web/redes, acción del formulario (lead existente/nuevo, antispam, ruta de archivo manipulada).
- Producción: commit + push a main tras verificación; el formulario debe funcionar antes de activar la secuencia.

## Decisiones del builder
Nombres de ids de paso, el campo exacto para «tipo»/«cuando», maquetación del formulario.
