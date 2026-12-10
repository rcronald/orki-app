-- Listado completo de coleccionistas para el backoffice (#385, parte de #384): ver la migración
-- 20261210100000_listado_de_coleccionistas.sql.
--
-- Datos de partida, insertados como postgres (sin RLS). En orden binario de id (collate "C":
-- cifras, mayúsculas, minúsculas):
--   - user_0sin, sin perfil, con dos plantas activas.
--   - user_B, «Bruno» (bruno), privada (nunca activada), con una planta activa ocultada. Su
--     nombre y su dirección tienen una palabra que se añade a la lista después de guardarlos.
--   - user_a, «Ana Orquídeas» (orquideas-de-ana), pública, con dos plantas activas y una perdida.
--   - user_c, «Carla» (carla), retirada, con una planta activa.
--   - user_d, «Dora», con un cambio de dirección pedido, sin plantas.
--   - user_e, solo el perfil (sin nombre ni dirección), sin plantas.
--   - user_z_sin, sin perfil, con una planta regalada.
-- Con la ordenación de la configuración regional, user_a iría antes que user_B: el orden binario
-- es el que se pide.
-- Las cuentas: user_admin, administrador del catálogo; user_a, sin rol; y anon.

insert into public.profiles (id, public_name, public_slug, public_since)
values
  ('user_a', 'Ana Orquídeas', 'orquideas-de-ana', now()),
  ('user_B', 'Bruno', 'bruno', null),
  ('user_c', 'Carla', 'carla', null),
  ('user_e', null, null, null);

insert into public.profiles (id, public_name, public_rename_field, public_rename_reason, public_rename_requested_at)
values ('user_d', 'Dora', 'slug', 'Dirección engañosa', now());

update public.profiles
   set public_blocked_at = now(), public_blocked_reason = 'Fotos de otra persona'
 where id = 'user_c';

insert into public.plants (id, user_id, entered_name, genus_id, type, status)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'Ana 1', pruebas.genero('Cattleya'), 'unknown', 'active'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'user_a', 'Ana 2', pruebas.genero('Cattleya'), 'unknown', 'active'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'user_a', 'Ana 3', pruebas.genero('Cattleya'), 'unknown', 'lost'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_B', 'Bruno 1', pruebas.genero('Vanda'), 'unknown', 'active'),
  ('cccccccc-0000-4000-8000-000000000001', 'user_c', 'Carla 1', pruebas.genero('Vanda'), 'unknown', 'active'),
  ('00000000-0000-4000-8000-000000000001', 'user_0sin', 'Sin perfil 1', pruebas.genero('Vanda'), 'unknown', 'active'),
  ('00000000-0000-4000-8000-000000000002', 'user_0sin', 'Sin perfil 2', pruebas.genero('Vanda'), 'unknown', 'active'),
  ('ffffffff-0000-4000-8000-000000000001', 'user_z_sin', 'Regalada', pruebas.genero('Vanda'), 'unknown', 'gifted');

update public.plants
   set public_hidden_at = now(), public_hidden_reason = 'Foto inapropiada'
 where id = 'bbbbbbbb-0000-4000-8000-000000000001';

-- Una palabra añadida después de guardar el nombre y la dirección de user_B.
insert into public.blocked_words (word, whole_word) values ('bruno', true);

-- Los ids de una llamada, en el orden en que llegan.
create function pg_temp.ids(sentencia text)
returns text
language plpgsql
as $$
declare
  fila record;
  resultado text;
begin
  for fila in execute sentencia loop
    resultado := concat_ws(',', resultado, fila.user_id);
  end loop;
  return coalesce(resultado, '-');
end;
$$;

grant execute on all functions in schema pg_temp to public;

-- prueba: el administrador ve a todos los coleccionistas, con y sin perfil, con su estado y sus recuentos
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'todos',
  (select string_agg(concat_ws(':', c.user_id, c.has_profile::text, coalesce(c.public_name, '-'), coalesce(c.public_slug, '-'),
                               coalesce(c.status, '-'), c.active_plant_count, c.hidden_plant_count,
                               coalesce(c.blocked_reason, '-'), coalesce(c.rename_field, '-'),
                               coalesce(c.rename_reason, '-'), c.name_not_allowed::text, c.slug_not_allowed::text,
                               c.total_count, c.current_page),
                     E'\n')
     from public.list_moderation_collectors() c),
  concat_ws(E'\n',
    'user_0sin:false:-:-:-:2:0:-:-:-:false:false:7:1',
    'user_B:true:Bruno:bruno:private:1:1:-:-:-:true:true:7:1',
    'user_a:true:Ana Orquídeas:orquideas-de-ana:public:2:0:-:-:-:false:false:7:1',
    'user_c:true:Carla:carla:retired:1:0:Fotos de otra persona:-:-:false:false:7:1',
    'user_d:true:Dora:-:rename_required:0:0:-:slug:Dirección engañosa:false:false:7:1',
    'user_e:true:-:-:private:0:0:-:-:-:false:false:7:1',
    'user_z_sin:false:-:-:-:0:0:-:-:-:false:false:7:1')
);
select pruebas.comprobar(
  'fechas',
  (select bool_and((c.public_since is not null) = (c.user_id = 'user_a')
                   and (c.blocked_at is not null) = (c.user_id = 'user_c')
                   and (c.rename_requested_at is not null) = (c.user_id = 'user_d'))
     from public.list_moderation_collectors() c)
);

