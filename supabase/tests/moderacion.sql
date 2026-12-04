-- Moderación de las colecciones públicas (#377, parte de #376): bloqueo de colección y de planta,
-- lista de palabras no permitidas y registro (ver la migración
-- 20261204100000_moderacion_de_colecciones_publicas.sql).
--
-- Datos de partida, insertados como postgres (sin RLS):
--   - user_a, «Ana Orquídeas» (orquideas-de-ana), colección pública:
--       A1, enlazada a Cattleya labiata, con una foto y un registro de bitácora con foto;
--       A2, por validar, con una foto, la más reciente.
--   - user_b, «Bruno» (bruno), privada, con una planta con foto.
--   - user_c, «Carla» (carla), pública, con una planta sin foto.
-- Las cuentas: user_admin, administrador del catálogo; user_a, dueña; user_b, otra cuenta sin
-- rol; y anon.

insert into public.species (scientific_name, genus_id, type, status, source)
values ('Cattleya labiata', pruebas.genero('Cattleya'), 'species', 'validated', 'curated');

insert into public.profiles (id, public_name, public_slug, public_since)
values
  ('user_a', 'Ana Orquídeas', 'orquideas-de-ana', now()),
  ('user_b', 'Bruno', 'bruno', null),
  ('user_c', 'Carla', 'carla', now());

insert into public.plants (id, user_id, entered_name, species_id, created_at, notes)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'Mi labiata', pruebas.especie('Cattleya labiata'),
   '2026-01-01', 'Florece en otoño');
insert into public.plants (id, user_id, entered_name, genus_id, type, created_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'user_a', 'Cattleya rarísima', pruebas.genero('Cattleya'), 'unknown',
   '2026-02-01'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_b', 'Planta de B', pruebas.genero('Vanda'), 'unknown', '2026-01-01'),
  ('cccccccc-0000-4000-8000-000000000001', 'user_c', 'Vanda de Carla', pruebas.genero('Vanda'), 'unknown', '2026-01-01');

insert into public.plant_photos (plant_id, user_id, photo_path, thumbnail_path, position)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp', 0),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'user_a',
   'user_a/aaaaaaaa-0000-4000-8000-000000000002/photo-v1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000002/thumb-v1.webp', 0),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_b',
   'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp',
   'user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp', 0);

insert into public.plant_log_entries (plant_id, user_id, type, title, photo_path, thumbnail_path, created_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'nutrition', 'Abono',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp',
   'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp', '2026-03-02');

insert into storage.objects (bucket_id, name)
values
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/photo-l1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000002/photo-v1.webp'),
  ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000002/thumb-v1.webp'),
  ('plant-photos', 'user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp'),
  ('plant-photos', 'user_b/bbbbbbbb-0000-4000-8000-000000000001/thumb-v1.webp');

-- Lo que ve quien consulta de una colección: «cabecera / plantas de la colección / fichas que
-- existen / fotos que puede leer», sin la carpeta repetida.
create function pg_temp.lo_publico(direccion text)
returns text
language sql
as $$
  select concat_ws(' / ',
    coalesce((select c.display_name || ':' || c.plant_count from public.get_public_collector(direccion) c), 'sin cabecera'),
    coalesce((select string_agg(c.display_name, ', ' order by c.created_at desc) from public.list_public_collection(direccion) c),
             'sin plantas'),
    (select count(*) from unnest(array['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002']::uuid[]) i
       cross join lateral public.get_public_plant(direccion, i)) || ' fichas',
    (select count(*) from storage.objects o where o.bucket_id = 'plant-photos' and o.name like 'user_a/%') || ' fotos')
$$;

-- El listado de coleccionistas: «nombre:plantas:miniatura».
create function pg_temp.coleccionistas()
returns text
language sql
as $$
  select coalesce(string_agg(c.display_name || ':' || c.plant_count || ':' || coalesce(c.sample_thumbnail_path, '-'),
                             ', ' order by c.display_name), 'ninguno')
  from public.list_public_collectors(100, 1) c
$$;

grant execute on all functions in schema pg_temp to public;

-- El mensaje del error de una sentencia, o null si no falla.
create function pg_temp.mensaje_de_error(sentencia text)
returns text
language plpgsql
as $$
declare
  mensaje text;
begin
  execute sentencia;
  return null;
exception when others then
  get stacked diagnostics mensaje = message_text;
  return mensaje;
end;
$$;

-- Si un texto tiene una palabra de la lista (como postgres: private no está expuesto).
create function pg_temp.bloqueado(texto text)
returns boolean
language sql
as $$ select private.has_blocked_word(texto) $$;

-- prueba: columnas de moderación en profiles y plants, nulas por defecto y con su forma
select pruebas.iguales(
  'columnas nuevas',
  (select string_agg(a.attrelid::regclass || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod), ', '
                     order by a.attrelid::regclass::text, a.attnum)
     from pg_attribute a
     where a.attrelid in ('public.profiles'::regclass, 'public.plants'::regclass)
       and a.attname ~ '^public_(blocked|rename|hidden)'),
  'plants.public_hidden_at:timestamp with time zone, plants.public_hidden_reason:text, '
    || 'profiles.public_blocked_at:timestamp with time zone, profiles.public_blocked_reason:text, '
    || 'profiles.public_rename_field:text, profiles.public_rename_reason:text, '
    || 'profiles.public_rename_requested_at:timestamp with time zone'
);
select pruebas.iguales(
  'valores de partida',
  (select count(*) from public.profiles
     where public_blocked_at is not null or public_blocked_reason is not null or public_rename_field is not null)
    + (select count(*) from public.plants where public_hidden_at is not null or public_hidden_reason is not null),
  0::bigint
);
select pruebas.debe_fallar(
  'bloqueo sin motivo',
  $$update public.profiles set public_since = null, public_blocked_at = now() where id = 'user_a'$$,
  '23514', 'profiles_public_blocked_shape'
);
select pruebas.debe_fallar(
  'bloqueada y pública a la vez',
  $$update public.profiles set public_blocked_at = now(), public_blocked_reason = 'x' where id = 'user_a'$$,
  '23514', 'profiles_public_not_blocked'
);
select pruebas.debe_fallar(
  'campo de cambio que no existe',
  $$update public.profiles set public_rename_field = 'email', public_rename_reason = 'x', public_rename_requested_at = now()
    where id = 'user_b'$$,
  '23514', 'profiles_public_rename_shape'
);
select pruebas.debe_fallar(
  'aviso de cambio sin fecha',
  $$update public.profiles set public_rename_field = 'name', public_rename_reason = 'x' where id = 'user_b'$$,
  '23514', 'profiles_public_rename_shape'
);
select pruebas.debe_fallar(
  'planta ocultada sin motivo',
  $$update public.plants set public_hidden_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_public_hidden_shape'
);

