-- Colecciones públicas (#371, parte de #370): perfil público en profiles, funciones de lectura
-- para anon y authenticated, check_collection_slug(), is_public_plant_photo() y las políticas
-- de lectura de fotos en storage.objects (ver la migración 20261203100000_colecciones_publicas.sql).
--
-- El esquema storage es la simulación de scripts/db-desechable/supabase-minimo.sql: se prueban
-- las políticas tal como las evalúa Postgres (leer, listar, descargar y firmar una URL son un
-- select), no la API de Storage.
--
-- Datos de partida, insertados como postgres (sin RLS):
--   - user_a, «Ana Orquídeas» (orquideas-de-ana), colección pública:
--       A1, enlazada a Cattleya labiata, dos fotos y dos registros de bitácora (uno con foto);
--       A2, por validar («Cattleya rarísima»), sin fotos, la más reciente;
--       A3, perdida, con una foto.
--     En su carpeta hay además una foto antigua de A1 que ya no es de ninguna fila y un archivo
--     suelto.
--   - user_b, «Bruno» (bruno), con nombre y dirección pero privada; una planta con foto.
--   - user_c, «Carla» (carla), pública y sin plantas.
--   - user_d, «Álvaro» (alvaro), pública, con una planta sin foto.

insert into public.species (scientific_name, genus_id, type, status, source)
values ('Cattleya labiata', pruebas.genero('Cattleya'), 'species', 'validated', 'curated');

insert into public.profiles (id, public_name, public_slug, public_since)
values
  ('user_a', 'Ana Orquídeas', 'orquideas-de-ana', now()),
  ('user_b', 'Bruno', 'bruno', null),
  ('user_c', 'Carla', 'carla', now()),
  ('user_d', 'Álvaro', 'alvaro', now());

insert into public.plants (id, user_id, entered_name, species_id, created_at, notes, location, origin, nickname,
                           flower_color, acquired_on)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'Mi labiata', pruebas.especie('Cattleya labiata'),
   '2026-01-01', 'Florece en otoño', 'Balcón', 'Vivero Moyobamba', 'La grande', 'pink', '2025-12-24');
insert into public.plants (id, user_id, entered_name, genus_id, type, created_at, status)
values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'user_a', 'Cattleya rarísima', pruebas.genero('Cattleya'), 'unknown',
   '2026-02-01', 'active'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'user_a', 'Perdida', pruebas.genero('Vanda'), 'unknown',
   '2026-01-15', 'lost'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_b', 'Planta de B', pruebas.genero('Vanda'), 'unknown',
   '2026-01-01', 'active'),
  ('dddddddd-0000-4000-8000-000000000001', 'user_d', 'Vanda de Álvaro', pruebas.genero('Vanda'), 'unknown',
   '2026-01-01', 'active');

insert into public.plant_photos (plant_id, user_id, photo_path, thumbnail_path, in_bloom, position, note)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp', false, 0, null),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v2.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v2.webp', true, 1, 'En flor'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'user_a',
   'user_a/aaaaaaaa-0000-4000-8000-000000000003/photo-v1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000003/thumb-v1.webp', false, 0, null),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_b',
   'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp',
   'user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp', false, 0, null);

