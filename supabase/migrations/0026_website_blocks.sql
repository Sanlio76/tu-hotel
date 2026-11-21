-- 0026 · Modelo de bloques del sitio — Etapa 5, tarea 5.1
-- Convierte el contenido plano (tagline, description, services, gallery, contact)
-- a { theme, blocks } con español por defecto. El sitio pasa a una sola página.

create or replace function public.website_to_blocks(src jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'theme', jsonb_build_object(
      'primary', '#0f766e',
      'accent', '#d97706',
      'background', '#fafaf9',
      'text', '#1c1917',
      'font', 'sans'
    ),
    'blocks', jsonb_build_array(
      jsonb_build_object(
        'type', 'hero',
        'content', jsonb_build_object(
          'es', jsonb_build_object(
            'subtitle', coalesce(src->>'tagline', ''),
            'body', coalesce(src->>'description', '')
          )
        )
      ),
      jsonb_build_object('type', 'rooms', 'content', '{}'::jsonb),
      jsonb_build_object(
        'type', 'services',
        'content', jsonb_build_object('es', coalesce(src->'services', '[]'::jsonb))
      ),
      jsonb_build_object('type', 'gallery', 'content', coalesce(src->'gallery', '[]'::jsonb)),
      jsonb_build_object('type', 'contact', 'content', coalesce(src->'contact', '{}'::jsonb))
    )
  );
$$;

update public.website_content
set
  published = public.website_to_blocks(published),
  draft     = public.website_to_blocks(draft)
where not (published ? 'blocks');