-- prueba: el dueño lee su bloqueo y sus plantas ocultadas, pero no puede escribirlos
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.retire_public_collection('user_b', 'Nombre que suplanta a otra persona');
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'Foto inapropiada');
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'user_b lee su retirada',
  (select (public_blocked_at is not null) || ' ' || public_blocked_reason from public.profiles),
  'true Nombre que suplanta a otra persona'
);
select pruebas.debe_fallar('user_b se quita el bloqueo', $$update public.profiles set public_blocked_at = null$$, '42501');
select pruebas.debe_fallar('user_b borra el motivo', $$update public.profiles set public_blocked_reason = null$$, '42501');
select pruebas.debe_fallar('user_b se quita el aviso', $$update public.profiles set public_rename_field = null$$, '42501');
select pruebas.debe_fallar(
  'user_b se crea otro perfil sin bloqueo',
  $$insert into public.profiles (id, public_blocked_at) values ('user_b', null) on conflict (id) do nothing$$,
  '42501'
);
select pruebas.iguales(
  'user_b no ve la planta ocultada de user_a',
  (select count(*) from public.plants where public_hidden_at is not null),
  0::bigint
);
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'user_a lee su planta ocultada',
  (select string_agg(entered_name || ':' || coalesce(public_hidden_reason, '-'), ', ' order by created_at) from public.plants),
  'Mi labiata:Foto inapropiada, Cattleya rarísima:-'
);
select pruebas.debe_fallar(
  'user_a vuelve a mostrar la planta',
  $$update public.plants set public_hidden_at = null, public_hidden_reason = null where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '42501'
);
select pruebas.debe_fallar(
  'user_a da de alta una planta ya liberada',
  $$insert into public.plants (entered_name, genus_id, type, public_hidden_at) values ('x', pruebas.genero('Vanda'), 'unknown', null)$$,
  '42501'
);
-- La sigue editando.
select pruebas.debe_funcionar(
  'user_a edita la planta ocultada',
  $$update public.plants set notes = 'Notas nuevas' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$
);
select pruebas.iguales(
  'sigue ocultada tras editarla',
  (select public_hidden_reason from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'Foto inapropiada'
);

-- prueba: retirar una colección: deja de verse todo de inmediato y el dueño no puede reactivarla
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'antes, para anon',
  pg_temp.lo_publico('orquideas-de-ana'),
  'Ana Orquídeas:2 / Cattleya rarísima, Cattleya labiata / 2 fichas / 6 fotos'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.comprobar(
  'devuelve el id del registro',
  public.retire_public_collection('user_a', '  Nombre   ofensivo ') is not null
);
select pruebas.iguales(
  'retirar otra vez no cambia nada ni registra',
  coalesce(public.retire_public_collection('user_a', 'Otro motivo')::text, 'null')
    || ' ' || (select count(*) from public.list_moderation_log('user_a')),
  'null 1'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('después, para anon', pg_temp.lo_publico('orquideas-de-ana'), 'sin cabecera / sin plantas / 0 fichas / 0 fotos');
select pruebas.iguales('listado', pg_temp.coleccionistas(), 'Carla:1:-');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales('después, para user_b', pg_temp.lo_publico('orquideas-de-ana'), 'sin cabecera / sin plantas / 0 fichas / 0 fotos');
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'perfil de user_a',
  (select coalesce(public_since::text, 'privada') || ' | ' || public_name || ' | ' || public_slug || ' | ' || public_blocked_reason
     from public.profiles),
  'privada | Ana Orquídeas | orquideas-de-ana | Nombre ofensivo'
);
select pruebas.debe_fallar(
  'user_a la reactiva',
  $$update public.profiles set public_since = now()$$,
  '23514', 'profiles_public_not_blocked'
);
select pruebas.debe_fallar(
  'user_a la reactiva como la app (nombre, dirección y fecha)',
  $$update public.profiles set public_name = 'Ana', public_slug = 'ana-nueva', public_since = now()$$,
  '23514', 'profiles_public_not_blocked'
);
-- Mientras está retirada puede cambiar el nombre y la dirección (sin publicar).
select pruebas.debe_funcionar(
  'user_a cambia el nombre sin publicar',
  $$update public.profiles set public_name = 'Ana', public_slug = 'ana-nueva'$$
);
-- Ni con la clave de servicio se activa una colección bloqueada.
reset role;
select pruebas.debe_fallar(
  'postgres la reactiva',
  $$update public.profiles set public_since = now() where id = 'user_a'$$,
  '23514', 'profiles_public_not_blocked'
);
-- El dueño la sigue viendo entera en su colección, fotos incluidas.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'lo que ve user_a de lo suyo',
  (select count(*) from public.plants) || ' plantas, '
    || (select count(*) from storage.objects where bucket_id = 'plant-photos') || ' fotos',
  '2 plantas, 6 fotos'
);

-- prueba: liberar una colección: sigue privada y el dueño puede volver a activarla
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.retire_public_collection('user_a', 'Nombre ofensivo');
select pruebas.iguales(
  'liberar una no retirada no hace nada',
  coalesce(public.release_public_collection('user_c', 'Por error')::text, 'null'),
  'null'
);
select pruebas.comprobar('liberar', public.release_public_collection('user_a', 'Revisado: el nombre está bien') is not null);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('sigue privada', pg_temp.lo_publico('orquideas-de-ana'), 'sin cabecera / sin plantas / 0 fichas / 0 fotos');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'perfil de user_a tras liberar',
  (select coalesce(public_since::text, 'privada') || ' ' || coalesce(public_blocked_at::text, '-') || ' '
          || coalesce(public_blocked_reason, '-') from public.profiles),
  'privada - -'
);
select pruebas.debe_funcionar('user_a la reactiva', $$update public.profiles set public_since = now()$$);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'vuelve a verse',
  pg_temp.lo_publico('orquideas-de-ana'),
  'Ana Orquídeas:2 / Cattleya rarísima, Cattleya labiata / 2 fichas / 6 fotos'
);

