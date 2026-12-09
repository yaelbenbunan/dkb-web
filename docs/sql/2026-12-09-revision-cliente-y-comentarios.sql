-- Fase «Revisión del cliente» y tablas de los comentarios con pines de las
-- propuestas de «Web gratis». El código solo ofrece la fase en la marca dinkbit.
--
-- Ejecutar en el SQL Editor de Supabase (proyecto wnboyesnlrbtwfmhcxmc) ANTES
-- de desplegar el código. No cambia ningún lead. Se puede ejecutar más de una vez.

begin;

alter table public.ventas_leads drop constraint if exists ventas_leads_fase_check;
alter table public.ventas_leads add constraint ventas_leads_fase_check check (fase in (
  'nuevo', 'contactado', 'volver_a_llamar', 'landing_lista', 'interesado', 'revision_cliente', 'muestras', 'propuesta', 'cliente',
  'perdido', 'no_interesa', 'ilocalizable', 'fuera_de_perfil'
));

-- Enlaces privados para que el cliente comente su propuesta. El código del
-- enlace no se guarda: se firma con un secreto del servidor.
create table if not exists public.propuesta_enlaces (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ventas_leads(id) on delete cascade,
  creado_at timestamptz not null default now(),
  caduca_at timestamptz not null,
  desactivado_at timestamptz
);
create index if not exists propuesta_enlaces_lead_idx on public.propuesta_enlaces (lead_id);

create table if not exists public.propuesta_comentarios (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ventas_leads(id) on delete cascade,
  -- null: lo escribió alguien del equipo desde el panel (ver autor).
  enlace_id uuid references public.propuesta_enlaces(id) on delete cascade,
  -- null: el cliente, desde su enlace; si no, el nombre de quien lo escribió en el panel.
  autor text,
  tanda uuid not null,
  numero int not null,
  x_pct real not null check (x_pct >= 0 and x_pct <= 100),
  y_px int not null check (y_px >= 0),
  ancho_vista int not null,
  texto text not null check (char_length(texto) between 1 and 1000),
  creado_at timestamptz not null default now(),
  resuelto_at timestamptz
);
create index if not exists propuesta_comentarios_lead_idx on public.propuesta_comentarios (lead_id);
create index if not exists propuesta_comentarios_enlace_idx on public.propuesta_comentarios (enlace_id, creado_at);

-- Solo el servidor (service role) lee y escribe: sin políticas públicas.
alter table public.propuesta_enlaces enable row level security;
alter table public.propuesta_comentarios enable row level security;

commit;

-- Comprobación: tiene que salir 'revision_cliente' y las dos tablas.
select pg_get_constraintdef(oid) from pg_constraint
where conname = 'ventas_leads_fase_check' and conrelid = 'public.ventas_leads'::regclass;
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('propuesta_enlaces', 'propuesta_comentarios');