insert into public.plant_log_entries (plant_id, user_id, type, title, description, photo_path, thumbnail_path, created_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'watering', 'Riego', null, null, null, '2026-03-01'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'nutrition', 'Abono', 'Media dosis',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp', '2026-03-02');

insert into storage.objects (bucket_id, name)
values
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v2.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v2.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-viejo.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000003/photo-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000003/thumb-v1.webp'),
  ('plant-photos', 'user_a/suelto.webp'),
  ('plant-photos', 'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp'),
  ('plant-photos', 'user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp');

-- Una página de coleccionistas: «nombre:dirección:plantas:miniatura» y el total y la página.
create function pg_temp.coleccionistas(tamano integer default 24, pagina integer default 1)
returns text
language sql
as $$
  select coalesce(
    string_agg(c.display_name || ':' || c.slug || ':' || c.plant_count || ':' || coalesce(c.sample_thumbnail_path, '-'),
               ', ' order by c.n)
      || ' (total ' || min(c.total_count) || ', página ' || min(c.current_page) || ')',
    'ninguno')
  from (
    select l.*, row_number() over () as n
    from public.list_public_collectors(tamano, pagina) l
  ) c
$$;

-- Una página de una colección: los nombres mostrados, el total y la página.
create function pg_temp.coleccion(direccion text, tamano integer default 48, pagina integer default 1)
returns text
language sql
as $$
  select coalesce(
    string_agg(c.display_name, ', ' order by c.n)
      || ' (total ' || min(c.total_count) || ', página ' || min(c.current_page) || ')',
    'ninguna')
  from (
    select l.*, row_number() over () as n
    from public.list_public_collection(direccion, tamano, pagina) l
  ) c
$$;

-- Los objetos de plant-photos que ve quien consulta, sin la carpeta del primer segmento
-- repetida, en orden.
create function pg_temp.fotos_visibles()
returns text
language sql
as $$
  select coalesce(string_agg(o.name, ', ' order by o.name), 'ninguna')
  from storage.objects o
  where o.bucket_id = 'plant-photos'
$$;

-- Todo lo que devuelven las funciones públicas para una dirección, como texto: sirve para
-- buscar en ello lo que no debe salir.
create function pg_temp.todo_lo_publico(direccion text)
returns text
language sql
as $$
  select concat_ws(' | ',
    (select json_agg(l)::text from public.list_public_collectors(100, 1) l),
    (select json_agg(c)::text from public.get_public_collector(direccion) c),
    (select json_agg(c)::text from public.list_public_collection(direccion, 100, 1) c),
    (select json_agg(f)::text from public.list_public_collection(direccion, 100, 1) c
       cross join lateral public.get_public_plant(direccion, c.id) f))
$$;

grant execute on all functions in schema pg_temp to public;

-- prueba: el perfil público tiene sus columnas, sin valores para quien no lo activa
select pruebas.iguales(
  'columnas públicas de profiles',
  (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
     from pg_attribute a
     where a.attrelid = 'public.profiles'::regclass and a.attname in ('public_name', 'public_slug', 'public_since')),
  'public_name:text, public_slug:text, public_since:timestamp with time zone'
);
insert into public.profiles (id) values ('user_nuevo');
select pruebas.iguales(
  'perfil nuevo',
  (select coalesce(public_name, '-') || ' ' || coalesce(public_slug, '-') || ' ' || coalesce(public_since::text, '-')
     from public.profiles where id = 'user_nuevo'),
  '- - -'
);

-- prueba: sin activar nada, ninguna colección, planta, foto ni nombre es visible para otra persona
update public.profiles set public_since = null;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('coleccionistas', pg_temp.coleccionistas(), 'ninguno');
select pruebas.iguales('cabecera', (select count(*) from public.get_public_collector('orquideas-de-ana')), 0::bigint);
select pruebas.iguales('colección', pg_temp.coleccion('orquideas-de-ana'), 'ninguna');
select pruebas.iguales(
  'ficha',
  (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001')),
  0::bigint
);
select pruebas.iguales('fotos que ve anon', pg_temp.fotos_visibles(), 'ninguna');
select pruebas.comprobar(
  'is_public_plant_photo',
  not public.is_public_plant_photo('user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp')
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales('coleccionistas para user_b', pg_temp.coleccionistas(), 'ninguno');
select pruebas.iguales('colección de user_a para user_b', pg_temp.coleccion('orquideas-de-ana'), 'ninguna');
select pruebas.iguales(
  'fotos que ve user_b',
  pg_temp.fotos_visibles(),
  'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp, user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp'
);
-- Ni siquiera el dueño ve la suya por las funciones públicas mientras es privada.
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales('colección privada para su dueño', pg_temp.coleccion('orquideas-de-ana'), 'ninguna');

-- prueba: una colección privada y una dirección que no existe son indistinguibles
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'privada (bruno) e inexistente',
  (select count(*) from public.get_public_collector('bruno'))
    || ' ' || (select count(*) from public.get_public_collector('no-existe'))
    || ' ' || pg_temp.coleccion('bruno') || ' ' || pg_temp.coleccion('no-existe')
    || ' ' || (select count(*) from public.get_public_plant('bruno', 'bbbbbbbb-0000-4000-8000-000000000001'))
    || ' ' || (select count(*) from public.get_public_plant('no-existe', 'bbbbbbbb-0000-4000-8000-000000000001')),
  '0 0 ninguna ninguna 0 0'
);
select pruebas.iguales('cabecera con dirección nula', (select count(*) from public.get_public_collector(null)), 0::bigint);

-- prueba: el listado de coleccionistas: solo las colecciones públicas con plantas activas, en orden alfabético y paginado
-- Carla es pública pero no tiene plantas: no sale en el listado. Bruno es privado. Álvaro va
-- antes que Ana (sin tildes ni mayúsculas). La miniatura de Ana es la principal de A1, su
-- planta activa con foto más reciente (A2 es más reciente pero no tiene foto; A3 está perdida).
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'primera página',
  pg_temp.coleccionistas(),
  'Álvaro:alvaro:1:-, Ana Orquídeas:orquideas-de-ana:2:user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp '
    || '(total 2, página 1)'
);
select pruebas.iguales(
  'página 2 de 1',
  pg_temp.coleccionistas(1, 2),
  'Ana Orquídeas:orquideas-de-ana:2:user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp (total 2, página 2)'
);
select pruebas.iguales('más allá de la última', pg_temp.coleccionistas(1, 99), pg_temp.coleccionistas(1, 2));
select pruebas.iguales('página nula, cero o negativa', pg_temp.coleccionistas(1, -3), pg_temp.coleccionistas(1, 1));
select pruebas.iguales('tamaño nulo, cero o negativo', pg_temp.coleccionistas(0, 1), pg_temp.coleccionistas(null, 1));
-- Tope de 100 por página: con 120 coleccionistas, una página de 500 trae 100.
reset role;
insert into public.profiles (id, public_name, public_slug, public_since)
select 'user_x' || i, 'Coleccionista ' || i, 'coleccionista-' || i, now() from generate_series(1, 120) i;
insert into public.plants (user_id, entered_name, genus_id, type)
select 'user_x' || i, 'Planta', pruebas.genero('Vanda'), 'unknown' from generate_series(1, 120) i;
set local role anon;
select pruebas.iguales(
  'tope de página',
  (select count(*) || ' de ' || min(total_count) from public.list_public_collectors(500, 1)),
  '100 de 122'
);

-- prueba: la cabecera de una colección: nombre, dirección y plantas activas, también si está vacía
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'cabeceras',
  (select string_agg(c.display_name || ':' || c.slug || ':' || c.plant_count, ', ')
     from unnest(array['orquideas-de-ana', 'carla', '  Orquideas-DE-Ana ']) d
     cross join lateral public.get_public_collector(d) c),
  'Ana Orquídeas:orquideas-de-ana:2, Carla:carla:0, Ana Orquídeas:orquideas-de-ana:2'
);

