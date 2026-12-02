-- Detalle del género y características de la especie (issue #354, parte de #353): las columnas
-- public.genera.details y public.species.characteristics, sus restricciones, las versiones de
-- create_catalog_species(), update_catalog_species(), create_catalog_genus() y
-- update_catalog_genus() con el texto como último parámetro, la auditoría y la fusión, de la
-- migración 20261202090000_detalle_de_genero_y_caracteristicas_de_especie.sql.
--
-- Las funciones se llaman como authenticated con el claim app_role = catalog_admin, igual que
-- el backoffice. La auditoría se lee como postgres. Los textos inventados se señalan con
-- "ficticio".

-- Datos de partida, sin token (no dejan auditoría).
insert into public.genera (name) values ('Doritis');

insert into public.species (scientific_name, genus_id, type, status, source, source_ref)
values
  ('Phalaenopsis amabilis', pruebas.genero('Phalaenopsis'), 'species', 'imported', 'col', '4FR2J'),
  ('Cattleya labiata', pruebas.genero('Cattleya'), 'species', 'validated', 'col', '3Z4W1'),
  ('Doritis pulcherrima', pruebas.genero('Doritis'), 'species', 'imported', 'col', 'DPUL1'),
  ('Phalaenopsis pulcherrima', pruebas.genero('Phalaenopsis'), 'species', 'imported', 'col', 'PPUL1'),
  ('Vanda coerulea', pruebas.genero('Vanda'), 'species', 'validated', 'col', '6VX01');

insert into public.profiles (id) values ('user_a'), ('user_b');
insert into public.plants (user_id, entered_name, species_id)
values
  ('user_a', 'Mi mariposa', pruebas.especie('Phalaenopsis amabilis')),
  ('user_b', 'Regalo', pruebas.especie('Cattleya labiata'));

-- Un texto limpio (ficticio) del largo pedido, de 2 a 300 caracteres: «Flores blancas Flores ...x».
create function pg_temp.texto(largo integer)
returns text
language sql
as $$
  select left(repeat('Flores blancas ', 20), largo - 1) || 'x'
$$;

-- Desde el #283, las funciones que crea postgres no nacen ejecutables por PUBLIC: las de
-- ayuda de este archivo se abren a mano para poder llamarlas con otros roles.
grant execute on all functions in schema pg_temp to public;

-- prueba: esquema: las dos columnas son texto opcional, sin valor por defecto y con su comentario
select pruebas.iguales(
  'columnas',
  (select string_agg(c.table_name || '.' || c.column_name || ' ' || c.data_type || ' null=' || c.is_nullable
                     || ' default=' || coalesce(c.column_default, '-'), ', ' order by c.table_name)
     from information_schema.columns c
     where c.table_schema = 'public'
       and (c.table_name, c.column_name) in (('genera', 'details'), ('species', 'characteristics'))),
  'genera.details text null=YES default=-, species.characteristics text null=YES default=-'
);
select pruebas.comprobar(
  'con comentario',
  col_description('public.genera'::regclass, (select attnum from pg_attribute where attrelid = 'public.genera'::regclass and attname = 'details')) is not null
  and col_description('public.species'::regclass, (select attnum from pg_attribute where attrelid = 'public.species'::regclass and attname = 'characteristics')) is not null
);
select pruebas.iguales(
  'las filas que ya había quedan sin texto',
  (select count(*) from public.species where characteristics is not null)
    + (select count(*) from public.genera where details is not null),
  0::bigint
);

-- prueba: restricciones: hasta 240 caracteres en la especie, contados como caracteres y no como bytes
select pruebas.debe_funcionar('240 caracteres',
  $$update public.species set characteristics = pg_temp.texto(240) where scientific_name = 'Vanda coerulea'$$);
select pruebas.debe_funcionar('240 caracteres con tildes y eñes (más de 240 bytes)',
  $$update public.species set characteristics = repeat('ñ', 240) where scientific_name = 'Vanda coerulea'$$);
select pruebas.debe_fallar('241 caracteres',
  $$update public.species set characteristics = pg_temp.texto(241) where scientific_name = 'Vanda coerulea'$$,
  '23514', 'species_characteristics_length');
select pruebas.debe_funcionar('null', $$update public.species set characteristics = null where scientific_name = 'Vanda coerulea'$$);

-- prueba: restricciones: hasta 240 caracteres en el género
select pruebas.debe_funcionar('240 caracteres',
  $$update public.genera set details = pg_temp.texto(240) where name = 'Vanda'$$);
select pruebas.debe_fallar('241 caracteres',
  $$update public.genera set details = pg_temp.texto(241) where name = 'Vanda'$$,
  '23514', 'genera_details_length');
select pruebas.debe_funcionar('null', $$update public.genera set details = null where name = 'Vanda'$$);

-- prueba: restricciones: sin espacios sobrantes y nunca vacío, también por escritura directa
do $$
declare
  sucio text;
begin
  foreach sucio in array array['', ' ', ' Flores', 'Flores ', 'Flores  blancas', E'Flores\nblancas',
                               E'Flores\tblancas', E'Flores blancas\n'] loop
    perform pruebas.debe_fallar('especie: ' || quote_literal(sucio),
      format('update public.species set characteristics = %L where scientific_name = %L', sucio, 'Vanda coerulea'),
      '23514', 'species_characteristics_clean');
    perform pruebas.debe_fallar('género: ' || quote_literal(sucio),
      format('update public.genera set details = %L where name = %L', sucio, 'Vanda'),
      '23514', 'genera_details_clean');
  end loop;
end;
$$;

-- prueba: permisos: anon, un usuario sin rol, otro rol y la clave de servicio no ejecutan las funciones nuevas
do $$
declare
  peticion text[];
  sentencia text;
begin
  foreach peticion slice 1 in array array[
    array['anon', '{"role": "anon", "app_role": "catalog_admin"}'],
    array['authenticated', '{"sub": "user_a", "role": "authenticated"}'],
    array['authenticated', '{"sub": "user_b", "role": "authenticated", "app_role": "admin"}'],
    array['service_role', '{"role": "service_role"}']
  ] loop
    execute format('set local role %I', peticion[1]);
    perform set_config('request.jwt.claims', peticion[2], true);
    foreach sentencia in array array[
      $q$select public.create_catalog_species('Vanda tricolor', pruebas.genero('Vanda'), 'species', 'validated', 'Flores ficticias')$q$,
      $q$select public.update_catalog_species(pruebas.especie('Cattleya labiata'), 'Cattleya labiata', pruebas.genero('Cattleya'), 'species', 'validated', 'Flores ficticias')$q$,
      $q$select public.create_catalog_genus('Ficticiella', false, 'Género ficticio')$q$,
      $q$select public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', false, 'Género ficticio')$q$
    ] loop
      perform pruebas.debe_fallar(peticion[1] || ' ' || peticion[2] || ': ' || sentencia, sentencia, '42501');
    end loop;
    reset role;
  end loop;
end;
$$;
select pruebas.iguales(
  'nada cambió',
  (select count(*) from public.species where characteristics is not null or scientific_name = 'Vanda tricolor')
    + (select count(*) from public.genera where details is not null or name = 'Ficticiella'),
  0::bigint
);

-- prueba: permisos y propiedades de las funciones nuevas: solo authenticated, definer, search_path vacío y el guardián primero
select pruebas.iguales(
  'quién puede ejecutarlas, fuera de lo esperado',
  (select string_agg(f.firma || ':' || r.rol, ', ' order by f.firma, r.rol)
     from (values
       ('public.create_catalog_species(text, uuid, public.species_type, public.species_status, text)'),
       ('public.update_catalog_species(uuid, text, uuid, public.species_type, public.species_status, text)'),
       ('public.create_catalog_genus(text, boolean, text)'),
       ('public.update_catalog_genus(uuid, text, boolean, text)')
     ) f (firma)
     cross join (values ('anon'), ('authenticated'), ('service_role'), ('public')) r (rol)
     where has_function_privilege(r.rol, f.firma, 'execute') <> (r.rol = 'authenticated')),
  null::text
);
select pruebas.iguales(
  'definer con search_path vacío y el guardián primero',
  (select count(*) from pg_proc p
     where p.oid in ('public.create_catalog_species(text, uuid, public.species_type, public.species_status, text)'::regprocedure,
                     'public.update_catalog_species(uuid, text, uuid, public.species_type, public.species_status, text)'::regprocedure,
                     'public.create_catalog_genus(text, boolean, text)'::regprocedure,
                     'public.update_catalog_genus(uuid, text, boolean, text)'::regprocedure)
       and p.prosecdef
       and 'search_path=""' = any (p.proconfig)
       and pruebas.llama_primero_al_guardian('plpgsql', p.prosrc)),
  4::bigint
);
select pruebas.iguales(
  'la limpieza es privada',
  (select string_agg(r.rol, ', ' order by r.rol)
     from (values ('anon'), ('authenticated'), ('service_role'), ('public')) r (rol)
     where has_function_privilege(r.rol, 'private.clean_catalog_note(text, integer, text, text)', 'execute')),
  null::text
);

-- prueba: lectura: los dos usuarios leen los textos, también con la planta y su especie y género embebidos; anon no lee las tablas
update public.species set characteristics = 'Flores blancas y fragantes' where scientific_name = 'Phalaenopsis amabilis'; -- ficticio
update public.species set characteristics = 'Labelo púrpura' where scientific_name = 'Cattleya labiata'; -- ficticio
update public.genera set details = 'Epífitas monopodiales' where name = 'Phalaenopsis'; -- ficticio
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.iguales(
  'user_a: su planta con la especie y el género',
  (select string_agg(p.entered_name || ' / ' || s.characteristics || ' / ' || g.details, ', ')
     from public.plants p
     join public.species s on s.id = p.species_id
     join public.genera g on g.id = p.genus_id),
  'Mi mariposa / Flores blancas y fragantes / Epífitas monopodiales'
);
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
select pruebas.iguales(
  'user_b: su planta, y una especie sin texto se lee como null',
  (select string_agg(p.entered_name || ' / ' || s.characteristics || ' / ' || coalesce(g.details, 'null'), ', ')
     from public.plants p
     join public.species s on s.id = p.species_id
     join public.genera g on g.id = p.genus_id),
  'Regalo / Labelo púrpura / null'
);
select pruebas.iguales(
  'user_b lee el catálogo entero',
  (select count(*) from public.species where characteristics is not null)::text
    || ' ' || (select details from public.genera where name = 'Phalaenopsis'),
  '2 Epífitas monopodiales'
);
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon no lee species', $$select characteristics from public.species$$, '42501');
select pruebas.debe_fallar('anon no lee genera', $$select details from public.genera$$, '42501');

-- prueba: escritura directa: un usuario sin rol no cambia nada (RLS) y anon no tiene permiso
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
update public.species set characteristics = 'Escrito por user_a' where scientific_name = 'Vanda coerulea';
update public.genera set details = 'Escrito por user_a' where name = 'Vanda';
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select pruebas.debe_fallar('anon no edita species',
  $$update public.species set characteristics = 'Escrito por anon' where scientific_name = 'Vanda coerulea'$$, '42501');
select pruebas.debe_fallar('anon no edita genera',
  $$update public.genera set details = 'Escrito por anon' where name = 'Vanda'$$, '42501');
set local role postgres;
select pruebas.iguales(
  'sin cambios ni auditoría',
  concat_ws(' ', (select coalesce(characteristics, 'null') from public.species where scientific_name = 'Vanda coerulea'),
                 (select coalesce(details, 'null') from public.genera where name = 'Vanda'),
                 (select count(*) from public.catalog_audit_log)),
  'null null 0'
);

-- prueba: especie: el administrador escribe, cambia y borra las características, limpias
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'alta con características limpias',
  (select row(s.scientific_name, s.status, s.source, s.characteristics)::text
     from public.create_catalog_species('Vanda tricolor', pruebas.genero('Vanda'), 'species', 'validated',
                                        E'  Flores   manchadas,\n muy  fragantes \t') s),
  '("Vanda tricolor",validated,curated,"Flores manchadas, muy fragantes")'
);
select pruebas.iguales(
  'alta sin características',
  (select coalesce(s.characteristics, 'null')
     from public.create_catalog_species('Vanda sanderiana', pruebas.genero('Vanda'), 'species', 'observed', '   ') s),
  'null'
);
select pruebas.iguales(
  'edición: cambia el texto',
  (select s.characteristics
     from public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                        'species', 'validated', 'Flores azules teseladas') s),
  'Flores azules teseladas'
);
select pruebas.iguales(
  'edición: 240 caracteres con espacios alrededor caben',
  (select char_length(s.characteristics)
     from public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                        'species', 'validated', '   ' || pg_temp.texto(240) || E'\n') s),
  240
);
select pruebas.iguales(
  'edición: en blanco lo borra',
  (select coalesce(s.characteristics, 'null')
     from public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                        'species', 'validated', E' \n ') s),
  'null'
);
select pruebas.iguales(
  'edición: null también',
  (select coalesce(s.characteristics, 'null')
     from public.update_catalog_species(pruebas.especie('Cattleya labiata'), 'Cattleya labiata', pruebas.genero('Cattleya'),
                                        'species', 'validated', null) s),
  'null'
);