-- prueba: ocultar una planta: fuera de la colección, sin ficha ni fotos; el resto sigue visible
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.comprobar(
  'ocultar A2',
  public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Notas inapropiadas') is not null
);
select pruebas.iguales(
  'ocultarla otra vez no hace nada',
  coalesce(public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Otra vez')::text, 'null'),
  'null'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'colección sin A2',
  pg_temp.lo_publico('orquideas-de-ana'),
  'Ana Orquídeas:1 / Cattleya labiata / 1 fichas / 4 fotos'
);
select pruebas.iguales(
  'ficha de A2',
  (select count(*) from public.get_public_plant('orquideas-de-ana', 'aaaaaaaa-0000-4000-8000-000000000002')),
  0::bigint
);
select pruebas.comprobar(
  'fotos de A2',
  not public.is_public_plant_photo('user_a/aaaaaaaa-0000-4000-8000-000000000002/photo-v1.webp')
    and not public.is_public_plant_photo('user_a/aaaaaaaa-0000-4000-8000-000000000002/thumb-v1.webp')
);
-- La miniatura de muestra del listado era la de A2 (la más reciente con foto): pasa a la de A1.
select pruebas.iguales(
  'listado',
  pg_temp.coleccionistas(),
  'Ana Orquídeas:1:user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp, Carla:1:-'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales('para user_b', pg_temp.lo_publico('orquideas-de-ana'), 'Ana Orquídeas:1 / Cattleya labiata / 1 fichas / 4 fotos');
-- El dueño la sigue viendo, con sus fotos.
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'user_a ve A2 y sus fotos',
  (select count(*) from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000002') || ' '
    || (select count(*) from storage.objects where name like 'user_a/aaaaaaaa-0000-4000-8000-000000000002/%'),
  '1 2'
);
-- Ocultar todas deja la colección sin plantas que enseñar: fuera del listado, cabecera con 0.
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'Foto inapropiada');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'todas ocultadas',
  pg_temp.lo_publico('orquideas-de-ana') || ' | ' || pg_temp.coleccionistas(),
  'Ana Orquídeas:0 / sin plantas / 0 fichas / 0 fotos | Carla:1:-'
);

