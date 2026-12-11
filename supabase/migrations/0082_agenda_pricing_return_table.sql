-- 0082 · Paquete 13 (Parte D): current_agenda_pricing devuelve TABLE
-- (record sin definición de columnas no se puede consumir desde PL/pgSQL).

drop function public.current_agenda_pricing();

create or replace function public.current_agenda_pricing()
returns table (publication_cents int, featured_day_cents int, effective_from timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.publication_cents, p.featured_day_cents, p.effective_from
  from public.agenda_pricing p
  where p.effective_from <= now()
  order by p.effective_from desc
  limit 1;
$$;

revoke all on function public.current_agenda_pricing() from public;
grant execute on function public.current_agenda_pricing() to authenticated;
