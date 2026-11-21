-- 0004 · Catálogo de permisos
-- Datos de referencia. La matriz final rol × permiso se valida con la propietaria
-- y el personal antes de producción; acá solo se define el vocabulario.

insert into public.permissions (module, action, description) values
  ('rooms',       'view',      'Consultar habitaciones y su estado'),
  ('rooms',       'create',    'Crear habitaciones o categorías'),
  ('rooms',       'edit',      'Editar habitaciones o categorías'),
  ('rooms',       'manage',    'Administrar el módulo de habitaciones'),

  ('bookings',    'view',      'Consultar reservas y disponibilidad'),
  ('bookings',    'create',    'Crear reservas'),
  ('bookings',    'edit',      'Modificar reservas'),
  ('bookings',    'cancel',    'Cancelar reservas'),
  ('bookings',    'authorize', 'Autorizar excepciones de reserva'),
  ('bookings',    'manage',    'Administrar el módulo de reservas'),

  ('guests',      'view',      'Consultar fichas de huéspedes'),
  ('guests',      'create',    'Registrar huéspedes'),
  ('guests',      'edit',      'Editar datos de huéspedes'),
  ('guests',      'manage',    'Administrar el módulo de huéspedes'),

  ('reception',   'view',      'Consultar la operación de recepción'),
  ('reception',   'operate',   'Registrar check-in y check-out'),
  ('reception',   'authorize', 'Autorizar excepciones de recepción'),
  ('reception',   'manage',    'Administrar el módulo de recepción'),

  ('payments',    'view',      'Consultar pagos y saldos'),
  ('payments',    'create',    'Registrar movimientos de pago'),
  ('payments',    'authorize', 'Autorizar devoluciones y ajustes'),
  ('payments',    'manage',    'Administrar el módulo de pagos'),

  ('housekeeping','view',      'Consultar estado de limpieza'),
  ('housekeeping','operate',   'Actualizar tareas de limpieza'),
  ('housekeeping','manage',    'Administrar el módulo de limpieza'),

  ('maintenance', 'view',      'Consultar incidencias de mantenimiento'),
  ('maintenance', 'create',    'Registrar incidencias'),
  ('maintenance', 'manage',    'Administrar el módulo de mantenimiento'),

  ('website',     'view',      'Consultar contenido del sitio'),
  ('website',     'edit',      'Editar contenido en borrador'),
  ('website',     'publish',   'Publicar contenido'),
  ('website',     'manage',    'Administrar el módulo Sitio web'),

  ('staff',       'view',      'Consultar usuarios y roles del hotel'),
  ('staff',       'manage',    'Administrar usuarios, roles y permisos'),

  ('reports',     'view',      'Consultar reportes'),
  ('reports',     'export',    'Exportar reportes'),

  ('audit',       'read',      'Consultar el registro de auditoría'),

  ('settings',    'view',      'Consultar la configuración del hotel'),
  ('settings',    'manage',    'Administrar la configuración del hotel')
on conflict (module, action) do nothing;

-- ---------------------------------------------------------------------------
-- Plantillas de roles de plataforma (hotel_id NULL)
-- Se copian a cada hotel al crearlo. Los permisos son un punto de partida
-- PROPUESTO: la matriz definitiva se valida con la propietaria y el personal.
-- ---------------------------------------------------------------------------

insert into public.roles (hotel_id, code, name, is_system) values
  (null, 'hotel_admin',      'Dueño / administrador hotelero', true),
  (null, 'reception',        'Recepción',                      true),
  (null, 'content',          'Contenido / comunicación',       true),
  (null, 'reports_viewer',   'Consulta / reportes',            true),
  (null, 'housekeeping',     'Limpieza',                       true),
  (null, 'maintenance',      'Mantenimiento',                  true)
on conflict (hotel_id, code) do nothing;

-- Dueño / administrador hotelero: todo lo del hotel.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.hotel_id is null and r.code = 'hotel_admin'
on conflict do nothing;

-- Recepción: reservas, huéspedes, recepción, pagos (consulta y registro), limpieza (consulta).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (p.module, p.action) in (
  ('rooms', 'view'),
  ('bookings', 'view'), ('bookings', 'create'), ('bookings', 'edit'), ('bookings', 'cancel'),
  ('guests', 'view'), ('guests', 'create'), ('guests', 'edit'),
  ('reception', 'view'), ('reception', 'operate'),
  ('payments', 'view'), ('payments', 'create'),
  ('housekeeping', 'view'),
  ('reports', 'view')
)
where r.hotel_id is null and r.code = 'reception'
on conflict do nothing;

-- Contenido / comunicación: sitio web.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (p.module, p.action) in (
  ('website', 'view'), ('website', 'edit'), ('website', 'publish'),
  ('rooms', 'view')
)
where r.hotel_id is null and r.code = 'content'
on conflict do nothing;

-- Consulta / reportes: solo lectura.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (p.module, p.action) in (
  ('rooms', 'view'), ('bookings', 'view'), ('reports', 'view'), ('reports', 'export')
)
where r.hotel_id is null and r.code = 'reports_viewer'
on conflict do nothing;

-- Limpieza: estado de habitaciones y tareas.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (p.module, p.action) in (
  ('rooms', 'view'),
  ('housekeeping', 'view'), ('housekeeping', 'operate')
)
where r.hotel_id is null and r.code = 'housekeeping'
on conflict do nothing;

-- Mantenimiento: incidencias y bloqueos.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (p.module, p.action) in (
  ('rooms', 'view'),
  ('maintenance', 'view'), ('maintenance', 'create')
)
where r.hotel_id is null and r.code = 'maintenance'
on conflict do nothing;