-- prueba: especie: más de 240 caracteres se rechaza con su motivo y no cambia nada
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales('alta',
  pruebas.motivo_error($$select public.create_catalog_species('Vanda tricolor', pruebas.genero('Vanda'), 'species', 'validated', pg_temp.texto(241))$$, 'max'),
  '22023 characteristics_too_long 240');
select pruebas.iguales('edición, con el largo',
  pruebas.motivo_error($$select public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda Coerulea', pruebas.genero('Vanda'), 'hybrid', 'observed', pg_temp.texto(241))$$, 'length'),
  '22023 characteristics_too_long 241');
select pruebas.iguales(
  'nada cambió',
  (select row(s.scientific_name, s.type, s.status, s.characteristics is null,
              (select count(*) from public.species where scientific_name = 'Vanda tricolor'))::text
     from public.species s where s.id = pruebas.especie('Vanda coerulea')),
  '("Vanda coerulea",species,validated,t,0)'
);

-- prueba: especie: cambiar solo las características de una importada no la valida; las funciones de antes no las tocan
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'sigue importada',
  (select row(s.status, s.characteristics)::text
     from public.update_catalog_species(pruebas.especie('Doritis pulcherrima'), 'Doritis pulcherrima', pruebas.genero('Doritis'),
                                        'species', 'imported', 'Flores rosadas pequeñas') s),
  '(imported,"Flores rosadas pequeñas")'
);
select pruebas.iguales(
  'la edición con la función de antes conserva el texto',
  (select row(s.scientific_name, s.status, s.characteristics)::text
     from public.update_catalog_species(pruebas.especie('Doritis pulcherrima'), 'Doritis  pulcherrima ', pruebas.genero('Doritis'),
                                        'species', 'observed') s),
  '("Doritis pulcherrima",observed,"Flores rosadas pequeñas")'
);
select pruebas.iguales(
  'y el alta de antes da una especie sin texto',
  (select coalesce(s.characteristics, 'null')
     from public.create_catalog_species('Vanda tricolor', pruebas.genero('Vanda'), 'species') s),
  'null'
);

