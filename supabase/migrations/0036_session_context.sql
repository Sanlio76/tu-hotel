-- 0036 · Contexto de sesión en una sola llamada — optimización de red
-- Reemplaza 3 consultas (profiles + memberships + role_permissions) por 1 RPC.
-- SECURITY DEFINER y scoped a auth.uid(): devuelve solo los datos del usuario actual.

create or replace function public.get_session_context()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'full_name',
      (select p.full_name from public.profiles p where p.id = auth.uid()),
    'is_platform_admin',
      coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false),
    'hotels',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'hotel_id', m.hotel_id,
            'hotel_name', h.name,
            'hotel_slug', h.slug,
            'role_code', r.code,
            'role_name', r.name,
            'permissions', coalesce((
              select jsonb_agg(jsonb_build_object('module', pm.module, 'action', pm.action))
              from public.role_permissions rp
              join public.permissions pm on pm.id = rp.permission_id
              where rp.role_id = m.role_id
            ), '[]'::jsonb)
          )
          order by h.name
        )
        from public.memberships m
        join public.roles r on r.id = m.role_id
        join public.hotels h on h.id = m.hotel_id
        where m.user_id = auth.uid()
          and m.status = 'active'
          and h.status = 'active'
      ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_session_context() from public;
grant execute on function public.get_session_context() to authenticated;
