-- Comentarios con pines de webs de clientes que no son propuestas de «Web gratis»
-- (por ejemplo, la web de Nubosoft): cada comentario guarda en qué página está.
--
-- Ejecutar en el SQL Editor de Supabase (proyecto wnboyesnlrbtwfmhcxmc) ANTES
-- de desplegar el código. No cambia ningún comentario. Se puede ejecutar más de una vez.

alter table public.propuesta_comentarios add column if not exists pagina text
  check (pagina is null or char_length(pagina) <= 200);

-- Comprobación: tiene que salir la columna «pagina».
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'propuesta_comentarios' and column_name = 'pagina';