-- prueba: el orden es por id de Clerk en comparación binaria, también entre páginas
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'orden',
  pg_temp.ids('select user_id from public.list_moderation_collectors()'),
  'user_0sin,user_B,user_a,user_c,user_d,user_e,user_z_sin'
);
select pruebas.iguales(
  'páginas seguidas',
  (select string_agg(pg_temp.ids(format('select user_id from public.list_moderation_collectors(page_size => 2, page_number => %s)', n)),
                     ' / ' order by n)
     from generate_series(1, 4) n),
  'user_0sin,user_B / user_a,user_c / user_d,user_e / user_z_sin'
);

-- prueba: el filtro por estado: private incluye a quien nunca activó su colección y los que no tienen perfil solo salen sin filtro
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'filtro por estado',
  (select string_agg(s || '=' || pg_temp.ids(format('select user_id from public.list_moderation_collectors(status_filter => %L)', s)),
                     ', ' order by n)
     from unnest(array['public', 'private', 'retired', 'rename_required']) with ordinality u (s, n)),
  'public=user_a, private=user_B,user_e, retired=user_c, rename_required=user_d'
);
select pruebas.iguales(
  'total con filtro',
  (select string_agg(c.total_count || ':' || c.current_page, ',') from public.list_moderation_collectors(status_filter => 'private') c),
  '2:1,2:1'
);
select pruebas.iguales(
  'estado que no existe',
  pruebas.motivo_error($$select * from public.list_moderation_collectors(status_filter => 'sin_perfil')$$),
  '22023 invalid_status_filter'
);

-- prueba: la búsqueda por nombre sin tildes ni mayúsculas, por dirección y por id exacto, también de quien no tiene perfil
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'búsqueda',
  (select string_agg(q || '=' || pg_temp.ids(format('select user_id from public.list_moderation_collectors(search_text => %L)', q)),
                     ', ' order by n)
     from unnest(array['orquideas', 'ANA', 'carl', 'DORA', 'user_e', 'user_0sin', 'user_', 'user_b', 'nadie', '%', '  '])
            with ordinality u (q, n)),
  'orquideas=user_a, ANA=user_a, carl=user_c, DORA=user_d, user_e=user_e, user_0sin=user_0sin, user_=-, '
    || 'user_b=-, nadie=-, %=-, '
    || '  =user_0sin,user_B,user_a,user_c,user_d,user_e,user_z_sin'
);
select pruebas.iguales(
  'búsqueda y filtro a la vez',
  pg_temp.ids($$select user_id from public.list_moderation_collectors(search_text => 'user_0sin', status_filter => 'private')$$)
    || ' / ' || pg_temp.ids($$select user_id from public.list_moderation_collectors(search_text => 'bru', status_filter => 'private')$$),
  '- / user_B'
);
select pruebas.iguales(
  'total de una búsqueda',
  (select c.total_count || ':' || c.current_page from public.list_moderation_collectors(search_text => 'carla') c),
  '1:1'
);

-- prueba: la paginación: 20 por defecto, 100 como máximo y fuera de rango sin error
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'página dentro de rango',
  (select string_agg(c.user_id || ':' || c.total_count || ':' || c.current_page, ', ')
     from public.list_moderation_collectors(page_size => 3, page_number => 2) c),
  'user_c:7:2, user_d:7:2, user_e:7:2'
);
select pruebas.iguales(
  'más allá de la última: la última',
  (select string_agg(c.user_id || ':' || c.current_page, ', ')
     from public.list_moderation_collectors(page_size => 3, page_number => 9) c),
  'user_z_sin:3'
);
select pruebas.iguales(
  'página cero o negativa: la primera',
  (select string_agg(p::text || '=' || (select string_agg(c.user_id || ':' || c.current_page, ',')
                                          from public.list_moderation_collectors(page_size => 2, page_number => p) c),
                     ' / ' order by p)
     from unnest(array[0, -3]) p),
  '-3=user_0sin:1,user_B:1 / 0=user_0sin:1,user_B:1'
);
select pruebas.iguales(
  'página nula: la primera',
  (select string_agg(c.user_id || ':' || c.current_page, ',')
     from public.list_moderation_collectors(page_size => 2, page_number => null) c),
  'user_0sin:1,user_B:1'
);
select pruebas.iguales(
  'tamaño cero, negativo o nulo: 20',
  (select count(*) from public.list_moderation_collectors(page_size => 0))
    || ',' || (select count(*) from public.list_moderation_collectors(page_size => -1))
    || ',' || (select count(*) from public.list_moderation_collectors(page_size => null)),
  '7,7,7'
);
select pruebas.iguales(
  'sin resultados: ninguna fila, sin error',
  (select count(*) from public.list_moderation_collectors(search_text => 'nadie', page_number => 3)),
  0::bigint
);
-- 100 como máximo: con 120 coleccionistas sin perfil más, una página de 500 trae 100.
reset role;
insert into public.plants (user_id, entered_name, genus_id, type)
select 'user_m' || lpad(i::text, 3, '0'), 'Planta', pruebas.genero('Vanda'), 'unknown'
  from generate_series(1, 120) i;
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'tamaño máximo',
  (select count(*) || ':' || min(c.total_count) || ':' || min(c.current_page)
     from public.list_moderation_collectors(page_size => 500) c)
    || ' / ' || (select count(*) || ':' || min(c.current_page)
                   from public.list_moderation_collectors(page_size => 500, page_number => 2) c),
  '100:127:1 / 27:2'
);
select pruebas.iguales(
  'veinte por defecto',
  (select count(*) from public.list_moderation_collectors()),
  20::bigint
);

