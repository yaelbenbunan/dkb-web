// Crea la secuencia de WhatsApp «Tu web gratis · Black Friday» en la marca
// Dinkbit, como BORRADOR: no se activa ni lleva IDs de anuncio. Eso se hace
// después en el panel (Secuencias → la secuencia → anuncios y «Activar»).
//
// Uso: node --env-file=.env.local scripts/secuencia-web-gratis.mjs
//
// Si ya hay una secuencia con ese nombre en la marca no hace nada y dice cuál
// es (se puede ejecutar dos veces sin duplicarla). Los pasos salen de
// src/lib/ventas/secuencia-web-gratis.json, el mismo fichero que validan los
// tests (src/lib/__tests__/ventas-secuencia-web-gratis.test.ts).
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const MARCA_SLUG = "dinkbit";
const { nombre, secuencia } = JSON.parse(
  readFileSync(new URL("../src/lib/ventas/secuencia-web-gratis.json", import.meta.url), "utf8"),
);

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY. Uso: node --env-file=.env.local scripts/secuencia-web-gratis.mjs");
  process.exit(1);
}
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: marca, error: errorMarca } = await sb.from("ventas_marcas").select("id, nombre").eq("slug", MARCA_SLUG).maybeSingle();
if (errorMarca || !marca) {
  console.error(`No se encontró la marca «${MARCA_SLUG}»:`, errorMarca?.message ?? "no existe");
  process.exit(1);
}

const { data: existentes, error: errorLectura } = await sb
  .from("ventas_secuencias")
  .select("id, estado")
  .eq("marca_id", marca.id)
  .eq("nombre", nombre);
if (errorLectura) {
  console.error("No se pudieron leer las secuencias de la marca:", errorLectura.message);
  process.exit(1);
}
if (existentes.length > 0) {
  console.log(`Ya existe «${nombre}» en ${marca.nombre} (${existentes[0].estado}): ${existentes[0].id}. No se crea otra.`);
  process.exit(0);
}

const { data: creada, error } = await sb
  .from("ventas_secuencias")
  .insert({ marca_id: marca.id, nombre, estado: "borrador", pasos: secuencia })
  .select("id")
  .single();
if (error || !creada) {
  console.error("No se pudo crear la secuencia:", error?.message);
  process.exit(1);
}
console.log(`Secuencia «${nombre}» creada en ${marca.nombre} como borrador: ${creada.id}`);
