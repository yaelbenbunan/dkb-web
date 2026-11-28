/**
 * Secuencia «Tu web gratis · Black Friday» (marca Dinkbit, anuncios de Meta
 * clic-a-WhatsApp). Spec: docs/superpowers/specs/2026-11-28-web-gratis-ctwa-design.md
 *
 * El contenido vive en `secuencia-web-gratis.json` y no aquí porque también lo
 * lee `scripts/secuencia-web-gratis.mjs` (que la inserta como BORRADOR y no
 * puede importar TypeScript). Una sola fuente: el test comprueba que parsea
 * con `parsearSecuencia` y que no da avisos graves.
 *
 * Decisiones que no se ven en el JSON:
 *
 * - **El lead nace en «cuando»** (`crear_lead` en «Cuanto antes» y «En 1-3
 *   meses»): quien dice «Lo dejo aquí» al coste o «Solo estoy mirando» no
 *   entra nunca en el CRM. Esas dos salidas van a «fuera», que se despide.
 * - **«fuera» lleva `fase: fuera_de_perfil` en SU ruta, no en el botón.** La
 *   regla 10 de `validarSecuencia` exige que todo camino termine avisando o
 *   con fase de descarte; puesta en el botón, la fase se recordaría en
 *   `datos` aunque no haya lead, y si el contacto retomase después la
 *   conversación (pulsando un botón viejo) el lead nacería ya descartado.
 *   En la ruta del paso solo se aplica si escribe algo tras la despedida, y
 *   entonces la conversación acaba en el bot sin pasar a una persona.
 * - **«tipo» y «cuando» se guardan con `guardar_respuesta_en`** (`para_que`,
 *   `cuando`): el texto del botón queda en `datos` y entra en la nota «Ha
 *   pasado el filtro de WhatsApp… Otras respuestas: …» de la ficha al crear
 *   el lead. No hay columna para ninguno de los dos y no hace falta: es
 *   contexto para Paula, no un dato por el que filtrar.
 * - **`avisar` va en la ruta que ENTRA en «cierre»** (pideweb, pideredes,
 *   formulario), no en «cierre»: el motor no aplica la ruta del paso al que
 *   entra con `ir_a` (ver la cabecera de `secuencias-plantilla.ts`).
 * - «formulario» no tiene botones: lo siguiente que escriba el contacto (p.ej.
 *   «hecho») lleva al cierre y avisa. Si rellena el formulario y no escribe,
 *   avisa el propio formulario (`/tu-web-gratis`).
 * - Sin variables en los textos: los valores se fijan al arrancar la
 *   secuencia, antes de que exista el lead.
 */

import datos from "./secuencia-web-gratis.json";
import type { Secuencia } from "./secuencias";

export const NOMBRE_SECUENCIA_WEB_GRATIS: string = datos.nombre;

/** Tipada a mano: el JSON da `string` donde `Secuencia` pide literales. */
export const SECUENCIA_WEB_GRATIS = datos.secuencia as Secuencia;