-- prueba: liberar una planta la vuelve a mostrar
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Notas inapropiadas');
select pruebas.iguales(
  'liberar una no ocultada no hace nada',
  coalesce(public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'x')::text, 'null'),
  'null'
);
select pruebas.comprobar('liberar A2', public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Notas corregidas') is not null);
select pruebas.iguales(
  'A2 sin ocultación',
  (select coalesce(p.hidden_at::text, '-') || ' ' || coalesce(p.hidden_reason, '-')
     from public.list_moderation_plants('user_a') p where p.id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  '- -'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales(
  'vuelve a verse',
  pg_temp.lo_publico('orquideas-de-ana'),
  'Ana Orquídeas:2 / Cattleya rarísima, Cattleya labiata / 2 fichas / 6 fotos'
);

-- prueba: obligar a cambiar el nombre o la dirección: deja de ser pública, se borra lo pedido, la dirección queda libre y el aviso dura hasta reactivar
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.comprobar(
  'cambiar la dirección',
  public.require_public_rename('user_a', 'slug', 'La dirección suplanta a un vivero') is not null
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('ya no se ve', pg_temp.lo_publico('orquideas-de-ana'), 'sin cabecera / sin plantas / 0 fichas / 0 fotos');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales('dirección libre para otro', public.check_collection_slug('orquideas-de-ana'), 'available');
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'perfil de user_a con el aviso',
  (select concat_ws(' | ', coalesce(public_since::text, 'privada'), public_name, coalesce(public_slug, 'sin dirección'),
                    public_rename_field, public_rename_reason, (public_rename_requested_at is not null)::text,
                    coalesce(public_blocked_at::text, 'sin bloqueo'))
     from public.profiles),
  'privada | Ana Orquídeas | sin dirección | slug | La dirección suplanta a un vivero | true | sin bloqueo'
);
-- No puede publicar sin dirección; con una nueva, sí, y el aviso desaparece.
select pruebas.debe_fallar(
  'reactivar sin dirección',
  $$update public.profiles set public_since = now()$$,
  '23514', 'profiles_public_requires_name_and_slug'
);
update public.profiles set public_slug = 'ana-de-lima';
select pruebas.iguales('el aviso sigue sin reactivar', (select public_rename_field from public.profiles), 'slug');
update public.profiles set public_since = now();
select pruebas.iguales(
  'reactivada y sin aviso',
  (select (public_since is not null) || ' ' || public_slug || ' ' || coalesce(public_rename_field, '-') || ' '
          || coalesce(public_rename_reason, '-') || ' ' || coalesce(public_rename_requested_at::text, '-')
     from public.profiles),
  'true ana-de-lima - - -'
);
-- El nombre, o los dos.
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.require_public_rename('user_a', 'name', 'Nombre ofensivo');
select pruebas.iguales(
  'nombre borrado',
  (select coalesce(c.public_name, 'sin nombre') || ' ' || c.public_slug || ' ' || c.rename_field
     from public.list_moderation_collections(target_user_id => 'user_a') c),
  'sin nombre ana-de-lima name'
);
select public.require_public_rename('user_c', 'both', 'Todo ofensivo');
select pruebas.iguales(
  'los dos borrados',
  (select coalesce(c.public_name, '-') || ' ' || coalesce(c.public_slug, '-') || ' ' || c.rename_field || ' ' || c.status
     from public.list_moderation_collections(target_user_id => 'user_c') c),
  '- - both rename_required'
);
select pruebas.iguales(
  'campo que no vale',
  pruebas.motivo_error($$select public.require_public_rename('user_c', 'email', 'x')$$),
  '22023 invalid_rename_field'
);

-- prueba: las funciones que escriben piden un motivo, de 1 a 500 caracteres, y dan error si no existe lo que se modera
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'motivos que no valen',
  (select string_agg(pruebas.motivo_error(s), ', ' order by n)
     from unnest(array[
       $$select public.retire_public_collection('user_a', null)$$,
       $$select public.retire_public_collection('user_a', '   ')$$,
       $$select public.release_public_collection('user_a', '')$$,
       $$select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', E'\n\t')$$,
       $$select public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000001', null)$$,
       $$select public.require_public_rename('user_a', 'name', null)$$,
       $$select public.add_blocked_word('palabrota', true, null)$$,
       $$select public.remove_blocked_word('mierda', '')$$
     ]) with ordinality u (s, n)),
  '22023 reason_required, 22023 reason_required, 22023 reason_required, 22023 reason_required, '
    || '22023 reason_required, 22023 reason_required, 22023 reason_required, 22023 reason_required'
);
select pruebas.iguales(
  'motivo de 501 caracteres',
  pruebas.motivo_error($$select public.retire_public_collection('user_a', repeat('x', 501))$$, 'length'),
  '22023 reason_too_long 501'
);
select pruebas.debe_funcionar('motivo de 500 caracteres', $$select public.retire_public_collection('user_a', repeat('á', 500))$$);
select pruebas.iguales(
  'lo que no existe',
  (select string_agg(pruebas.motivo_error(s), ', ' order by n)
     from unnest(array[
       $$select public.retire_public_collection('no_existe', 'x')$$,
       $$select public.release_public_collection(null, 'x')$$,
       $$select public.require_public_rename('no_existe', 'name', 'x')$$,
       $$select public.hide_public_plant(gen_random_uuid(), 'x')$$,
       $$select public.release_public_plant(null, 'x')$$,
       $$select * from public.list_moderation_plants('no_existe')$$,
       $$select public.remove_blocked_word('noestaenlalista', 'x')$$
     ]) with ordinality u (s, n)),
  'P0002 collection_not_found, P0002 collection_not_found, P0002 collection_not_found, P0002 plant_not_found, '
    || 'P0002 plant_not_found, P0002 collection_not_found, P0002 word_not_found'
);
select pruebas.iguales(
  'filtro de estado que no vale',
  pruebas.motivo_error($$select * from public.list_moderation_collections(status_filter => 'borrada')$$),
  '22023 invalid_status_filter'
);

-- prueba: el registro guarda quién, cuándo, qué, sobre qué y por qué, con el nombre y la dirección de ese momento
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.retire_public_collection('user_a', 'Nombre ofensivo');
select public.release_public_collection('user_a', 'Revisado');
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'Foto inapropiada');
select public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'Foto cambiada');
select public.require_public_rename('user_a', 'both', 'Suplanta a otra persona');
select public.add_blocked_word('Palabrota', false, 'Insulto local');
select public.remove_blocked_word('PALABROTA', 'Era un error');
select pruebas.iguales(
  'registro, del más reciente al más antiguo',
  (select string_agg(concat_ws(' | ', l.actor, l.action, coalesce(l.user_id, '-'), coalesce(l.collection_name, '-'),
                               coalesce(l.collection_slug, '-'), coalesce(l.plant_code, '-'), coalesce(l.word, '-'),
                               l.reason, l.details::text, (l.created_at = now())::text),
                     E'\n' order by l.entry_id desc)
     from public.list_moderation_log() l),
  concat_ws(E'\n',
    'user_admin | remove_blocked_word | - | - | - | - | palabrota | Era un error | {"whole_word": false} | true',
    'user_admin | add_blocked_word | - | - | - | - | palabrota | Insulto local | {"whole_word": false} | true',
    'user_admin | require_rename | user_a | Ana Orquídeas | orquideas-de-ana | - | - | Suplanta a otra persona | {"field": "both", "was_public": false} | true',
    'user_admin | release_plant | user_a | Ana Orquídeas | orquideas-de-ana | CAT-001 | - | Foto cambiada | {"hidden_reason": "Foto inapropiada"} | true',
    'user_admin | hide_plant | user_a | Ana Orquídeas | orquideas-de-ana | CAT-001 | - | Foto inapropiada | {} | true',
    'user_admin | release_collection | user_a | Ana Orquídeas | orquideas-de-ana | - | - | Revisado | {"blocked_reason": "Nombre ofensivo"} | true',
    'user_admin | retire_collection | user_a | Ana Orquídeas | orquideas-de-ana | - | - | Nombre ofensivo | {"was_public": true} | true')
);
-- El de una colección y la paginación por clave.
select pruebas.iguales(
  'historial de user_a de dos en dos',
  (select string_agg(l.action || ':' || l.has_more, ', ' order by l.entry_id desc) from public.list_moderation_log('user_a', 2) l)
    || ' / ' || (select string_agg(l.action || ':' || l.has_more, ', ' order by l.entry_id desc)
                   from public.list_moderation_log('user_a', 2,
                          (select min(x.entry_id) from public.list_moderation_log('user_a', 2) x)) l)
    || ' / ' || (select string_agg(l.action || ':' || l.has_more, ', ' order by l.entry_id desc)
                   from public.list_moderation_log('user_a', 2,
                          (select min(x.entry_id) from public.list_moderation_log('user_a', 4) x)) l),
  'require_rename:true, release_plant:true / hide_plant:true, release_collection:true / retire_collection:false'
);
select pruebas.iguales(
  'historial de otra colección',
  (select count(*) from public.list_moderation_log('user_c')),
  0::bigint
);
-- El registro se conserva al eliminar la cuenta.
reset role;
delete from public.plants where user_id = 'user_a';
delete from public.profiles where id = 'user_a';
select pruebas.iguales(
  'registro tras eliminar la cuenta',
  (select count(*) from public.collection_moderation_log where target_user_id = 'user_a'),
  5::bigint
);

