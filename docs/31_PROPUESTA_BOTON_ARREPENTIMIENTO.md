# Propuesta — Botón de arrepentimiento (Parte B)

> **Estado: implementado en la rama `feat-boton-arrepentimiento`, con la migración
> 0159 escrita y SIN aplicar, sin mergear y sin publicar.** El SQL de abajo fue el
> borrador de la propuesta; el texto final vive en
> `supabase/migrations/0159_boton_arrepentimiento.sql` de esa rama (RPC solo
> `service_role`, límite atómico por IP+hotel sin bloquear el código, avisos
> agrupados y resolución por RPC con permiso y auditoría, según lo pedido al
> programarla).

## Marco citado (verificado contra el Boletín Oficial)

- **Disposición 954/2025** (Subsecretaría de Defensa del Consumidor y Lealtad
  Comercial, B.O. 04/09/2025), arts. 1, 2 inc. c, 3 y 5:
  - Art. 1: quien vende a distancia debe tener «a simple vista, en lugar destacado
    y en el primer acceso» un enlace «BOTÓN DE ARREPENTIMIENTO» para pedir la
    revocación de la aceptación (Ley 24.240 art. 34; CCyC art. 1110). Al usarlo
    no puede exigirse **registración previa ni ningún otro trámite adicional**.
  - Art. 2 inc. c: en contrataciones turísticas con fecha determinada (locaciones
    hoteleras incluidas) rige la regla del inc. b: la comunicación debe hacerse
    **con al menos 24 horas de anticipación** a la fecha.
  - Art. 3: exenciones (casos del CCyC art. 1116 salvo pacto en contrario; servicio
    ya utilizado/consumido; reventa e integración en procesos productivos;
    perecederos). Si aplican, las evalúa el hotel caso por caso.
  - Art. 5: dentro de las **24 horas** siguientes y **por el mismo medio**, el
    proveedor debe informar el **código de identificación o registración** de la
    petición y arbitrar las medidas para efectivizar la revocación/baja.
- **Disposición 3/2026** (Dirección Nacional de Defensa del Consumidor y Arbitraje
  del Consumo, B.O. 06/02/2026), art. 1: aclara el art. 1 de la 954/2025 — el
  consumidor debe cumplimentar los mecanismos de **verificación de identidad**
  previstos por el proveedor, siempre que sean razonables, por medios habituales
  y con finalidad exclusiva de verificación de identidad y seguridad. Pedir el
  código de reserva + un dato de contacto (email o teléfono) entra en ese margen;
  pedir una cuenta o un trámite extra, no.

## Diseño propuesto (sin cuenta, sin oráculo, sin cancelación automática)

1. **Acceso:** página pública `/h/[slug]/arrepentimiento`, enlazada desde el pie
   y destacada en el primer acceso del sitio (encabezado o bloque inicial), con
   el rótulo «Botón de arrepentimiento» / «Withdrawal button». Sin login.
2. **Formulario mínimo:** código de reserva (`RG-…`) y **un** dato de contacto
   (email o teléfono), en ES/EN. Nada más.
3. **Verificación razonable (Disp. 3/2026):** el servidor compara código + contacto
   contra la reserva del hotel (`bookings.code` + `guests.email/phone`). Nunca
   devuelve «esa reserva existe / no existe»: la respuesta es siempre la misma.
4. **Registro siempre:** cada intento válido queda registrado con código de
   registro propio (`ARR-…`), fecha, hotel y resultado interno (coincide / no
   coincide, visible solo para el hotel). La pantalla muestra el mismo texto y
   el código de registro para todos (art. 5 por el mismo medio, inmediato).
5. **Límite de intentos:** conteo por hotel + IP (hash, sin guardar la IP cruda)
   y por hotel + código intentado, en ventana de 1 hora. Al superar el límite,
   la respuesta genérica indica reintentar más tarde; el intento queda auditado.
6. **Aviso al hotel:** al coincidir código+contacto, se crea una notificación en
   el panel (`notifications`) y una entrada de auditoría; el hotel la ve en su
   bandeja de solicitudes de arrepentimiento.
7. **Lo resuelve el hotel:** el sistema **no** cancela la reserva ni devuelve
   dinero. El personal registra la resolución (estado, nota y, en su caso,
   devolución según la política de cancelación publicada en los Términos y la
   normativa aplicable). Queda el recordatorio de las 24 h del art. 5 y la
   marca de cercanía al check-in (regla de las 24 h del art. 2 inc. c) para que
   el hotel evalúe exenciones del art. 3.
8. **Sin efecto sobre la reserva:** hasta que el hotel resuelva, la reserva sigue
   como está. Si el hotel acepta el arrepentimiento, lo procesa con las
   funciones de cobro/cancelación existentes (nunca borrando movimientos).

## ¿Hace falta migración?

**Sí.** Una tabla nueva con RLS por hotel, una RPC pública (`anon`) que registra
sin filtrar existencia, y (en la etapa de implementación) la vista del panel y
las notificaciones. No se reutiliza `bookings` porque el arrepentimiento es un
pedido del consumidor sobre una contratación, con registro propio y código
propio (art. 5), y debe poder registrar intentos que no coinciden.

## Borrador de SQL (futura 0159 — NO aplicado; este archivo no vive en `supabase/migrations/`)