-- prueba: género: el administrador escribe, cambia y borra el detalle, limpio, sin tocar el resto
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales(
  'alta con detalle',
  (select row(g.name, g.is_quick_access, g.details)::text
     from public.create_catalog_genus(' ×Ficticiara ', true, E'  Nothogénero\n ficticio   de prueba ') g),
  '("× Ficticiara",t,"Nothogénero ficticio de prueba")'
);
select pruebas.iguales(
  'alta sin detalle',
  (select coalesce(g.details, 'null') from public.create_catalog_genus('Ficticiella', false, '') g),
  'null'
);
select pruebas.iguales(
  'edición: 240 caracteres',
  (select char_length(g.details) from public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', false, pg_temp.texto(240)) g),
  240
);
select pruebas.iguales(
  'edición con la función de antes: renombra y conserva el detalle',
  (select row(g.name, char_length(g.details))::text from public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', true) g),
  '(Vanda,240)'
);
select pruebas.iguales(
  'edición: null lo borra',
  (select row(g.name, g.is_quick_access, coalesce(g.details, 'null'))::text
     from public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', true, null) g),
  '(Vanda,t,null)'
);
select pruebas.iguales('más de 240 caracteres: alta',
  pruebas.motivo_error($$select public.create_catalog_genus('Ficticiopsis', false, pg_temp.texto(241))$$, 'max'),
  '22023 details_too_long 240');
select pruebas.iguales('más de 240 caracteres: edición',
  pruebas.motivo_error($$select public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', false, pg_temp.texto(260))$$, 'length'),
  '22023 details_too_long 260');
select pruebas.iguales('los errores de siempre siguen antes',
  pruebas.motivo_error($$select public.update_catalog_genus(gen_random_uuid(), 'Vanda', false, 'Texto')$$),
  'P0002 genus_not_found');
select pruebas.iguales(
  'nada cambió con los rechazos',
  (select row(g.is_quick_access, coalesce(g.details, 'null'), (select count(*) from public.genera where name = 'Ficticiopsis'))::text
     from public.genera g where g.name = 'Vanda'),
  '(t,null,0)'
);

-- prueba: auditoría: cada cambio de los textos queda registrado con quién, solo con la columna que cambia
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                     'species', 'validated', 'Flores azules teseladas');
select public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                     'species', 'validated', 'Flores azules teseladas');
select public.update_catalog_species(pruebas.especie('Vanda coerulea'), 'Vanda coerulea', pruebas.genero('Vanda'),
                                     'species', 'validated', null);
select public.update_catalog_genus(pruebas.genero('Vanda'), 'Vanda', (select is_quick_access from public.genera where name = 'Vanda'),
                                   'Monopodiales de hojas planas');
-- Escritura directa de un administrador por la API.
update public.species set characteristics = 'Labelo púrpura' where scientific_name = 'Cattleya labiata';
set local role postgres;
select pruebas.iguales(
  'registros en orden (el segundo no cambia nada y no deja registro)',
  (select string_agg(concat_ws(' ', a.actor, a.action, a.table_name, a.old_values::text, a.new_values::text), E'\n' order by a.id)
     from public.catalog_audit_log a),
  concat_ws(E'\n',
    'user_admin update species {"characteristics": null} {"characteristics": "Flores azules teseladas"}',
    'user_admin update species {"characteristics": "Flores azules teseladas"} {"characteristics": null}',
    'user_admin update genera {"details": null} {"details": "Monopodiales de hojas planas"}',
    'user_admin update species {"characteristics": null} {"characteristics": "Labelo púrpura"}')
);

-- prueba: fusión: la conservada sin texto hereda el de la absorbida, en una sola edición, y la acción lo dice
update public.species set characteristics = 'Flores rosadas pequeñas' where scientific_name = 'Doritis pulcherrima';
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select m.action_id as fusion_action_id
  from public.merge_species(pruebas.especie('Doritis pulcherrima'), pruebas.especie('Phalaenopsis pulcherrima')) m \gset
set local role postgres;
select pruebas.iguales(
  'la conservada',
  (select row(s.status, s.characteristics)::text from public.species s where s.scientific_name = 'Phalaenopsis pulcherrima'),
  '(validated,"Flores rosadas pequeñas")'
);
select pruebas.iguales(
  'una sola edición de la conservada, con el estado y el texto',
  (select string_agg(a.old_values::text || ' ' || a.new_values::text, ', ')
     from public.catalog_audit_log a
     where a.table_name = 'species' and a.action = 'update' and a.row_id = pruebas.especie('Phalaenopsis pulcherrima')),
  '{"status": "imported", "characteristics": null} {"status": "validated", "characteristics": "Flores rosadas pequeñas"}'
);
select pruebas.iguales(
  'la acción',
  (select a.details ->> 'characteristics_inherited' from public.catalog_audit_log a where a.action_id = :'fusion_action_id' and a.action = 'merge_species'),
  'true'
);

-- prueba: fusión: la conservada con texto lo conserva; una validada sin texto hereda sin cambiar de estado; sin texto en ninguna, nada
update public.species set characteristics = 'Flores rosadas pequeñas' where scientific_name = 'Doritis pulcherrima';
update public.species set characteristics = 'Flores blancas y fragantes' where scientific_name = 'Phalaenopsis amabilis';
update public.species set characteristics = 'Flores azules teseladas' where scientific_name = 'Vanda coerulea';
update public.species set status = 'validated' where scientific_name = 'Phalaenopsis pulcherrima';
insert into public.species (scientific_name, genus_id, type, status, source, source_ref)
values ('Vanda caerulea', pruebas.genero('Vanda'), 'species', 'imported', 'col', '6VX02'); -- ficticio
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select m.action_id as primera
  from public.merge_species(pruebas.especie('Doritis pulcherrima'), pruebas.especie('Phalaenopsis amabilis')) m \gset
select set_config('orki.catalog_action_id', '', true);
select m.action_id as segunda
  from public.merge_species(pruebas.especie('Vanda coerulea'), pruebas.especie('Cattleya labiata')) m \gset
select set_config('orki.catalog_action_id', '', true);
select m.action_id as tercera
  from public.merge_species(pruebas.especie('Vanda caerulea'), pruebas.especie('Phalaenopsis pulcherrima')) m \gset
set local role postgres;
select pruebas.iguales(
  'las conservadas',
  (select string_agg(s.scientific_name || ':' || s.status || ':' || coalesce(s.characteristics, 'null'), ', ' order by s.scientific_name)
     from public.species s
     where s.scientific_name in ('Phalaenopsis amabilis', 'Cattleya labiata', 'Phalaenopsis pulcherrima')),
  'Cattleya labiata:validated:Flores azules teseladas, '
  'Phalaenopsis amabilis:validated:Flores blancas y fragantes, '
  'Phalaenopsis pulcherrima:validated:null'
);
select pruebas.iguales(
  'qué dice cada acción',
  (select string_agg(a.details ->> 'characteristics_inherited', ', ' order by a.id)
     from public.catalog_audit_log a
     where a.action = 'merge_species' and a.action_id in (:'primera', :'segunda', :'tercera')),
  'false, true, false'
);
select pruebas.iguales(
  'la que no cambia ni de estado ni de texto no tiene edición',
  (select count(*) from public.catalog_audit_log a
     where a.action = 'update' and a.table_name = 'species' and a.row_id = pruebas.especie('Phalaenopsis pulcherrima')),
  0::bigint
);