-- prueba: el listado de colecciones para moderar: estados, recuentos, búsqueda, filtros y páginas
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.hide_public_plant('bbbbbbbb-0000-4000-8000-000000000001', 'Foto inapropiada');
reset role;
insert into public.profiles (id) values ('user_sin_nada');
insert into public.profiles (id, public_name, public_slug) values ('user_privado', 'Privado', 'privado');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.retire_public_collection('user_c', 'Fotos de otra persona');
select pruebas.iguales(
  'todas',
  (select string_agg(concat_ws(':', c.user_id, coalesce(c.public_name, '-'), c.status, c.active_plant_count,
                               c.hidden_plant_count, coalesce(c.blocked_reason, '-'), c.total_count, c.current_page),
                     ', ' order by c.user_id)
     from public.list_moderation_collections() c),
  'user_a:Ana Orquídeas:public:2:0:-:3:1, user_b:Bruno:private:1:1:-:3:1, user_c:Carla:retired:1:0:Fotos de otra persona:3:1'
);
select pruebas.iguales(
  'orden: alfabético por el nombre sin tildes',
  (select string_agg(c.user_id, ', ') from public.list_moderation_collections() c),
  'user_a, user_b, user_c'
);
select pruebas.iguales(
  'filtro por estado',
  (select string_agg(s || '=' || coalesce((select string_agg(c.user_id, ',') from public.list_moderation_collections(status_filter => s) c), '-'),
                     ', ' order by s)
     from unnest(array['public', 'private', 'retired', 'rename_required']) s),
  'private=user_b, public=user_a, rename_required=-, retired=user_c'
);
select pruebas.iguales(
  'búsqueda por nombre sin tildes, por dirección y por id',
  (select string_agg(q || '=' || coalesce((select string_agg(c.user_id, ',') from public.list_moderation_collections(search_text => q) c), '-'),
                     ', ' order by n)
     from unnest(array['orquideas', 'ANA', 'carl', 'user_b', 'nadie', '%', '  ']) with ordinality u (q, n)),
  'orquideas=user_a, ANA=user_a, carl=user_c, user_b=user_b, nadie=-, %=-, '
    || '  =user_a,user_b,user_c'
);
select pruebas.iguales(
  'una por su id, aunque no esté moderada ni sea pública',
  (select string_agg(c.user_id || ':' || c.status || ':' || c.total_count, ', ')
     from public.list_moderation_collections(target_user_id => 'user_sin_nada') c),
  'user_sin_nada:private:1'
);
select pruebas.iguales(
  'páginas',
  (select string_agg(c.user_id || ':' || c.current_page, ', ') from public.list_moderation_collections(page_size => 2, page_number => 2) c)
    || ' / ' || (select string_agg(c.user_id || ':' || c.current_page, ', ') from public.list_moderation_collections(page_size => 2, page_number => 9) c)
    || ' / ' || (select count(*) from public.list_moderation_collections(page_size => 0)),
  'user_c:2 / user_c:2 / 3'
);

-- prueba: las plantas de una colección para moderar: activas y ocultadas, con su foto principal y sus recuentos
reset role;
update public.plants set status = 'lost' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
insert into public.plants (user_id, entered_name, genus_id, type, status)
values ('user_b', 'Regalada', pruebas.genero('Vanda'), 'unknown', 'gifted');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Notas inapropiadas');
select public.hide_public_plant('bbbbbbbb-0000-4000-8000-000000000001', 'Foto inapropiada');
select pruebas.iguales(
  'plantas de user_a',
  (select string_agg(concat_ws(' | ', p.code, p.display_name, p.entered_name, p.genus_name, p.status, coalesce(p.notes, '-'),
                               coalesce(p.thumbnail_path, '-'), p.photo_count, p.log_entry_count,
                               coalesce(p.hidden_reason, '-'), p.total_count, p.current_page),
                     E'\n' order by p.created_at desc)
     from public.list_moderation_plants('user_a') p),
  'CAT-002 | Cattleya rarísima | Cattleya rarísima | Cattleya | active | - | user_a/aaaaaaaa-0000-4000-8000-000000000002/thumb-v1.webp | 1 | 0 | Notas inapropiadas | 2 | 1'
    || E'\n' || 'CAT-001 | Cattleya labiata | Mi labiata | Cattleya | active | Florece en otoño | user_a/aaaaaaaa-0000-4000-8000-000000000001/thumb-v1.webp | 1 | 1 | - | 2 | 1'
);
-- La perdida pero ocultada sale (para poder liberarla); la regalada sin ocultar, no.
select pruebas.iguales(
  'plantas de user_b',
  (select string_agg(p.entered_name || ':' || p.status, ', ') from public.list_moderation_plants('user_b') p),
  'Planta de B:lost'
);
select pruebas.iguales(
  'páginas',
  (select string_agg(p.entered_name || ':' || p.current_page, ', ') from public.list_moderation_plants('user_a', 1, 5) p),
  'Mi labiata:2'
);

-- prueba: solo un administrador ejecuta las funciones de moderación; el resto recibe 42501 y nada cambia
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_fallar('user_a sin rol: ' || r.s, r.s, '42501')
  from unnest(array[
    $$select public.retire_public_collection('user_b', 'x')$$,
    $$select public.release_public_collection('user_a', 'x')$$,
    $$select public.require_public_rename('user_b', 'name', 'x')$$,
    $$select public.hide_public_plant('bbbbbbbb-0000-4000-8000-000000000001', 'x')$$,
    $$select public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'x')$$,
    $$select * from public.list_moderation_collections()$$,
    $$select * from public.list_moderation_plants('user_b')$$,
    $$select * from public.list_moderation_log()$$,
    $$select * from public.list_blocked_words()$$,
    $$select public.add_blocked_word('palabrota', true, 'x')$$,
    $$select public.remove_blocked_word('mierda', 'x')$$,
    $$select public.is_moderated_plant_photo('user_b/bbbbbbbb-0000-4000-8000-000000000001/photo-v1.webp')$$
  ]) r (s);