-- prueba: los recuentos siguen a las plantas
reset role;
update public.plants set status = 'lost' where id = '00000000-0000-4000-8000-000000000001';
update public.plants set public_hidden_at = now(), public_hidden_reason = 'Notas'
 where id = 'aaaaaaaa-0000-4000-8000-000000000003';
delete from public.plants where user_id = 'user_z_sin';
insert into public.plants (user_id, entered_name, genus_id, type) values ('user_e', 'Nueva', pruebas.genero('Vanda'), 'unknown');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'recuentos',
  (select string_agg(c.user_id || ':' || c.active_plant_count || ':' || c.hidden_plant_count, ', ')
     from public.list_moderation_collectors() c),
  'user_0sin:1:0, user_B:1:1, user_a:2:1, user_c:1:0, user_d:0:0, user_e:1:0'
);

-- prueba: al crearse el perfil que faltaba, la fila pasa a tener perfil y estado
reset role;
insert into public.profiles (id) values ('user_0sin');
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'con perfil',
  (select string_agg(c.user_id || ':' || c.has_profile || ':' || c.status || ':' || c.active_plant_count, ', ')
     from public.list_moderation_collectors(search_text => 'user_0sin') c),
  'user_0sin:true:private:2'
);
select pruebas.iguales(
  'una sola fila por coleccionista',
  (select count(*) || ':' || min(c.total_count) from public.list_moderation_collectors() c),
  '7:7'
);

-- prueba: solo un administrador lo ejecuta; una cuenta sin rol, otro rol, anon y la clave de servicio reciben 42501
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_fallar('user_a sin rol', $$select * from public.list_moderation_collectors()$$, '42501');
select pruebas.debe_fallar(
  'user_a sin rol, buscándose a sí misma',
  $$select * from public.list_moderation_collectors(search_text => 'user_a')$$,
  '42501'
);
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated", "app_role": "moderator"}';
select pruebas.debe_fallar('otro rol', $$select * from public.list_moderation_collectors()$$, '42501');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon', $$select * from public.list_moderation_collectors()$$, '42501');
set local request.jwt.claims = '{"role": "anon", "app_role": "catalog_admin"}';
select pruebas.debe_fallar('anon con el rol en las claims', $$select * from public.list_moderation_collectors()$$, '42501');
reset role;
set local role service_role;
select pruebas.debe_fallar('service_role', $$select * from public.list_moderation_collectors()$$, '42501');

-- prueba: sigue el patrón de las funciones de administrador
select pruebas.iguales(
  'propiedades',
  (select string_agg(
            p.oid::regprocedure::text || ' ' || p.provolatile::text || ' definer=' || p.prosecdef
              || ' ' || array_to_string(p.proconfig, ',')
              || ' guardián=' || pruebas.llama_primero_al_guardian(l.lanname, p.prosrc)
              || ' public=' || coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false)
              || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
              || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
              || ' service_role=' || has_function_privilege('service_role', p.oid, 'execute'),
            E'\n')
     from pg_proc p
     join pg_language l on l.oid = p.prolang
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'list_moderation_collectors'),
  'list_moderation_collectors(text,text,integer,integer) s definer=true search_path="" guardián=true public=false anon=false authenticated=true service_role=false'
);
-- list_moderation_collections() conserva su firma y sus columnas para la app desplegada.
select pruebas.iguales(
  'list_moderation_collections() no cambia',
  (select p.oid::regprocedure::text || ' ' || array_to_string(p.proargnames, ',')
     from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = 'list_moderation_collections'),
  'list_moderation_collections(text,text,text,integer,integer) '
    || 'search_text,status_filter,target_user_id,page_size,page_number,user_id,public_name,public_slug,public_since,'
    || 'status,active_plant_count,hidden_plant_count,blocked_at,blocked_reason,rename_field,rename_reason,'
    || 'rename_requested_at,name_not_allowed,slug_not_allowed,total_count,current_page'
);