-- prueba: la colección: las plantas activas de la más reciente a la más antigua, con el nombre por validar tal como se escribió
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'colección de Ana',
  pg_temp.coleccion('orquideas-de-ana'),
  'Cattleya rarísima, Cattleya labiata (total 2, página 1)'
);
select pruebas.iguales('colección vacía', pg_temp.coleccion('carla'), 'ninguna');
select pruebas.iguales('página 2 de 1', pg_temp.coleccion('orquideas-de-ana', 1, 2), 'Cattleya labiata (total 2, página 2)');
select pruebas.iguales('más allá de la última', pg_temp.coleccion('orquideas-de-ana', 1, 50), pg_temp.coleccion('orquideas-de-ana', 1, 2));
select pruebas.iguales('tamaño cero', pg_temp.coleccion('orquideas-de-ana', 0, 1), pg_temp.coleccion('orquideas-de-ana'));
select pruebas.iguales(
  'datos de la tarjeta de A1',
  (select concat_ws(' | ', c.code, c.display_name, c.entered_name, c.scientific_name, c.genus_name, c.type, c.validation,
                    c.acquired_on, c.origin, c.location, c.nickname, c.notes, c.flower_color, c.photo_path, c.thumbnail_path,
                    c.main_photo_in_bloom, c.photo_count, c.created_at::date)
     from public.list_public_collection('orquideas-de-ana') c
     where c.id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'CAT-001 | Cattleya labiata | Mi labiata | Cattleya labiata | Cattleya | species | validated | 2025-12-24 | '
    || 'Vivero Moyobamba | Balcón | La grande | Florece en otoño | pink | '
    || 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp | user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp | '
    || 'f | 2 | 2026-01-01'
);
select pruebas.iguales(
  'tarjeta de A2, por validar y sin foto',
  (select concat_ws(' | ', c.display_name, c.entered_name, coalesce(c.scientific_name, '-'), c.genus_name, c.validation,
                    coalesce(c.photo_path, '-'), c.photo_count)
     from public.list_public_collection('orquideas-de-ana') c
     where c.id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  'Cattleya rarísima | Cattleya rarísima | - | Cattleya | pending | - | 0'
);
-- Tope de 100 por página.
reset role;
insert into public.plants (user_id, entered_name, genus_id, type)
select 'user_d', 'Relleno ' || i, pruebas.genero('Vanda'), 'unknown' from generate_series(1, 150) i;
set local role anon;
select pruebas.iguales(
  'tope de página',
  (select count(*) || ' de ' || min(total_count) from public.list_public_collection('alvaro', 1000, 1)),
  '100 de 151'
);

-- prueba: la ficha de un ejemplar: todos sus datos, sus fotos en orden y su bitácora de la más reciente a la más antigua
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'ficha de A1',
  (select concat_ws(' | ', f.code, f.display_name, f.entered_name, f.scientific_name, f.genus_name, f.type, f.validation,
                    f.acquired_on, f.origin, f.location, f.nickname, f.notes, f.flower_color, f.collector_name,
                    f.collector_slug, f.log_entry_count)
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001') f),
  'CAT-001 | Cattleya labiata | Mi labiata | Cattleya labiata | Cattleya | species | validated | 2025-12-24 | '
    || 'Vivero Moyobamba | Balcón | La grande | Florece en otoño | pink | Ana Orquídeas | orquideas-de-ana | 2'
);
select pruebas.iguales(
  'fotos de A1',
  (select string_agg(e ->> 'position' || ':' || (e ->> 'photo_path') || ':' || (e ->> 'in_bloom') || ':' || coalesce(e ->> 'note', '-'), ', '
                     order by o)
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001') f
     cross join lateral jsonb_array_elements(f.photos) with ordinality x (e, o)),
  '0:user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp:false:-, '
    || '1:user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v2.webp:true:En flor'
);
select pruebas.iguales(
  'bitácora de A1',
  (select string_agg((e ->> 'type') || ':' || (e ->> 'title') || ':' || coalesce(e ->> 'thumbnail_path', '-'), ', ' order by o)
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001') f
     cross join lateral jsonb_array_elements(f.log_entries) with ordinality x (e, o)),
  'nutrition:Abono:user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp, watering:Riego:-'
);
select pruebas.iguales(
  'claves de cada foto y de cada registro',
  (select (select string_agg(k, ',' order by k) from jsonb_object_keys(f.photos -> 0) k)
          || ' / ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(f.log_entries -> 0) k)
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001') f),
  'in_bloom,note,photo_path,position,taken_at,thumbnail_path / '
    || 'created_at,description,id,in_bloom,photo_path,thumbnail_path,title,type'
);
select pruebas.iguales(
  'ficha de A2 sin fotos ni bitácora',
  (select f.display_name || ' ' || f.photos::text || ' ' || f.log_entries::text || ' ' || f.log_entry_count
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000002') f),
  'Cattleya rarísima [] [] 0'
);
select pruebas.iguales(
  'perdida, de otro coleccionista por esta dirección, o inexistente',
  (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000003'))
    + (select count(*) from public.get_public_plant('orquideas-de-ana', 'bbbbbbbb-0000-4000-8000-000000000001'))
    + (select count(*) from public.get_public_plant('alvaro', 'aaaaaaaa-0000-4000-8000-000000000001'))
    + (select count(*) from public.get_public_plant('orquideas-de-ana', gen_random_uuid()))
    + (select count(*) from public.get_public_plant('orquideas-de-ana', null)),
  0::bigint
);
-- La bitácora trae los 100 más recientes y el total.
reset role;
insert into public.plant_log_entries (plant_id, user_id, type, title, created_at)
select 'aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'watering', 'Riego ' || i, timestamptz '2025-01-01' + i * interval '1 hour'
  from generate_series(1, 150) i;
set local role anon;
select pruebas.iguales(
  'tope de la bitácora',
  (select jsonb_array_length(f.log_entries) || ' de ' || f.log_entry_count || ', primero ' || (f.log_entries -> 0 ->> 'title')
          || ', último ' || (f.log_entries -> 99 ->> 'title')
     from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001') f),
  '100 de 152, primero Abono, último Riego 53'
);

-- prueba: ninguna función pública devuelve user_id, el id del perfil ni el correo
-- Ninguna columna se llama user_id ni id de perfil; y el id de Clerk de user_a no aparece en lo
-- que devuelven, salvo como primer segmento de las rutas del bucket (la carpeta del dueño, que
-- Storage necesita para firmar la URL; ver «Colecciones públicas» en supabase/README.md).
select pruebas.iguales(
  'columnas de salida con user_id, profile_id, email o correo',
  (select coalesce(string_agg(p.proname || '.' || a.nombre, ', '), 'ninguna')
     from pg_proc p
     cross join lateral unnest(p.proargnames, p.proargmodes) a (nombre, modo)
     where p.pronamespace = 'public'::regnamespace
       and p.oid::regprocedure::text = any (pruebas.funciones_de_colecciones_publicas())
       and a.modo = 't'
       and a.nombre ~ '(user|profile|owner).*id|email|correo'),
  'ninguna'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.comprobar(
  'el id de Clerk solo aparece como carpeta de una ruta del bucket',
  regexp_replace(pg_temp.todo_lo_publico('orquideas-de-ana'), 'user_a/[0-9a-f-]{36}/', '', 'g') !~ 'user_a'
);
select pruebas.comprobar(
  'las funciones devuelven datos (la comprobación anterior no es vacía)',
  pg_temp.todo_lo_publico('orquideas-de-ana') like '%Cattleya labiata%'
);

-- prueba: anon sigue sin leer profiles, plants, plant_photos ni plant_log_entries
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon lee profiles', 'select * from public.profiles', '42501');
select pruebas.debe_fallar('anon lee plants', 'select * from public.plants', '42501');
select pruebas.debe_fallar('anon lee plant_photos', 'select * from public.plant_photos', '42501');
select pruebas.debe_fallar('anon lee plant_log_entries', 'select * from public.plant_log_entries', '42501');
select pruebas.debe_fallar('anon comprueba una dirección', $$select public.check_collection_slug('libre')$$, '42501');
select pruebas.debe_fallar('anon activa una colección', $$update public.profiles set public_since = now()$$, '42501');

-- prueba: authenticated sigue leyendo solo su perfil y sus plantas en las tablas
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'lo que user_b lee de las tablas',
  (select string_agg(id, ', ') from public.profiles)
    || ' / ' || (select count(*) from public.plants where user_id = 'user_a')
    || ' / ' || (select count(*) from public.plant_photos where user_id = 'user_a')
    || ' / ' || (select count(*) from public.plant_log_entries where user_id = 'user_a'),
  'user_b / 0 / 0 / 0'
);
-- Pero ve la colección pública de user_a por las funciones, como cualquiera.
select pruebas.iguales('colección de Ana para user_b', pg_temp.coleccion('orquideas-de-ana'), 'Cattleya rarísima, Cattleya labiata (total 2, página 1)');

-- prueba: fotos: anon y otra cuenta leen solo las fotos de las plantas activas de una colección pública
-- Se ven las dos fotos de A1 y la de su bitácora (con sus miniaturas). No: la foto antigua de A1,
-- que ya no es de ninguna fila; el archivo suelto; las fotos de A3 (perdida); las de user_b
-- (privada); ni las de otro bucket.
insert into storage.buckets (id, name) values ('other-bucket', 'other-bucket');
insert into storage.objects (bucket_id, name)
values ('other-bucket', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'fotos que ve anon',
  pg_temp.fotos_visibles(),
  'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp, '
    || 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v2.webp, '
    || 'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v2.webp'
);
select pruebas.iguales('objetos de otros buckets que ve anon', (select count(*) from storage.objects where bucket_id <> 'plant-photos'), 0::bigint);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'fotos que ve user_b',
  pg_temp.fotos_visibles(),
  'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp, '
    || 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v2.webp, '
    || 'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp, user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v2.webp, '
    || 'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp, user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp'
);
-- El dueño sigue viendo todo lo de su carpeta.
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales('objetos que ve user_a', (select count(*) from storage.objects where bucket_id = 'plant-photos'), 10::bigint);
-- Rutas que no siguen la convención: falso, sin error.
select pruebas.iguales(
  'rutas raras',
  (select string_agg(public.is_public_plant_photo(r)::text, ',' order by n)
     from unnest(array['', 'user_a', 'user_a/no-es-uuid/photo-v1.webp', 'user_a/AAAAAAAA-0000-4000-8000-000000000001/photo-v1.webp',
                       '/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp', null]) with ordinality u (r, n)),
  'false,false,false,false,false,false'
);

-- prueba: fotos: nadie más que el dueño sube, reemplaza ni borra en una colección pública
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
set local storage.allow_delete_query = 'true';
select pruebas.debe_fallar(
  'anon sube a la carpeta de user_a',
  $$insert into storage.objects (bucket_id, name) values ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v9.webp')$$,
  '42501'
);
with cambiadas as (update storage.objects set metadata = '{}' returning 1)
select pruebas.iguales('filas que anon reemplaza', (select count(*) from cambiadas), 0::bigint);
with borradas as (delete from storage.objects returning 1)
select pruebas.iguales('filas que anon borra', (select count(*) from borradas), 0::bigint);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.debe_fallar(
  'user_b sube a la carpeta de user_a',
  $$insert into storage.objects (bucket_id, name) values ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v9.webp')$$,
  '42501'
);
with cambiadas as (update storage.objects set metadata = '{}' where name like 'user_a/%' returning 1)
select pruebas.iguales('filas de user_a que user_b reemplaza', (select count(*) from cambiadas), 0::bigint);
with borradas as (delete from storage.objects where name like 'user_a/%' returning 1)
select pruebas.iguales('filas de user_a que user_b borra', (select count(*) from borradas), 0::bigint);

-- prueba: al desactivar la colección deja de verse todo, fotos incluidas, y al reactivarla vuelve
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
update public.profiles set public_since = null;
select pruebas.iguales(
  'perfil de user_a tras desactivar',
  (select public_name || ' ' || public_slug || ' ' || coalesce(public_since::text, 'privada') from public.profiles),
  'Ana Orquídeas orquideas-de-ana privada'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'lo que ve anon',
  pg_temp.coleccionistas() || ' / ' || (select count(*) from public.get_public_collector('orquideas-de-ana'))
    || ' / ' || pg_temp.coleccion('orquideas-de-ana')
    || ' / ' || (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001'))
    || ' / ' || pg_temp.fotos_visibles(),
  'Álvaro:alvaro:1:- (total 1, página 1) / 0 / ninguna / 0 / ninguna'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'fotos de user_a que ve user_b',
  (select count(*) from storage.objects where name like 'user_a/%'),
  0::bigint
);
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
update public.profiles set public_since = now();
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('colección reactivada', pg_temp.coleccion('orquideas-de-ana'), 'Cattleya rarísima, Cattleya labiata (total 2, página 1)');
select pruebas.iguales('fotos que ve anon tras reactivar', (select count(*) from storage.objects), 6::bigint);

-- prueba: una planta que deja de estar activa desaparece de la colección, y sus fotos con ella
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
update public.plants set status = 'gifted' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'colección, ficha y fotos',
  pg_temp.coleccion('orquideas-de-ana')
    || ' / ' || (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001'))
    || ' / ' || pg_temp.fotos_visibles(),
  'Cattleya rarísima (total 1, página 1) / 0 / ninguna'
);

-- prueba: una planta ocultada por un administrador (#377) desaparece de la colección, y sus fotos con ella, como una que no está activa
-- El resto de la moderación está en moderacion.sql.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'Foto inapropiada');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'colección, ficha, fotos y listado',
  pg_temp.coleccion('orquideas-de-ana')
    || ' / ' || (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001'))
    || ' / ' || pg_temp.fotos_visibles()
    || ' / ' || pg_temp.coleccionistas(),
  'Cattleya rarísima (total 1, página 1) / 0 / ninguna / Álvaro:alvaro:1:-, Ana Orquídeas:orquideas-de-ana:1:- (total 2, página 1)'
);

-- prueba: el dueño activa su colección con un update de su perfil; la base limpia los textos y fija la fecha
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_nuevo", "role": "authenticated"}';
insert into public.profiles (id) values ('user_nuevo');
update public.profiles
  set public_name = '  Nueva   coleccionista ', public_slug = ' Mis-Orquideas-2 ', public_since = '2000-01-01';
select pruebas.iguales(
  'perfil tras activar',
  (select public_name || '|' || public_slug || '|' || (public_since = now()) from public.profiles),
  'Nueva coleccionista|mis-orquideas-2|true'
);
-- Mientras sigue pública, la fecha no cambia venga lo que venga.
update public.profiles set public_since = '2030-01-01', public_name = 'Otra';
select pruebas.iguales(
  'fecha tras intentar cambiarla',
  (select public_name || '|' || (public_since = now()) from public.profiles),
  'Otra|true'
);
-- Nombre o dirección vacíos pasan a null y, si es pública, no se puede.
select pruebas.debe_fallar(
  'dejar la dirección vacía siendo pública',
  $$update public.profiles set public_slug = '   '$$,
  '23514', 'profiles_public_requires_name_and_slug'
);
select pruebas.debe_fallar(
  'activar sin nombre',
  $$update public.profiles set public_name = null$$,
  '23514', 'profiles_public_requires_name_and_slug'
);
-- Desactivada, puede soltar la dirección.
update public.profiles set public_since = null, public_slug = '';
select pruebas.iguales('dirección soltada', (select coalesce(public_slug, 'null') from public.profiles), 'null');
-- No escribe el perfil de otro (RLS) ni las columnas que pone la base.
with cambiadas as (update public.profiles set public_name = 'Intrusa' where id = 'user_a' returning 1)
select pruebas.iguales('perfiles de otros que cambia', (select count(*) from cambiadas), 0::bigint);
select pruebas.debe_fallar('cambiar el id', $$update public.profiles set id = 'otro'$$, '42501');
select pruebas.debe_fallar('cambiar created_at', $$update public.profiles set created_at = now()$$, '42501');
select pruebas.debe_fallar('cambiar updated_at', $$update public.profiles set updated_at = now()$$, '42501');

-- prueba: la app crea el perfil como antes (upsert de {id} sin actualizar) y puede crearlo ya público
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_nuevo", "role": "authenticated"}';
select pruebas.debe_funcionar(
  'upsert de la app',
  $$insert into public.profiles (id) values ('user_nuevo') on conflict (id) do nothing$$
);
select pruebas.debe_funcionar(
  'upsert repetido',
  $$insert into public.profiles (id) values ('user_nuevo') on conflict (id) do nothing$$
);
set local request.jwt.claims = '{"sub": "user_otro", "role": "authenticated"}';
insert into public.profiles (id, public_name, public_slug, public_since) values ('user_otro', 'Otro', 'otro', '1999-01-01');
select pruebas.iguales('alta ya pública', (select public_slug || ' ' || (public_since = now()) from public.profiles), 'otro true');
select pruebas.debe_fallar(
  'alta con created_at',
  $$insert into public.profiles (id, created_at) values ('user_otro', now())$$,
  '42501'
);

-- prueba: la dirección: formato, longitud, minúsculas y palabras reservadas
select pruebas.debe_funcionar(
  'direcciones válidas',
  $$insert into public.profiles (id, public_slug) values ('p1', 'abc'), ('p2', 'a-b-c'), ('p3', '123'),
      ('p4', repeat('a', 30)), ('p5', 'MAYUSCULAS'), ('p6', 'orquideas-2026')$$
);
select pruebas.iguales('en minúsculas', (select public_slug from public.profiles where id = 'p5'), 'mayusculas');
select pruebas.debe_fallar('dos caracteres', $$insert into public.profiles (id, public_slug) values ('x', 'ab')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('31 caracteres', $$insert into public.profiles (id, public_slug) values ('x', repeat('a', 31))$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('con espacio', $$insert into public.profiles (id, public_slug) values ('x', 'mis plantas')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('con tilde', $$insert into public.profiles (id, public_slug) values ('x', 'orquídeas')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('con eñe', $$insert into public.profiles (id, public_slug) values ('x', 'pequeña')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('guion al principio', $$insert into public.profiles (id, public_slug) values ('x', '-abc')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('guion al final', $$insert into public.profiles (id, public_slug) values ('x', 'abc-')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('dos guiones', $$insert into public.profiles (id, public_slug) values ('x', 'a--b')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('guion bajo', $$insert into public.profiles (id, public_slug) values ('x', 'a_b')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('barra', $$insert into public.profiles (id, public_slug) values ('x', 'a/b')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('punto', $$insert into public.profiles (id, public_slug) values ('x', 'a.b')$$, '23514', 'profiles_public_slug_format');
select pruebas.debe_fallar('reservada', $$insert into public.profiles (id, public_slug) values ('x', 'coleccionistas')$$, '23514', 'profiles_public_slug_not_reserved');
select pruebas.debe_fallar('reservada en mayúsculas', $$insert into public.profiles (id, public_slug) values ('x', 'Admin')$$, '23514', 'profiles_public_slug_not_reserved');
select pruebas.debe_fallar('ruta de la app', $$insert into public.profiles (id, public_slug) values ('x', 'ya-la-tengo')$$, '23514', 'profiles_public_slug_not_reserved');

-- prueba: la dirección es única, también entre una colección privada y una pública
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.debe_fallar(
  'user_b toma la dirección de user_a',
  $$update public.profiles set public_slug = 'orquideas-de-ana'$$,
  '23505', 'profiles_public_slug_key'
);
select pruebas.debe_fallar(
  'user_b la toma escrita de otra forma',
  $$update public.profiles set public_slug = ' ORQUIDEAS-DE-ANA'$$,
  '23505', 'profiles_public_slug_key'
);
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_fallar(
  'user_a toma la dirección privada de user_b',
  $$update public.profiles set public_slug = 'bruno'$$,
  '23505', 'profiles_public_slug_key'
);
-- Sin dirección pueden estar todos los que quieran.
reset role;
select pruebas.debe_funcionar(
  'varios perfiles sin dirección',
  $$insert into public.profiles (id) values ('s1'), ('s2'), ('s3')$$
);

-- prueba: el nombre público: longitud, espacios, caracteres de control e invisibles
select pruebas.debe_funcionar(
  'nombres válidos',
  $$insert into public.profiles (id, public_name) values ('n1', 'Al'), ('n2', 'Ñandú & Cía.'), ('n3', repeat('a', 40)),
      ('n4', 'Orquídeas 🌸'), ('n5', '  Con   espacios  ')$$
);
select pruebas.iguales('espacios limpiados', (select public_name from public.profiles where id = 'n5'), 'Con espacios');
insert into public.profiles (id, public_name) values ('n6', '   ');
select pruebas.iguales('nombre en blanco', (select coalesce(public_name, 'null') from public.profiles where id = 'n6'), 'null');
select pruebas.debe_fallar('un carácter', $$insert into public.profiles (id, public_name) values ('x', 'A')$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('41 caracteres', $$insert into public.profiles (id, public_name) values ('x', repeat('a', 41))$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('sin letras ni números', $$insert into public.profiles (id, public_name) values ('x', '!!!')$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('carácter de control', $$insert into public.profiles (id, public_name) values ('x', E'Ana\u0007')$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('espacio de ancho cero', $$insert into public.profiles (id, public_name) values ('x', U&'An\200Ba')$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('cambio de dirección del texto', $$insert into public.profiles (id, public_name) values ('x', U&'Ana\202E')$$, '23514', 'profiles_public_name_valid');
select pruebas.debe_fallar('guion blando', $$insert into public.profiles (id, public_name) values ('x', U&'An\00ADa')$$, '23514', 'profiles_public_name_valid');

-- prueba: check_collection_slug dice si una dirección está libre sin decir de quién es
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'respuestas para user_a',
  (select string_agg(coalesce(d, 'null') || '=' || public.check_collection_slug(d), ', ' order by n)
     from unnest(array['libre-del-todo', 'orquideas-de-ana', ' Orquideas-De-Ana ', 'bruno', 'carla', 'admin',
                       'ab', 'con espacio', '', null]) with ordinality u (d, n)),
  'libre-del-todo=available, orquideas-de-ana=own,  Orquideas-De-Ana =own, bruno=taken, carla=taken, admin=reserved, '
    || 'ab=invalid, con espacio=invalid, =invalid, null=invalid'
);
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'respuestas para user_b',
  (select string_agg(d || '=' || public.check_collection_slug(d), ', ' order by n)
     from unnest(array['orquideas-de-ana', 'bruno']) with ordinality u (d, n)),
  'orquideas-de-ana=taken, bruno=own'
);
-- Una sesión sin sub no es dueña de nada.
set local request.jwt.claims = '{"role": "authenticated"}';
select pruebas.iguales('sin sub', public.check_collection_slug('bruno'), 'taken');

-- prueba: eliminar la cuenta retira también todo lo público y libera la dirección
-- Los pasos de la app (apps/web/src/account/supabase-effects.ts), con el token de user_a:
-- borrar los objetos de su carpeta, sus plantas y su perfil.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'plant-photos' and name like 'user_a/%';
delete from public.plants where user_id = 'user_a';
delete from public.profiles where id = 'user_a';
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'lo que ve anon',
  pg_temp.coleccionistas() || ' / ' || (select count(*) from public.get_public_collector('orquideas-de-ana'))
    || ' / ' || pg_temp.coleccion('orquideas-de-ana')
    || ' / ' || (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001'))
    || ' / ' || pg_temp.fotos_visibles(),
  'Álvaro:alvaro:1:- (total 1, página 1) / 0 / ninguna / 0 / ninguna'
);
reset role;
select pruebas.iguales(
  'restos de user_a',
  (select count(*) from public.profiles where id = 'user_a' or public_slug = 'orquideas-de-ana')
    + (select count(*) from public.plants where user_id = 'user_a')
    + (select count(*) from public.plant_photos where user_id = 'user_a')
    + (select count(*) from public.plant_log_entries where user_id = 'user_a')
    + (select count(*) from storage.objects where bucket_id = 'plant-photos' and name like 'user_a/%'),
  0::bigint
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales('dirección libre', public.check_collection_slug('orquideas-de-ana'), 'available');
select pruebas.debe_funcionar('user_b la toma', $$update public.profiles set public_slug = 'orquideas-de-ana'$$);

-- prueba: las funciones públicas son de solo lectura, security definer, con search_path vacío y para anon y authenticated
select pruebas.iguales(
  'propiedades de las funciones',
  (select string_agg(
            p.oid::regprocedure::text || ' ' || p.provolatile::text || ' definer=' || p.prosecdef
              || ' ' || array_to_string(p.proconfig, ',')
              || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
              || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
              || ' service_role=' || has_function_privilege('service_role', p.oid, 'execute'),
            '; ' order by p.oid::regprocedure::text)
     from pg_proc p
     where p.oid::regprocedure::text = any (pruebas.funciones_de_colecciones_publicas())),
  'check_collection_slug(text) s definer=true search_path="" anon=false authenticated=true service_role=false; '
    || 'check_public_name(text) s definer=true search_path="" anon=false authenticated=true service_role=false; '
    || 'get_public_collector(text) s definer=true search_path="" anon=true authenticated=true service_role=false; '
    || 'get_public_plant(text,uuid) s definer=true search_path="" anon=true authenticated=true service_role=false; '
    || 'is_public_plant_photo(text) s definer=true search_path="" anon=true authenticated=true service_role=false; '
    || 'list_public_collection(text,integer,integer) s definer=true search_path="" anon=true authenticated=true service_role=false; '
    || 'list_public_collectors(integer,integer) s definer=true search_path="" anon=true authenticated=true service_role=false'
);
select pruebas.iguales(
  'collection_slug_problem',
  (select p.provolatile::text || ' definer=' || p.prosecdef
            || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
            || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
            || ' service_role=' || has_function_privilege('service_role', p.oid, 'execute')
     from pg_proc p where p.oid = 'public.collection_slug_problem(text)'::regprocedure),
  'i definer=false anon=false authenticated=true service_role=true'
);

-- prueba: las páginas de una colección se leen en orden del índice de plantas activas, sin ordenar
-- Con 3000 plantas repartidas entre 30 usuarios. Al planificador le puede salir más barato leer
-- las 100 de un usuario con un bitmap y ordenarlas que recorrer el índice, y ese empate hace
-- intermitente comprobar el plan tal cual (ver identificador_y_notas.sql). Lo que se quiere
-- demostrar es que el índice da el orden: con la ordenación desactivada, solo para esta
-- consulta, el único plan posible es recorrer un índice que ya lo dé.
insert into public.plants (user_id, entered_name, genus_id, type, status)
select 'user_r' || (i % 30), 'Relleno ' || i, pruebas.genero('Vanda'), 'unknown',
       case when i % 10 = 0 then 'lost' else 'active' end::public.plant_status
  from generate_series(1, 3000) i;
analyze public.plants;
do $$
declare
  plan text := '';
  linea text;
begin
  perform set_config('enable_sort', 'off', true);
  for linea in
    explain
    select p.id from public.plants p
     where p.user_id = 'user_r7' and p.status = 'active'
     order by p.created_at desc, p.id desc
     offset 48 limit 48
  loop
    plan := plan || linea || E'\n';
  end loop;
  perform set_config('enable_sort', 'on', true);
  perform pruebas.comprobar('el plan usa plants_active_user_id_created_at_idx:' || E'\n' || plan,
    plan like '%Scan using plants_active_user_id_created_at_idx%');
  perform pruebas.comprobar('el plan no ordena:' || E'\n' || plan, plan not like '%Sort%');
end;
$$;
