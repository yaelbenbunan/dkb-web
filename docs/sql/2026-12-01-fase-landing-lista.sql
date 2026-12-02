-- Fase nueva «Landing lista» en los leads (el código solo la ofrece en la
-- marca dinkbit). En esa fase, el panel enseña el botón de WhatsApp.
--
-- Ejecutar en el SQL Editor de Supabase (proyecto wnboyesnlrbtwfmhcxmc) ANTES
-- de desplegar el código. Solo amplía los valores permitidos: no cambia ningún
-- lead. Se puede ejecutar más de una vez.

begin;

alter table public.ventas_leads drop constraint if exists ventas_leads_fase_check;
alter table public.ventas_leads add constraint ventas_leads_fase_check check (fase in (
  'nuevo', 'contactado', 'volver_a_llamar', 'landing_lista', 'interesado', 'muestras', 'propuesta', 'cliente',
  'perdido', 'no_interesa', 'ilocalizable', 'fuera_de_perfil'
));

commit;

-- Comprobación: el resultado tiene que incluir 'landing_lista'.
select pg_get_constraintdef(oid) from pg_constraint
where conname = 'ventas_leads_fase_check' and conrelid = 'public.ventas_leads'::regclass;