```sql
-- BORRADOR 0159 · Botón de arrepentimiento: registro de pedidos del consumidor.
-- Sin cuenta ni registración previa (Disp. 954/2025 art. 1). La RPC pública
-- registra cada intento y responde siempre igual (no confirma si la reserva
-- existe). El hotel resuelve: esto no cancela ni devuelve dinero.

create sequence public.withdrawal_code_seq;
revoke all on sequence public.withdrawal_code_seq from public;

create table public.withdrawal_requests (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels (id) on delete cascade,
  registration_code text not null
                      default 'ARR-' || lpad(nextval('public.withdrawal_code_seq')::text, 6, '0'),
  booking_id        uuid references public.bookings (id) on delete set null,
  matched           boolean not null default false,
  contact_kind      text not null check (contact_kind in ('email', 'phone')),
  contact_value     text not null,          -- email normalizado o teléfono (solo dígitos)
  code_hash         text not null,          -- sha256 del código intentado (para el límite)
  ip_hash           text not null,          -- sha256 de la IP (nunca la IP cruda)
  status            text not null default 'received'
                      check (status in ('received', 'in_review', 'resolved', 'rejected')),
  resolution_note   text,
  resolved_by       uuid references auth.users (id) on delete set null,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  constraint withdrawal_requests_code_unique unique (registration_code)
);

alter table public.withdrawal_requests enable row level security;

-- El hotel lee y resuelve las suyas; nadie inserta directo (solo la RPC).
create policy withdrawal_requests_select on public.withdrawal_requests
  for select to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'bookings', 'view'));

create policy withdrawal_requests_update on public.withdrawal_requests
  for update to authenticated
  using (public.is_platform_admin() or public.has_permission(hotel_id, 'bookings', 'manage'))
  with check (public.is_platform_admin() or public.has_permission(hotel_id, 'bookings', 'manage'));

create or replace function public.submit_withdrawal_request(
  p_hotel_id      uuid,
  p_booking_code  text,
  p_contact_kind  text,
  p_contact_value text,
  p_ip_hash       text
)
returns table (registration_code text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code    text := upper(trim(coalesce(p_booking_code, '')));
  v_contact text := case when p_contact_kind = 'email'
                         then lower(trim(coalesce(p_contact_value, '')))
                         else regexp_replace(coalesce(p_contact_value, ''), '\D', '', 'g') end;
  v_booking record;
  v_matched boolean := false;
  v_attempts integer;
begin
  if p_contact_kind not in ('email', 'phone')
     or char_length(v_code) not between 4 and 20
     or char_length(v_contact) not between 5 and 254
     or char_length(coalesce(p_ip_hash, '')) = 0 then
    raise exception 'Datos inválidos' using errcode = 'check_violation';
  end if;

  -- Límite de intentos: 10 por IP+hotel y 5 por código+hotel en la última hora.
  select count(*) into v_attempts
  from public.withdrawal_requests
  where hotel_id = p_hotel_id
    and created_at > now() - interval '1 hour'
    and (ip_hash = p_ip_hash or code_hash = encode(sha256(convert_to(v_code, 'UTF8')), 'hex'));
  if v_attempts >= 10 then
    raise exception 'rate_limited' using errcode = 'object_not_in_prerequisite';
  end if;

  -- Coincidencia interna (nunca se devuelve tal cual al consumidor).
  select b.id, b.check_in, g.email as guest_email, g.phone as guest_phone
    into v_booking
  from public.bookings b
  join public.guests g on g.id = b.guest_id
  where b.hotel_id = p_hotel_id and upper(b.code) = v_code;

  if found then
    v_matched := case
      when p_contact_kind = 'email' then lower(coalesce(v_booking.guest_email, '')) = v_contact
      else right(regexp_replace(coalesce(v_booking.guest_phone, ''), '\D', '', 'g'), 10)
             = right(v_contact, 10) and right(v_contact, 10) <> ''
    end;
  end if;

  insert into public.withdrawal_requests
    (hotel_id, booking_id, matched, contact_kind, contact_value, code_hash, ip_hash)
  values
    (p_hotel_id,
     case when v_matched then v_booking.id else null end,
     v_matched, p_contact_kind, v_contact,
     encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), p_ip_hash)
  returning withdrawal_requests.registration_code into registration_code;

  if v_matched then
    perform public.log_audit(
      p_hotel_id, 'create', 'withdrawal_request', registration_code,
      jsonb_build_object('booking_code', v_code, 'check_in', v_booking.check_in));
    -- Aviso al hotel (bandeja existente): se completa en la etapa de código
    -- con la forma exacta de notifications de 0023.
  end if;

  return next;
end;
$$;

revoke all on function public.submit_withdrawal_request(uuid, text, text, text, text) from public;
grant execute on function public.submit_withdrawal_request(uuid, text, text, text, text)
  to anon, authenticated;
```

## Pendiente de decisión (antes de programar la Parte B)

- Plazos exactos del límite de intentos y si el exceso bloquea o solo registra.
- Canal de aviso al hotel además de la bandeja (email interno del hotel no debe
  salir a direcciones reales sin autorización, como el resto del sistema).
- Texto ES/EN aprobado y lugar exacto «en el primer acceso» en pantallas con
  Galería (parte móvil obligatoria vs. enlace destacado en encabezado).
- Si el hotel sin datos legales/términos publicados igual debe mostrar el botón
  (la obligación es del proveedor que vende a distancia; propuesta: sí, siempre
  que el sitio esté publicado, porque es un derecho del consumidor).