-- Otro app_role no vale.
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated", "app_role": "moderator"}';
select pruebas.debe_fallar('otro rol', $$select public.retire_public_collection('user_b', 'x')$$, '42501');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon retira', $$select public.retire_public_collection('user_a', 'x')$$, '42501');
select pruebas.debe_fallar('anon oculta', $$select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000001', 'x')$$, '42501');
select pruebas.debe_fallar('anon lista', $$select * from public.list_moderation_collections()$$, '42501');
select pruebas.debe_fallar('anon lee el registro', $$select * from public.list_moderation_log()$$, '42501');
select pruebas.debe_fallar('anon lee la lista', $$select * from public.list_blocked_words()$$, '42501');
select pruebas.debe_fallar('anon comprueba un nombre', $$select public.check_public_name('Ana')$$, '42501');
reset role;
select pruebas.iguales(
  'nada cambió',
  (select count(*) from public.profiles where public_blocked_at is not null or public_rename_field is not null)
    + (select count(*) from public.plants where public_hidden_at is not null)
    + (select count(*) from public.collection_moderation_log),
  0::bigint
);
-- La clave de servicio tampoco: no tiene permiso de ejecución.
set local role service_role;
select pruebas.debe_fallar('service_role retira', $$select public.retire_public_collection('user_a', 'x')$$, '42501');

-- prueba: las tablas de moderación: solo las leen las funciones de administrador; nadie las escribe por la API
select pruebas.iguales(
  'privilegios sobre blocked_words y collection_moderation_log',
  (select string_agg(t.tabla || ':' || r.rol || ':' || has_table_privilege(r.rol, 'public.' || t.tabla, 'select') || ','
                     || has_table_privilege(r.rol, 'public.' || t.tabla, 'insert,update,delete,truncate'), ', '
                     order by t.tabla, r.rol)
     from (values ('blocked_words'), ('collection_moderation_log')) t (tabla)
     cross join (values ('anon'), ('authenticated'), ('service_role')) r (rol)),
  'blocked_words:anon:false,false, blocked_words:authenticated:false,false, blocked_words:service_role:true,false, '
    || 'collection_moderation_log:anon:false,false, collection_moderation_log:authenticated:false,false, '
    || 'collection_moderation_log:service_role:true,false'
);
select pruebas.comprobar(
  'RLS activada',
  (select bool_and(c.relrowsecurity) from pg_class c
     where c.oid in ('public.blocked_words'::regclass, 'public.collection_moderation_log'::regclass))
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon lee blocked_words', 'select * from public.blocked_words', '42501');
select pruebas.debe_fallar('anon lee el registro', 'select * from public.collection_moderation_log', '42501');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.debe_fallar('el administrador lee blocked_words directamente', 'select * from public.blocked_words', '42501');
select pruebas.debe_fallar(
  'el administrador escribe el registro directamente',
  $$insert into public.collection_moderation_log (actor, action, target_user_id, reason) values ('x', 'retire_collection', 'user_a', 'x')$$,
  '42501'
);

-- prueba: las funciones de moderación siguen el patrón de administrador
select pruebas.iguales(
  'propiedades',
  (select string_agg(
            p.oid::regprocedure::text || ' ' || p.provolatile::text || ' definer=' || p.prosecdef
              || ' ' || array_to_string(p.proconfig, ',')
              || ' guardián=' || pruebas.llama_primero_al_guardian(l.lanname, p.prosrc)
              || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
              || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
              || ' service_role=' || has_function_privilege('service_role', p.oid, 'execute'),
            E'\n' order by p.proname)
     from pg_proc p
     join pg_language l on l.oid = p.prolang
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('list_moderation_collections', 'list_moderation_plants', 'retire_public_collection',
                         'release_public_collection', 'require_public_rename', 'hide_public_plant', 'release_public_plant',
                         'list_moderation_log', 'list_blocked_words', 'add_blocked_word', 'remove_blocked_word',
                         'is_moderated_plant_photo')),
  concat_ws(E'\n',
    'add_blocked_word(text,boolean,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'hide_public_plant(uuid,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'is_moderated_plant_photo(text) s definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'list_blocked_words() s definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'list_moderation_collections(text,text,text,integer,integer) s definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'list_moderation_log(text,integer,bigint) s definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'list_moderation_plants(text,integer,integer) s definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'release_public_collection(text,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'release_public_plant(uuid,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'remove_blocked_word(text,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'require_public_rename(text,text,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false',
    'retire_public_collection(text,text) v definer=true search_path="" guardián=true anon=false authenticated=true service_role=false')
);

-- prueba: lista de palabras: mayúsculas, tildes, cifras, guiones, letras sueltas y repeticiones
-- Cada línea, un ejemplo de la regla de la migración (paso entre paréntesis).
select pruebas.iguales(
  'textos que la lista rechaza',
  (select string_agg(t || '=' || pg_temp.bloqueado(t), ', ' order by n)
     from unnest(array[
       'Puta',                  -- mayúsculas (1)
       'Pútá',                  -- tildes (1)
       'la-puta-coleccion',     -- palabra completa entre guiones (2)
       'La puta colección',     -- palabra completa entre espacios (2)
       'la_puta.coleccion',     -- otros separadores (2)
       'p-u-t-a',               -- letras sueltas con guiones (3)
       'P U T A de Ana',        -- letras sueltas con espacios (3)
       'pu-ta',                 -- el texto entero sin separadores (4)
       'p0ll4',                 -- cifras (5)
       'cu1o',                  -- 1 como l (5)
       'm1erda',                -- 1 como i (5)
       '@$$',                   -- sin letras: no se cambia (5)
       'a$$',                   -- símbolos (5)
       'puuuuta',               -- repeticiones (6)
       'Mieeeerda',             -- repeticiones en una de cualquier parte (6)
       'mierdacoleccion',       -- de cualquier parte, pegada a otra (7)
       'Las orquídeas de mierda', -- de cualquier parte, entre otras (7)
       'Coño',                  -- con eñe
       'FUCKING orchids',       -- inglés, de cualquier parte
       'hijo-de-puta'           -- varias palabras, de cualquier parte (hijodeputa)
     ]) with ordinality u (t, n)),
  'Puta=true, Pútá=true, la-puta-coleccion=true, La puta colección=true, la_puta.coleccion=true, p-u-t-a=true, '
    || 'P U T A de Ana=true, pu-ta=true, p0ll4=true, cu1o=true, m1erda=true, @$$=false, a$$=true, puuuuta=true, '
    || 'Mieeeerda=true, mierdacoleccion=true, Las orquídeas de mierda=true, Coño=true, FUCKING orchids=true, hijo-de-puta=true'
);
select pruebas.iguales(
  'textos inocentes que la lista deja pasar',
  (select string_agg(t || '=' || pg_temp.bloqueado(t), ', ' order by n)
     from unnest(array[
       'Computadora',           -- puta dentro de otra palabra
       'La disputa de las orquídeas',
       'Reputación',
       'Película',              -- culo dentro de otra palabra
       'Vehículo',
       'Class of 2026',         -- ass dentro de otra palabra
       'As de orquídeas',       -- as no es ass: ass pide dos s
       'coleccion-455',         -- solo cifras: no es ass
       'Shiitake',              -- shit es de palabra completa
       'Peacock',               -- cock dentro de otra palabra
       'Scunthorpe',            -- cunt dentro de otra palabra
       'Cono de luz',           -- cono no es coño
       'Ampolla',               -- polla dentro de otra palabra
       'Mari Carmen',           -- marica dentro de otra palabra
       'Ana L. Pérez',          -- las letras sueltas no juntan palabras
       'Dickens',
       'Follaje verde',         -- follar es de cualquier parte, pero follaje no la tiene
       'Penélope',
       'Georgia',               -- orgia dentro de otra palabra
       'Therapist',             -- rapist es de palabra completa
       'Capullo de orquídea',   -- no está en la lista
       'Orquídeas 2026'
     ]) with ordinality u (t, n)),
  'Computadora=false, La disputa de las orquídeas=false, Reputación=false, Película=false, Vehículo=false, '
    || 'Class of 2026=false, As de orquídeas=false, coleccion-455=false, Shiitake=false, Peacock=false, '
    || 'Scunthorpe=false, Cono de luz=false, Ampolla=false, Mari Carmen=false, Ana L. Pérez=false, Dickens=false, '
    || 'Follaje verde=false, Penélope=false, Georgia=false, Therapist=false, Capullo de orquídea=false, '
    || 'Orquídeas 2026=false'
);
select pruebas.comprobar('nulo y vacío pasan', not pg_temp.bloqueado(null) and not pg_temp.bloqueado(''));
-- Lo que no detecta (documentado en la migración): trozos de más de una letra dentro de un texto
-- más largo y una de palabra completa pegada a otras.
select pruebas.iguales(
  'límites conocidos',
  pg_temp.bloqueado('mi-pu-ta-coleccion')::text || ' ' || pg_temp.bloqueado('laputacoleccion')::text,
  'false false'
);
-- La lista inicial está normalizada y tiene de las dos lenguas y de los dos modos.
select pruebas.iguales(
  'lista inicial',
  (select count(*) filter (where whole_word) > 50 and count(*) filter (where not whole_word) > 50
          and bool_and(word = private.normalize_blocked_word(word)) and bool_and(created_by is null)
     from public.blocked_words),
  true
);

-- prueba: el nombre público y la dirección con una palabra de la lista se rechazan al guardar
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.debe_fallar(
  'nombre',
  $$update public.profiles set public_name = 'Bruno el Pendejo'$$,
  '23514', 'profiles_public_name_allowed'
);
select pruebas.debe_fallar(
  'nombre con sustituciones',
  $$update public.profiles set public_name = 'M-I-E-R-D-A'$$,
  '23514', 'profiles_public_name_allowed'
);
select pruebas.debe_fallar(
  'dirección',
  $$update public.profiles set public_slug = 'la-puta-coleccion'$$,
  '23514', 'profiles_public_slug_allowed'
);
select pruebas.debe_fallar(
  'dirección en mayúsculas y con cifras',
  $$update public.profiles set public_slug = ' SH1T-ORCHIDS '$$,
  '23514', 'profiles_public_slug_allowed'
);
select pruebas.debe_fallar(
  'activar con una de la lista (como la app)',
  $$update public.profiles set public_name = 'Fuck', public_slug = 'bruno', public_since = now()$$,
  '23514', 'profiles_public_name_allowed'
);
set local request.jwt.claims = '{"sub": "user_nuevo", "role": "authenticated"}';
select pruebas.debe_fallar(
  'alta',
  $$insert into public.profiles (id, public_name, public_slug, public_since) values ('user_nuevo', 'Ana', 'hijo-de-puta', now())$$,
  '23514', 'profiles_public_slug_allowed'
);
-- El mensaje es el de una restricción, que la app ya sabe leer.
reset role;
select pruebas.iguales(
  'mensaje del error',
  pg_temp.mensaje_de_error($$update public.profiles set public_name = 'Puta' where id = 'user_b'$$),
  'new row for relation "profiles" violates check constraint "profiles_public_name_allowed"'
);
-- Lo inocente se guarda.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.debe_funcionar(
  'nombres y direcciones inocentes',
  $$update public.profiles set public_name = 'La disputa de Bruno', public_slug = 'computadora-de-orquideas', public_since = now()$$
);

-- prueba: un nombre que ya existía con una palabra de la lista no rompe nada hasta que se cambia o se vuelve a activar
-- La lista no se comprueba al aplicar la migración: los nombres existentes siguen. Se simula
-- con una palabra añadida después de guardar el nombre.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.add_blocked_word('Bruno', true, 'Prueba');
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.debe_funcionar('cambiar el idioma', $$update public.profiles set preferred_language = 'en'$$);
select pruebas.debe_funcionar('guardar el mismo nombre', $$update public.profiles set public_name = 'Bruno'$$);
select pruebas.debe_fallar(
  'volver a activar con él',
  $$update public.profiles set public_since = now()$$,
  '23514', 'profiles_public_name_allowed'
);
select pruebas.debe_funcionar('desactivar con él', $$update public.profiles set public_since = null$$);
select pruebas.debe_fallar('escribirlo de nuevo', $$update public.profiles set public_name = 'BRUNO'$$, '23514', 'profiles_public_name_allowed');
-- El administrador lo ve marcado.
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'marcado en el listado',
  (select c.name_not_allowed || ' ' || c.slug_not_allowed from public.list_moderation_collections(target_user_id => 'user_b') c),
  'true true'
);

-- prueba: check_collection_slug y check_public_name avisan de una palabra de la lista
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'direcciones',
  (select string_agg(d || '=' || public.check_collection_slug(d), ', ' order by n)
     from unnest(array['la-puta-coleccion', 'P-U-T-A', 'computadora', 'admin', 'ab', 'bruno', 'orquideas-de-ana']) with ordinality u (d, n)),
  'la-puta-coleccion=not_allowed, P-U-T-A=not_allowed, computadora=available, admin=reserved, ab=invalid, '
    || 'bruno=own, orquideas-de-ana=taken'
);
select pruebas.iguales(
  'nombres',
  (select string_agg(coalesce(d, 'null') || '=' || public.check_public_name(d), ', ' order by n)
     from unnest(array['Bruno el Pendejo', 'Pútá', 'Computadora', '', null]) with ordinality u (d, n)),
  'Bruno el Pendejo=not_allowed, Pútá=not_allowed, Computadora=allowed, =allowed, null=allowed'
);

-- prueba: gestión de la lista: añadir normalizada, duplicados, palabras que no valen y quitar
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.comprobar('añadir', public.add_blocked_word('  Pálábrótá ', true, 'Insulto') is not null);
select pruebas.iguales(
  'guardada normalizada, con quién',
  (select w.word || ' ' || w.whole_word || ' ' || w.created_by || ' ' || (w.created_at = now())
     from public.list_blocked_words() w where w.word = 'palabrota'),
  'palabrota true user_admin true'
);
select pruebas.iguales('ya se aplica', public.check_public_name('La Palabrota'), 'not_allowed');
select pruebas.iguales(
  'duplicada, escrita de otra forma',
  pruebas.motivo_error($$select public.add_blocked_word('PALABROTA', false, 'x')$$, 'whole_word'),
  '23505 duplicate_word true'
);
select pruebas.iguales(
  'palabras que no valen',
  (select string_agg(pruebas.motivo_error(s), ', ' order by n)
     from unnest(array[
       $$select public.add_blocked_word('ab', true, 'x')$$,
       $$select public.add_blocked_word('!!!', true, 'x')$$,
       $$select public.add_blocked_word(null, true, 'x')$$,
       $$select public.add_blocked_word(repeat('a', 41), true, 'x')$$,
       $$select public.add_blocked_word('palabrita', null, 'x')$$
     ]) with ordinality u (s, n)),
  '22023 invalid_word, 22023 invalid_word, 22023 invalid_word, 22023 invalid_word, 22023 whole_word_required'
);
reset role;
select pruebas.iguales(
  'varias palabras se guardan juntas y m1erda como mierda',
  private.normalize_blocked_word('Hijo de Pútá') || ' ' || private.normalize_blocked_word('M1erda'),
  'hijodeputa mierda'
);
set local role authenticated;
select pruebas.comprobar('quitar', public.remove_blocked_word('Palabrota', 'Era un error') is not null);
select pruebas.iguales('ya no se aplica', public.check_public_name('La Palabrota'), 'allowed');
-- En otra sentencia: una función stable ve la tabla como estaba al empezar la sentencia.
select pruebas.comprobar('quitar una de la lista inicial', public.remove_blocked_word('carajo', 'Demasiado suave') is not null);
select pruebas.iguales('ya no se aplica', public.check_public_name('Carajo'), 'allowed');
select pruebas.iguales(
  'lista ordenada',
  (select bool_and(a.word < b.word collate "C")
     from (select w.word, row_number() over () as n from public.list_blocked_words() w) a
     join (select w.word, row_number() over () as n from public.list_blocked_words() w) b on b.n = a.n + 1),
  true
);

-- prueba: el administrador ve las fotos de lo que ocultó o retiró; los demás, no
-- Las plantas sin especie, no identificables: si estuvieran por validar, el administrador ya
-- vería sus fotos por is_pending_plant_photo().
update public.plants set validation = 'unidentifiable' where species_id is null;
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
-- Antes: ve las de user_a (pública), no las de user_b (privada).
select pruebas.iguales(
  'antes',
  (select string_agg(split_part(o.name, '/', 1), ',' order by o.name) from storage.objects o where o.bucket_id = 'plant-photos'),
  'user_a,user_a,user_a,user_a,user_a,user_a'
);
select public.hide_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Foto inapropiada');
select public.hide_public_plant('bbbbbbbb-0000-4000-8000-000000000001', 'Foto inapropiada');
select pruebas.iguales(
  'con A2 y la planta de user_b ocultadas',
  (select count(*) filter (where o.name like 'user_a/%') || ' de user_a, ' || count(*) filter (where o.name like 'user_b/%') || ' de user_b'
     from storage.objects o where o.bucket_id = 'plant-photos'),
  '6 de user_a, 2 de user_b'
);
select public.retire_public_collection('user_a', 'Nombre ofensivo');
select public.release_public_plant('aaaaaaaa-0000-4000-8000-000000000002', 'Revisada');
select pruebas.iguales(
  'con user_a retirada: sus plantas activas, galería y bitácora',
  (select count(*) from storage.objects o where o.bucket_id = 'plant-photos' and o.name like 'user_a/%'),
  6::bigint
);
select pruebas.iguales(
  'is_moderated_plant_photo con rutas raras o archivos sueltos',
  (select string_agg(coalesce(public.is_moderated_plant_photo(r)::text, 'null'), ',' order by n)
     from unnest(array['user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp',
                       'user_a/aaaaaaaa-0000-4000-8000-000000000001/log/thumb-l1.webp',
                       'user_a/aaaaaaaa-0000-4000-8000-000000000001/otro.webp',
                       'user_b/aaaaaaaa-0000-4000-8000-000000000001/photo-v1.webp',
                       'user_a/no-es-uuid/photo-v1.webp', 'user_a', '', null]) with ordinality u (r, n)),
  'true,true,false,false,false,false,false,false'
);
-- Otra cuenta y anon no ven nada de lo retirado ni de lo ocultado.
set local request.jwt.claims = '{"sub": "user_c", "role": "authenticated"}';
select pruebas.iguales('user_c', (select count(*) from storage.objects o where o.bucket_id = 'plant-photos'), 0::bigint);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.iguales('anon', (select count(*) from storage.objects o where o.bucket_id = 'plant-photos'), 0::bigint);
-- Al liberar, el administrador deja de ver lo de una colección privada.
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.release_public_collection('user_a', 'Revisada');
select public.release_public_plant('bbbbbbbb-0000-4000-8000-000000000001', 'Revisada');
select pruebas.iguales('tras liberar', (select count(*) from storage.objects o where o.bucket_id = 'plant-photos'), 0::bigint);
-- Nunca sube, reemplaza ni borra.
select public.retire_public_collection('user_a', 'Nombre ofensivo');
select pruebas.debe_fallar(
  'el administrador sube a la carpeta de user_a',
  $$insert into storage.objects (bucket_id, name) values ('plant-photos', 'user_a/aaaaaaaa-0000-4000-8000-000000000001/photo-v9.webp')$$,
  '42501'
);
set local storage.allow_delete_query = 'true';
with borradas as (delete from storage.objects where name like 'user_a/%' returning 1)
select pruebas.iguales('filas de user_a que borra', (select count(*) from borradas), 0::bigint);

-- prueba: la política de lectura de authenticated añade is_moderated_plant_photo dentro del case del administrador
select pruebas.iguales(
  'condición',
  (select regexp_replace(p.qual, '\s+', ' ', 'g')
     from pg_policies p
     where p.schemaname = 'storage' and p.tablename = 'objects'
       and p.policyname = 'plant_photos_select_own_public_or_pending_for_admin'),
  '((bucket_id = ''plant-photos''::text) AND (((storage.foldername(name))[1] = ( SELECT requesting_user_id() AS requesting_user_id)) '
    || 'OR is_public_plant_photo(name) OR CASE WHEN ( SELECT is_catalog_admin() AS is_catalog_admin) '
    || 'THEN (is_pending_plant_photo(name) OR is_moderated_plant_photo(name)) ELSE false END))'
);
