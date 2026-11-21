-- 0030 · Ficha ampliada de huéspedes — Etapa 6, tarea 6.5

alter table public.guests
  add column document    text,
  add column notes       text,
  add column preferences text;

comment on column public.guests.document is 'Documento (DNI/pasaporte), opcional.';
comment on column public.guests.notes is 'Notas internas del huésped.';
comment on column public.guests.preferences is 'Preferencias (texto libre; se puede estructurar después).';
