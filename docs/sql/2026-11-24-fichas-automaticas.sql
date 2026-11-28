-- Fichas automáticas: un lead de Dinkbit que pasa a «Cliente» genera su ficha,
-- archivos de cada cliente, notas de la ficha y servicios/edición del alta
-- (docs/superpowers/specs/2026-11-24-fichas-automaticas-design.md).
--
-- Ejecutar una vez en el SQL Editor de Supabase (proyecto wnboyesnlrbtwfmhcxmc).
-- Es idempotente y va en una transacción. Solo AÑADE columnas, una tabla y un
-- bucket: no borra ni cambia nada de lo que ya existe. El código desplegado sin
-- esta migración funciona igual, pero sin crear fichas solas, sin pestaña
-- Archivos, sin notas de la ficha y sin servicios ni edición en el alta (lo
-- dice en pantalla).

begin;

-- 1. El lead del que salió la ficha. Una ficha por lead como máximo (el índice
--    único resuelve la carrera entre dos clics); borrar el lead no borra la ficha.
alter table public.ventas_marcas
  add column if not exists lead_origen_id uuid references public.ventas_leads(id) on delete set null;
create unique index if not exists ventas_marcas_lead_origen_unico
  on public.ventas_marcas (lead_origen_id) where lead_origen_id is not null;

-- 2. Notas libres de la ficha, con quién y cuándo las cambió por última vez.
alter table public.ventas_marcas
  add column if not exists notas_ficha text check (char_length(notas_ficha) <= 20000),
  add column if not exists notas_ficha_editadas_por uuid references public.ventas_usuarias(id) on delete set null,
  add column if not exists notas_ficha_editadas_en timestamptz;

-- 3. Alta: servicios que pide el formulario, última edición del equipo y si la
--    rellenó el equipo en vez del cliente.
alter table public.alta_clientes
  add column if not exists servicios text[] not null default '{}',
  add column if not exists editada_por uuid references public.ventas_usuarias(id) on delete set null,
  add column if not exists editada_en timestamptz,
  add column if not exists rellenada_por_equipo boolean not null default false;

-- 4. Archivos de cada cliente (Admin, Assets, Entregables). La ruta en el
--    bucket es única; borrar la ficha borra sus filas (los objetos se borran
--    desde el código). Un único presupuesto vigente por cliente.
create table if not exists public.ficha_archivos (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.ventas_marcas(id) on delete cascade,
  carpeta text not null check (carpeta in ('admin', 'assets', 'entregables')),
  nombre text not null check (char_length(nombre) between 1 and 255),
  ruta text not null unique,
  bytes bigint not null default 0,
  tipo_mime text not null default '',
  es_presupuesto boolean not null default false,
  subido_por uuid references public.ventas_usuarias(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ficha_archivos_marca_idx on public.ficha_archivos (marca_id, carpeta);
create unique index if not exists ficha_archivos_presupuesto_unico
  on public.ficha_archivos (marca_id) where es_presupuesto;
-- Solo con la clave de servicio, como el resto: RLS activado y sin políticas.
alter table public.ficha_archivos enable row level security;

-- 5. Bucket privado de los archivos de las fichas (50 MB por archivo).
insert into storage.buckets (id, name, public, file_size_limit)
values ('fichas-clientes', 'fichas-clientes', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

commit;

-- Que la API de Supabase vea lo nuevo sin esperar.
notify pgrst, 'reload schema';

-- Comprobación (debe devolver 10 filas: 8 columnas, 1 tabla y 1 bucket):
-- select 'columna'::text as tipo, (table_name || '.' || column_name)::text as nombre
--   from information_schema.columns
--  where table_schema = 'public'
--    and (table_name, column_name) in (
--      ('ventas_marcas','lead_origen_id'), ('ventas_marcas','notas_ficha'),
--      ('ventas_marcas','notas_ficha_editadas_por'), ('ventas_marcas','notas_ficha_editadas_en'),
--      ('alta_clientes','servicios'), ('alta_clientes','editada_por'),
--      ('alta_clientes','editada_en'), ('alta_clientes','rellenada_por_equipo'))
-- union all
-- select 'tabla'::text, table_name::text from information_schema.tables
--  where table_schema = 'public' and table_name = 'ficha_archivos'
-- union all
-- select 'bucket'::text, (id || ' · public=' || public::text || ' · límite=' || coalesce(file_size_limit::text, 'sin límite'))::text
--   from storage.buckets where id = 'fichas-clientes';
-- (la fila del bucket debe decir public=false y límite=52428800)
