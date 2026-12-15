-- 0136 · Correcciones de la Fase B (seguridad/DB): IP confiable, moneda y
-- último administrador. Sin datos reales. Preparada el 15/12/2026; aplicar en
-- el entorno compartido requiere autorización del responsable.
--
-- 1) trusted_ip_from_headers: el nombre de cabecera por defecto pasa de
--    Netlify (x-nf-client-connection-ip) a Cloudflare (cf-connecting-ip).
--    Sin la GUC app.trusted_ip_header puesta, en Cloudflare la IP volvía
--    null y los límites por IP del lado SQL (p. ej. intentos de token de
--    acompañante, 0133) quedaban inactivos en silencio.
-- 2) confirm_web_payment: la moneda del pago sale del hotel
--    (coalesce a ARS) en vez de 'ARS' literal.
-- 3) hotel_set_staff_membership y set_membership_roles: no se puede dejar
--    un hotel sin ningún Administrador activo (desactivar o degradar al
--    último está bloqueado en la base). Además, hotel_set_staff_membership
--    ahora sincroniza membership_roles al cambiar el rol primario: antes
--    degradar por esa vía dejaba el rol anterior vigente en has_permission.

-- ===========================================================================
-- 1) IP confiable: cabecera de Cloudflare por defecto (base 0037)
-- ===========================================================================
create or replace function public.trusted_ip_from_headers()
returns text
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_headers jsonb;
  v_header  text;
  v_ip      text;
begin
  -- PostgREST publica las cabeceras en request.headers. Fuera de la plataforma
  -- (por ejemplo en tests) la GUC puede no existir: fail-open, como en la app.
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  if v_headers is null then
    return null;
  end if;

  -- La plataforma fija el nombre en app.trusted_ip_header; por defecto
  -- cf-connecting-ip (Cloudflare, corrección 0136: antes el default era el
  -- nombre de Netlify y en Cloudflare la IP volvía null en silencio).
  -- Nunca se lee x-forwarded-for: lo puede inventar el cliente.
  v_header := nullif(btrim(coalesce(current_setting('app.trusted_ip_header', true), '')), '');
  if v_header is null then
    v_header := 'cf-connecting-ip';
  end if;

  v_ip := nullif(btrim(v_headers ->> v_header), '');
  if v_ip is null or length(v_ip) > 64 or v_ip ~ '[[:space:],;]' then
    return null;
  end if;

  begin
    perform v_ip::inet;
  exception when others then
    return null;
  end;

  return lower(v_ip);
end;
$$;

revoke all on function public.trusted_ip_from_headers() from public;
grant execute on function public.trusted_ip_from_headers() to anon, authenticated;

