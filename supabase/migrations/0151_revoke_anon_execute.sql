-- 0151 — Etapa 1 del cierre de anon: EXECUTE solo donde corresponde (solo funciones).
--
-- Relevamiento previo (solo lectura, remoto + migraciones): 65 funciones
-- propias (owner postgres) con EXECUTE para anon/PUBLIC. La mayoría lo hereda
-- de los default privileges de Supabase (las migraciones revocaban solo
-- `public`, no `anon`). Uso indirecto por anon verificado antes de revocar:
-- políticas RLS — la única función propia referenciada por políticas para
-- anon es `agenda_city_has_published_hotel` (ya pública por diseño)—;
-- sin vistas propias en public; ningún default/columna generada ni CHECK usa
-- funciones propias. Las funciones llamadas desde adentro de otras
-- SECURITY DEFINER corren como el owner, sin necesitar EXECUTE de anon.
--
-- Esta migración revoca EXECUTE de anon (y PUBLIC, tras asegurar el grant a
-- authenticated) en las funciones internas/de sesión/de escritura que no
-- deben ser invocables sin sesión, aunque su cuerpo ya exige permiso
-- (42501 a anon): es higiene y defensa en profundidad. Conserva intacta la
-- allowlist pública (portal/check-in web por token, cotizaciones públicas,
-- agenda pública, `trusted_ip_from_headers`): ver
-- tests/db/anon_execute_allowlist.test.ts, que además falla si aparece una
-- función nueva con EXECUTE para anon/PUBLIC no declarada.
--
-- Y para que no recurra: revoca EXECUTE de anon y PUBLIC en los default
-- privileges de los roles que crean funciones en public (postgres, y
-- supabase_admin si existe y se puede; si no, notice y sigue). Las funciones
-- futuras deberán concederse explícitamente. No toca tablas ni Storage.

-- INSERT/UPDATE/REPORTES con chequeo interno (has_permission/is_hotel_member):
grant execute on function public.adr_report(uuid, date, date) to authenticated, service_role;
revoke execute on function public.adr_report(uuid, date, date) from anon, public;
grant execute on function public.arrivals_departures(uuid, date, date) to authenticated, service_role;
revoke execute on function public.arrivals_departures(uuid, date, date) from anon, public;
grant execute on function public.booking_balance(uuid) to authenticated, service_role;
revoke execute on function public.booking_balance(uuid) from anon, public;
grant execute on function public.current_agenda_pricing() to authenticated, service_role;
revoke execute on function public.current_agenda_pricing() from anon, public;
grant execute on function public.expire_pending_bookings_for_hotel(uuid) to authenticated, service_role;
revoke execute on function public.expire_pending_bookings_for_hotel(uuid) from anon, public;
grant execute on function public.occupancy_report(uuid, date, date) to authenticated, service_role;
revoke execute on function public.occupancy_report(uuid, date, date) from anon, public;
grant execute on function public.publish_website_content(uuid) to authenticated, service_role;
revoke execute on function public.publish_website_content(uuid) from anon, public;
grant execute on function public.revenue_report(uuid, date, date) to authenticated, service_role;
revoke execute on function public.revenue_report(uuid, date, date) from anon, public;
grant execute on function public.room_occupancy(uuid) to authenticated, service_role;
revoke execute on function public.room_occupancy(uuid) from anon, public;
grant execute on function public.set_category_stay_rules(uuid, uuid, integer, integer, smallint[], smallint[]) to authenticated, service_role;
revoke execute on function public.set_category_stay_rules(uuid, uuid, integer, integer, smallint[], smallint[]) from anon, public;
grant execute on function public.set_hotel_billing(uuid, bigint) to authenticated, service_role;
revoke execute on function public.set_hotel_billing(uuid, bigint) from anon, public;
grant execute on function public.set_hotel_stay_rules(uuid, integer, integer, smallint[], smallint[]) to authenticated, service_role;
revoke execute on function public.set_hotel_stay_rules(uuid, integer, integer, smallint[], smallint[]) from anon, public;
grant execute on function public.set_membership_status(uuid, uuid, text) to authenticated, service_role;
revoke execute on function public.set_membership_status(uuid, uuid, text) from anon, public;
grant execute on function public.set_room_clean_status(uuid, text) to authenticated, service_role;
revoke execute on function public.set_room_clean_status(uuid, text) from anon, public;
grant execute on function public.set_site_published(uuid, boolean) to authenticated, service_role;
revoke execute on function public.set_site_published(uuid, boolean) from anon, public;
grant execute on function public.user_can_sell_at_point(uuid, uuid) to authenticated, service_role;
revoke execute on function public.user_can_sell_at_point(uuid, uuid) from anon, public;

