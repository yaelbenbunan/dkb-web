# Landing «Hacemos tu web gratis» (/web-gratis)

## Por qué
La campaña de iniciar conversaciones en España solo optimiza por clic y no tira. Se pasa a **conversiones en web** (evento `Lead` de Meta). Encargo de Yael (2026-12-01): landing hiperllamativa, letras gigantes, formulario siempre visible, preguntas que filtren calidad y un cuestionario que cambie según las respuestas.

## Qué hace
- `/web-gratis`: titular gigante y cuestionario. En escritorio va fijo a la derecha; en móvil, bajo el titular, con una barra fija abajo que enseña la pregunta actual cuando el cuestionario no está en pantalla.
- Preguntas: para qué → ¿tiene web? (sí: enlace y qué mejoraría; no: ¿redes actualizadas? sí: enlaces; no: qué hace, servicios, estilo, colores, logo y fotos) → qué tiene que conseguir → cuándo → coste → contacto.
- Dos filtros, los de la secuencia de WhatsApp: «Solo estoy mirando» y no aceptar que terminar la web se paga. No crean lead **ni conversión**. El servidor los comprueba otra vez.
- Condiciones en `/condiciones-web-gratis`; lo esencial se lee también en la pregunta del coste (antes de pedir los datos), en las preguntas frecuentes y en la nota del final. Bajo el titular solo va «*Ver condiciones»: Yael no quiere explicarlo tan pronto, para abaratar el lead (2026-12-01).

## Diseño (cambios de Yael, 2026-12-01)
Azul del logo, `#057cf6`. Tiene que ser «nuestra carta de presentación»: tecnológica, con movimiento y sin fondos planos.
- **Fondo:** shader WebGL2 propio, con un degradado CSS si no hay WebGL2. Nunca más claro que el azul del logo, para que se lea el blanco. Se mueve muy despacio, con pocas líneas y sin reaccionar al ratón: el equipo lo veía demasiado movido (2026-12-01).
- **Proceso:** «la máquina de webs», una animación que va sola y cabe más o menos en una pantalla (idea con patas → máquina que la mastica → web con gafas de sol). Cuatro sectores con webs de estructura distinta (Paula, 2026-12-01): restaurante, moda y clínica son ejemplos sin nombre; deporte alterna dos webs reales, Marina Pádel y Castellano Trainer. Lleva un sello («Ejemplo» o «Web real») y botón de pausa. Sustituye a la escena que avanzaba con el scroll: era demasiado larga y se perdía gente (Yael, 2026-12-01).
- **Dudas:** conversación con respuestas fijas sobre fondo claro. No envía nada.
- **Menos movimiento:** animaciones quietas, con la idea, la máquina y la web terminada a la vista.

## Enfoques
- **A (elegido):** página nueva que reutiliza el guardado, las subidas y la ficha de `/tu-web-gratis`. Sin SQL.
- B: ampliar `/tu-web-gratis`. No: la usa el bot de WhatsApp y va sin analítica a propósito.
- C: `/imagina-tu-web`. No: genera la preview con IA, y aquí la propuesta la diseña el equipo.

## Medición
- `Lead` se manda solo con el lead guardado, por píxel y por servidor con el mismo `eventId`.
- GTM no carga el píxel si las cookies se aceptan con la página ya abierta (comprobado en producción el 2026-12-01). Esta página lo carga ella al aceptar. Nunca sin permiso.
- El envío por servidor necesita `META_CAPI_TOKEN`, que hoy no está en Vercel.

## Fuera de alcance
La campaña en Meta, la secuencia de WhatsApp y el píxel del resto de páginas. Sin mención a Black Friday: ya ha pasado.

## Decisiones propias, por revisar
`noindex`; una propuesta por negocio; se puede rechazar una solicitud; no se entregan archivos editables ni código.
