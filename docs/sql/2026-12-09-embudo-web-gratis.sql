-- Embudo propio «Web gratis»: fases nuevas «Cita agendada» y «Rechazado».
-- El código solo las ofrece a los leads de dinkbit.es/web-gratis.
--
-- Ejecutar en el SQL Editor de Supabase (proyecto wnboyesnlrbtwfmhcxmc) ANTES
-- de desplegar el código. No cambia ningún lead. Se puede ejecutar más de una vez.

begin;

alter table public.ventas_leads drop constraint if exists ventas_leads_fase_check;
alter table public.ventas_leads add constraint ventas_leads_fase_check check (fase in (
  'nuevo', 'cita_agendada', 'contactado', 'volver_a_llamar', 'landing_lista', 'interesado', 'revision_cliente', 'muestras', 'propuesta', 'cliente',
  'perdido', 'no_interesa', 'ilocalizable', 'fuera_de_perfil', 'rechazado'
));

commit;

-- Comprobación: tienen que salir 'cita_agendada' y 'rechazado'.
select pg_get_constraintdef(oid) from pg_constraint
where conname = 'ventas_leads_fase_check' and conrelid = 'public.ventas_leads'::regclass;