-- Helpers de sesión (anon obtenía false/null/vacío; authenticated los usa en
-- políticas RLS y en funciones definer, por eso se les asegura el grant):
grant execute on function public.agenda_organizer_id() to authenticated, service_role;
revoke execute on function public.agenda_organizer_id() from anon, public;
grant execute on function public.agenda_user_member_city(text) to authenticated, service_role;
revoke execute on function public.agenda_user_member_city(text) from anon, public;
grant execute on function public.assert_report_range(date, date) to authenticated, service_role;
revoke execute on function public.assert_report_range(date, date) from anon, public;
grant execute on function public.get_session_context() to authenticated, service_role;
revoke execute on function public.get_session_context() from anon, public;
grant execute on function public.has_permission(uuid, text, text) to authenticated, service_role;
revoke execute on function public.has_permission(uuid, text, text) from anon, public;
grant execute on function public.is_agenda_editor() to authenticated, service_role;
revoke execute on function public.is_agenda_editor() from anon, public;
grant execute on function public.is_hotel_member(uuid) to authenticated, service_role;
revoke execute on function public.is_hotel_member(uuid) from anon, public;
grant execute on function public.is_platform_admin() to authenticated, service_role;
revoke execute on function public.is_platform_admin() from anon, public;

-- Helpers puros y funciones de trigger (su ejecución como trigger no depende
-- del EXECUTE del usuario que dispara el evento):
grant execute on function public.agenda_validate_event_links() to authenticated, service_role;
revoke execute on function public.agenda_validate_event_links() from anon, public;
grant execute on function public.audit_membership_change() to authenticated, service_role;
revoke execute on function public.audit_membership_change() from anon, public;
grant execute on function public.audit_role_change() to authenticated, service_role;
revoke execute on function public.audit_role_change() from anon, public;
grant execute on function public.block_audit_mutation() to authenticated, service_role;
revoke execute on function public.block_audit_mutation() from anon, public;
grant execute on function public.block_payment_mutation() to authenticated, service_role;
revoke execute on function public.block_payment_mutation() from anon, public;
grant execute on function public.guard_agenda_editor_exclusion() to authenticated, service_role;
revoke execute on function public.guard_agenda_editor_exclusion() from anon, public;
grant execute on function public.guard_guest_pin_renewal_columns() to authenticated, service_role;
revoke execute on function public.guard_guest_pin_renewal_columns() from anon, public;
grant execute on function public.guard_payment_reversal() to authenticated, service_role;
revoke execute on function public.guard_payment_reversal() from anon, public;
grant execute on function public.guard_pos_sale_point() to authenticated, service_role;
revoke execute on function public.guard_pos_sale_point() from anon, public;
grant execute on function public.normalize_agenda_city(text) to authenticated, service_role;
revoke execute on function public.normalize_agenda_city(text) from anon, public;
grant execute on function public.normalize_last_name(text) to authenticated, service_role;
revoke execute on function public.normalize_last_name(text) from anon, public;
grant execute on function public.notify_web_booking() to authenticated, service_role;
revoke execute on function public.notify_web_booking() from anon, public;
grant execute on function public.pos_sales_qr_pending() to authenticated, service_role;
revoke execute on function public.pos_sales_qr_pending() from anon, public;
grant execute on function public.set_updated_at() to authenticated, service_role;
revoke execute on function public.set_updated_at() from anon, public;
grant execute on function public.sync_membership_primary_role() to authenticated, service_role;
revoke execute on function public.sync_membership_primary_role() from anon, public;
grant execute on function public.website_to_blocks(jsonb) to authenticated, service_role;
revoke execute on function public.website_to_blocks(jsonb) from anon, public;

-- Helper de plataforma (solo existe en el remoto de Supabase): se revoca solo si está.
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'grant execute on function public.rls_auto_enable() to authenticated, service_role';
    execute 'revoke execute on function public.rls_auto_enable() from anon, public';
  end if;
end $$;

-- Que las funciones nuevas no hereden EXECUTE para anon ni PUBLIC: a partir
-- de acá, toda función nueva nace sin EXECUTE para anon/PUBLIC y deberá
-- concederse explícitamente (a authenticated siempre; a anon solo si es
-- pública por diseño y se declara en el guard test).
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres in schema public revoke execute on functions from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    begin
      execute 'alter default privileges for role supabase_admin in schema public revoke execute on functions from anon';
    exception when insufficient_privilege then
      raise notice '0151: sin permiso para alterar default privileges de supabase_admin; se continúa sin ese ajuste';
    end;
  end if;
end $$;