-- ===========================================================================
-- 2) confirm_web_payment: moneda del hotel (base 0075)
-- ===========================================================================
create or replace function public.confirm_web_payment(
  p_booking_id   uuid,
  p_amount_cents integer,
  p_payment_id   text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking record;
  v_expected integer;
begin
  select b.id, b.hotel_id, b.code, b.status, b.total_cents, b.deposit_cents,
         coalesce(nullif(h.currency, ''), 'ARS') as currency
    into v_booking
  from public.bookings b
  join public.hotels h on h.id = b.hotel_id
  where b.id = p_booking_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Reserva no encontrada' using errcode = 'no_data_found';
  end if;

  if v_booking.status <> 'pending' then
    -- Idempotencia: un reintento del webhook no duplica el pago.
    return;
  end if;

  v_expected := coalesce(v_booking.deposit_cents, v_booking.total_cents);
  if p_amount_cents is null or p_amount_cents < v_expected then
    raise exception 'El pago no cubre la seña esperada de la reserva'
      using errcode = 'check_violation';
  end if;

  insert into public.payments
    (hotel_id, booking_id, amount_cents, currency, method, type, note, created_by)
  values
    (v_booking.hotel_id, v_booking.id, p_amount_cents, v_booking.currency, 'other',
     case when p_amount_cents >= v_booking.total_cents then 'full' else 'deposit' end,
     'Mercado Pago ' || p_payment_id, null);

  update public.bookings set status = 'confirmed', expires_at = null
  where id = v_booking.id;

  update public.booking_rooms set status = 'confirmed'
  where booking_id = v_booking.id and status = 'pending';

  perform public.log_audit(v_booking.hotel_id, 'confirm', 'booking', v_booking.id::text,
    jsonb_build_object('code', v_booking.code, 'via', 'mercadopago', 'payment_id', p_payment_id,
                       'amount_cents', p_amount_cents, 'deposit_cents', v_expected,
                       'total_cents', v_booking.total_cents));
end;
$$;

comment on function public.confirm_web_payment(uuid, integer, text) is
  'Confirma una reserva web validando el pago contra la seña esperada. El resto queda como saldo. Idempotente.';

revoke all on function public.confirm_web_payment(uuid, integer, text) from public, anon;
grant execute on function public.confirm_web_payment(uuid, integer, text) to authenticated;
grant execute on function public.confirm_web_payment(uuid, integer, text) to service_role;

-- ===========================================================================
-- 3) Último administrador activo (bases 0041 y 0072)
-- ===========================================================================
create or replace function public.hotel_set_staff_membership(
  p_hotel_id uuid,
  p_membership_id uuid,
  p_status text default null,
  p_role_code text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hotel_id     uuid;
  v_user_id      uuid;
  v_role_id      uuid;
  v_current_role text;
  v_is_platform  boolean;
  v_target_is_admin boolean;
  v_other_admins integer;
begin
  if not (
    public.is_platform_admin()
    or public.has_permission(p_hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente para gestionar el equipo'
      using errcode = 'insufficient_privilege';
  end if;

  select m.hotel_id, m.user_id into v_hotel_id, v_user_id
  from public.memberships m
  where m.id = p_membership_id;

  if v_hotel_id is null or v_hotel_id <> p_hotel_id then
    raise exception 'La membresía no pertenece a este hotel' using errcode = '22023';
  end if;

  select coalesce(pr.is_platform_admin, false) into v_is_platform
  from public.profiles pr
  where pr.id = v_user_id;

  if coalesce(v_is_platform, false) then
    raise exception 'No se puede modificar una cuenta de administrador global'
      using errcode = 'insufficient_privilege';
  end if;

  if v_user_id = auth.uid() then
    select r.code into v_current_role
    from public.roles r
    join public.memberships m on m.role_id = r.id
    where m.id = p_membership_id;

    if p_status = 'disabled'
       or (p_role_code is not null and p_role_code <> v_current_role) then
      raise exception 'No podés cambiar tu propio rol ni desactivar tu acceso'
        using errcode = '22023';
    end if;
  end if;

  if p_status is not null and p_status not in ('active', 'disabled') then
    raise exception 'Estado inválido' using errcode = '22023';
  end if;

  if p_role_code is not null then
    select r.id into v_role_id
    from public.roles r
    where r.hotel_id = v_hotel_id and r.code = p_role_code;

    if v_role_id is null then
      raise exception 'El rol % no existe en ese hotel', p_role_code
        using errcode = '22023';
    end if;
  end if;

  -- Último administrador activo (0136): no se puede desactivar ni degradar
  -- al único Administrador del hotel que queda activo.
  select exists (
    select 1 from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = p_membership_id and r.code = 'hotel_admin'
  ) or (
    not exists (select 1 from public.membership_roles mr2 where mr2.membership_id = p_membership_id)
    and exists (
      select 1 from public.roles r
      where r.id = (select role_id from public.memberships where id = p_membership_id)
        and r.code = 'hotel_admin'
    )
  ) into v_target_is_admin;

  if v_target_is_admin
     and (p_status = 'disabled' or (p_role_code is not null and p_role_code <> 'hotel_admin')) then
    select count(*) into v_other_admins
    from public.memberships m
    where m.hotel_id = v_hotel_id
      and m.id <> p_membership_id
      and m.status = 'active'
      and (
        exists (
          select 1 from public.membership_roles mr
          join public.roles r on r.id = mr.role_id
          where mr.membership_id = m.id and r.code = 'hotel_admin'
        )
        or (
          not exists (select 1 from public.membership_roles mr2 where mr2.membership_id = m.id)
          and exists (
            select 1 from public.roles r
            where r.id = m.role_id and r.code = 'hotel_admin'
          )
        )
      );
    if v_other_admins = 0 then
      raise exception 'Es el último Administrador activo del hotel: asigná otro antes de quitarle el rol o desactivarlo'
        using errcode = '22023';
    end if;
  end if;

  update public.memberships
  set status = coalesce(p_status, status),
      role_id = coalesce(v_role_id, role_id),
      updated_at = now()
  where id = p_membership_id;

  -- Sincroniza membership_roles con el nuevo rol primario (0136): sin esto,
  -- has_permission seguía uniendo el rol anterior y degradar no revocaba.
  if v_role_id is not null then
    delete from public.membership_roles where membership_id = p_membership_id;
    insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
    values (p_membership_id, v_hotel_id, v_user_id, v_role_id)
    on conflict do nothing;
  end if;

  insert into public.audit_log (hotel_id, actor_user_id, action, entity, entity_id, detail)
  values (
    v_hotel_id,
    auth.uid(),
    'staff.membership_update',
    'membership',
    p_membership_id::text,
    jsonb_build_object('status', p_status, 'role_code', p_role_code)
  );
end;
$$;

create or replace function public.set_membership_roles(
  p_membership_id uuid,
  p_role_codes    text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_membership record;
  v_roles     text[];
  v_has_admin_before boolean;
  v_actor_is_hotel_admin boolean;
  v_other_admins integer;
begin
  select * into v_membership from public.memberships where id = p_membership_id for update;

  if v_membership.id is null then
    raise exception 'Membresía no encontrada' using errcode = 'no_data_found';
  end if;

  if not (
    public.is_platform_admin()
    or public.has_permission(v_membership.hotel_id, 'staff', 'manage')
  ) then
    raise exception 'Permiso insuficiente' using errcode = 'insufficient_privilege';
  end if;

  if auth.uid() = v_membership.user_id and not public.is_platform_admin() then
    raise exception 'No podés cambiar tus propios roles' using errcode = 'insufficient_privilege';
  end if;

  if array_length(coalesce(p_role_codes, array[]::text[]), 1) is null
     or coalesce(array_length(p_role_codes, 1), 0) = 0 then
    raise exception 'Asigná al menos un rol' using errcode = 'check_violation';
  end if;

  -- Valida que todos los códigos existan como roles de este hotel.
  if exists (
    select 1
    from unnest(p_role_codes) as requested(code)
    where not exists (
      select 1 from public.roles r
      where r.hotel_id = v_membership.hotel_id and r.code = requested.code
    )
  ) then
    raise exception 'Rol desconocido para este hotel' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct code), array[]::text[]) into v_roles
  from unnest(p_role_codes) as code;

  -- El rol Administrador del hotel (asignarlo o quitarlo) solo para admin de
  -- plataforma o para quien ya es Administrador del hotel en este hotel.
  select exists (
    select 1
    from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = p_membership_id and r.code = 'hotel_admin'
  ) or (
    not exists (
      select 1 from public.membership_roles mr2 where mr2.membership_id = p_membership_id
    )
    and exists (
      select 1 from public.roles r
      where r.id = v_membership.role_id and r.code = 'hotel_admin'
    )
  ) into v_has_admin_before;

  select exists (
    select 1
    from public.memberships m
    join public.roles r on r.code = 'hotel_admin'
    join public.membership_roles mr on mr.membership_id = m.id and mr.role_id = r.id
    where m.user_id = auth.uid()
      and m.hotel_id = v_membership.hotel_id
      and m.status = 'active'
  ) or exists (
    select 1
    from public.memberships m
    join public.roles r on r.id = m.role_id and r.code = 'hotel_admin'
    where m.user_id = auth.uid()
      and m.hotel_id = v_membership.hotel_id
      and m.status = 'active'
      and not exists (
        select 1 from public.membership_roles mr2 where mr2.membership_id = m.id
      )
  ) into v_actor_is_hotel_admin;

  if ('hotel_admin' = any (v_roles) or v_has_admin_before)
     and not public.is_platform_admin()
     and not v_actor_is_hotel_admin then
    raise exception 'Solo un administrador del hotel puede asignar o quitar el rol Administrador del hotel'
      using errcode = 'insufficient_privilege';
  end if;

  -- Último administrador activo (0136): quitar hotel_admin al único que
  -- queda activo dejaría el hotel sin Administrador del hotel.
  if v_has_admin_before and not ('hotel_admin' = any (v_roles)) then
    select count(*) into v_other_admins
    from public.memberships m
    where m.hotel_id = v_membership.hotel_id
      and m.id <> p_membership_id
      and m.status = 'active'
      and (
        exists (
          select 1 from public.membership_roles mr
          join public.roles r on r.id = mr.role_id
          where mr.membership_id = m.id and r.code = 'hotel_admin'
        )
        or (
          not exists (select 1 from public.membership_roles mr2 where mr2.membership_id = m.id)
          and exists (
            select 1 from public.roles r
            where r.id = m.role_id and r.code = 'hotel_admin'
          )
        )
      );
    if v_other_admins = 0 then
      raise exception 'Es el último Administrador activo del hotel: asigná otro antes de quitarle el rol'
        using errcode = '22023';
    end if;
  end if;

  delete from public.membership_roles where membership_id = p_membership_id;

  insert into public.membership_roles (membership_id, hotel_id, user_id, role_id)
  select p_membership_id, v_membership.hotel_id, v_membership.user_id, r.id
  from public.roles r
  where r.hotel_id = v_membership.hotel_id and r.code = any (v_roles);

  -- El primario queda como el primero de la lista (compatibilidad de listados).
  update public.memberships
  set role_id = (
    select r.id from public.roles r
    where r.hotel_id = v_membership.hotel_id and r.code = v_roles[1]
  )
  where id = p_membership_id;

  perform public.log_audit(
    v_membership.hotel_id, 'update', 'membership_roles', p_membership_id::text,
    jsonb_build_object('user_id', v_membership.user_id, 'roles', to_jsonb(v_roles))
  );
end;
$$;

comment on function public.set_membership_roles(uuid, text[]) is
  'Reemplaza los roles de una membresía. Asignar/quitar hotel_admin solo admin de plataforma o Administrador del hotel. Audita.';

revoke all on function public.set_membership_roles(uuid, text[]) from public, anon;
grant execute on function public.set_membership_roles(uuid, text[]) to authenticated;
