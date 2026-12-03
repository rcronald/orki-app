-- Color de la flor (issue #362, parte de #361): los colores nuevos de public.flower_color y
-- las columnas flower_secondary_color, flower_lip_color, flower_pattern y flower_color_detail
-- de public.plants, sus restricciones y sus permisos, de la migración
-- 20261202100000_color_de_la_flor.sql.

insert into public.profiles (id) values ('user_a'), ('user_b');
insert into public.plants (id, user_id, entered_name, genus_id, type)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'user_a', 'Mía', pruebas.genero('Cattleya'), 'unknown'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'user_b', 'De B', pruebas.genero('Vanda'), 'unknown');

-- prueba: esquema: las cinco columnas del color son opcionales, sin valor por defecto y con su comentario
select pruebas.iguales(
  'columnas',
  (select string_agg(c.column_name || ' ' || c.udt_name || ' null=' || c.is_nullable
                     || ' default=' || coalesce(c.column_default, '-'), ', ' order by c.column_name)
     from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'plants' and c.column_name like 'flower%'),
  'flower_color flower_color null=YES default=-, flower_color_detail text null=YES default=-, '
    || 'flower_lip_color flower_color null=YES default=-, flower_pattern text null=YES default=-, '
    || 'flower_secondary_color flower_color null=YES default=-'
);
select pruebas.iguales(
  'columnas sin comentario',
  (select count(*)
     from pg_attribute a
     where a.attrelid = 'public.plants'::regclass
       and a.attname like 'flower%'
       and col_description(a.attrelid, a.attnum) is null),
  0::bigint
);
select pruebas.iguales(
  'las plantas que ya había quedan sin color',
  (select count(*) from public.plants
     where flower_color is not null or flower_secondary_color is not null or flower_lip_color is not null
       or flower_pattern is not null or flower_color_detail is not null),
  0::bigint
);

-- prueba: valores válidos: los once colores en las tres columnas de color y los siete patrones
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_funcionar(
  'color ' || color,
  format(
    $f$update public.plants
         set flower_color = %1$L, flower_secondary_color = %1$L, flower_lip_color = %1$L
         where id = 'aaaaaaaa-0000-4000-8000-000000000001'$f$,
    color
  )
)
from unnest(array['white', 'cream', 'yellow', 'orange', 'pink', 'red', 'lilac', 'purple', 'blue', 'green',
                  'brown']) color;
select pruebas.debe_funcionar(
  'patrón ' || patron,
  format(
    $f$update public.plants set flower_pattern = %L where id = 'aaaaaaaa-0000-4000-8000-000000000001'$f$,
    patron
  )
)
from unnest(array['solid', 'spotted', 'striped', 'veined', 'tessellated', 'picotee', 'gradient']) patron;
select pruebas.iguales(
  'se guarda lo enviado',
  (select concat_ws(' ', flower_color, flower_secondary_color, flower_lip_color)
     from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'
       and flower_color = flower_secondary_color and flower_color = flower_lip_color
       and flower_pattern is not null) is not null,
  true
);

-- prueba: valores válidos: todo junto al dar de alta, como lo enviará la app
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
insert into public.plants (entered_name, genus_id, type, flower_color, flower_secondary_color,
                           flower_lip_color, flower_pattern, flower_color_detail)
values ('Amarilla', pruebas.genero('Cattleya'), 'unknown', 'yellow', 'orange', 'purple', 'spotted',
        'Manchas marrón rojizas');
select pruebas.iguales(
  'guardado',
  (select concat_ws(' | ', flower_color, flower_secondary_color, flower_lip_color, flower_pattern,
                    flower_color_detail)
     from public.plants where entered_name = 'Amarilla'),
  'yellow | orange | purple | spotted | Manchas marrón rojizas'
);

-- prueba: las cinco son independientes: cualquiera puede ir sola o quedar en null con las demás puestas
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_funcionar('solo el principal',
  $$insert into public.plants (entered_name, genus_id, type, flower_color)
    values ('P', pruebas.genero('Cattleya'), 'unknown', 'white')$$);
select pruebas.debe_funcionar('solo el secundario',
  $$insert into public.plants (entered_name, genus_id, type, flower_secondary_color)
    values ('S', pruebas.genero('Cattleya'), 'unknown', 'white')$$);
select pruebas.debe_funcionar('solo el labelo',
  $$insert into public.plants (entered_name, genus_id, type, flower_lip_color)
    values ('L', pruebas.genero('Cattleya'), 'unknown', 'red')$$);
select pruebas.debe_funcionar('solo el patrón',
  $$insert into public.plants (entered_name, genus_id, type, flower_pattern)
    values ('T', pruebas.genero('Cattleya'), 'unknown', 'striped')$$);
select pruebas.debe_funcionar('solo el detalle',
  $$insert into public.plants (entered_name, genus_id, type, flower_color_detail)
    values ('D', pruebas.genero('Cattleya'), 'unknown', 'Pétalos con borde verde')$$);
select pruebas.debe_funcionar('quitar el principal y dejar el resto',
  $$update public.plants
      set flower_color = null, flower_secondary_color = 'blue', flower_lip_color = 'green',
          flower_pattern = 'veined', flower_color_detail = 'Venas azules'
      where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);
select pruebas.debe_funcionar('quitarlo todo',
  $$update public.plants
      set flower_color = null, flower_secondary_color = null, flower_lip_color = null,
          flower_pattern = null, flower_color_detail = null
      where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);

-- prueba: valor fuera de lista: color desconocido, bicolor en el secundario y el labelo, patrón desconocido
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_fallar('color principal desconocido',
  $$update public.plants set flower_color = 'gold' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '22P02');
select pruebas.debe_fallar('color secundario desconocido',
  $$update public.plants set flower_secondary_color = 'gold' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '22P02');
select pruebas.debe_fallar('color del labelo en español',
  $$update public.plants set flower_lip_color = 'rojo' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '22P02');
select pruebas.debe_fallar('bicolor en el secundario',
  $$update public.plants set flower_secondary_color = 'bicolor' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_secondary_color_valid');
select pruebas.debe_fallar('bicolor en el labelo',
  $$insert into public.plants (entered_name, genus_id, type, flower_lip_color)
    values ('X', pruebas.genero('Cattleya'), 'unknown', 'bicolor')$$,
  '23514', 'plants_flower_lip_color_valid');
select pruebas.debe_fallar('patrón desconocido',
  $$update public.plants set flower_pattern = 'dotted' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_pattern_valid');
select pruebas.debe_fallar('patrón en mayúsculas',
  $$update public.plants set flower_pattern = 'Solid' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_pattern_valid');
select pruebas.debe_fallar('patrón vacío',
  $$update public.plants set flower_pattern = '' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_pattern_valid');
select pruebas.iguales(
  'la planta no cambió',
  (select concat_ws(' ', flower_color, flower_secondary_color, flower_lip_color, flower_pattern)
     from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  ''
);

-- prueba: compatibilidad: bicolor sigue valiendo en el color principal, como lo envía la app desplegada
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_funcionar('alta con bicolor',
  $$insert into public.plants (entered_name, genus_id, type, flower_color)
    values ('Bicolor', pruebas.genero('Cattleya'), 'unknown', 'bicolor')$$);
select pruebas.debe_funcionar('edición con bicolor',
  $$update public.plants set flower_color = 'bicolor' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);
-- La consulta de la colección y el alta de la app desplegada, sin las columnas nuevas.
select pruebas.debe_funcionar(
  'consulta de la app desplegada',
  $$select id, entered_name, type, validation, status, acquired_on, origin, location, nickname, flower_color,
           public.photo_count(p), created_at, updated_at, code, notes
      from public.plants p$$
);
select pruebas.debe_funcionar(
  'alta de la app desplegada',
  $$insert into public.plants (id, entered_name, genus_id, type, acquired_on, origin, location, nickname, flower_color)
    values (gen_random_uuid(), 'Vieja', pruebas.genero('Cattleya'), 'unknown', current_date, 'Vivero', 'Ventana',
            'Apodo', 'pink')$$
);

-- prueba: detalle de color: hasta 120 caracteres, contados como caracteres y no como bytes
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_funcionar('120 caracteres',
  $$update public.plants set flower_color_detail = repeat('a', 120) where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);
select pruebas.debe_funcionar('120 caracteres con tildes y eñes (más de 120 bytes)',
  $$update public.plants set flower_color_detail = repeat('ñ', 120) where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);
select pruebas.debe_fallar('121 caracteres',
  $$update public.plants set flower_color_detail = repeat('a', 121) where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_length');
select pruebas.debe_fallar('121 caracteres al dar de alta',
  $$insert into public.plants (entered_name, genus_id, type, flower_color_detail)
    values ('X', pruebas.genero('Cattleya'), 'unknown', repeat('a', 121))$$,
  '23514', 'plants_flower_color_detail_length');
select pruebas.iguales('guardado el último válido',
  (select flower_color_detail from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  repeat('ñ', 120));

-- prueba: detalle de color: nunca vacío ni en blanco, sin espacios sobrantes ni saltos de línea
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
select pruebas.debe_funcionar('texto limpio',
  $$update public.plants set flower_color_detail = 'Manchas marrón rojizas' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$);
select pruebas.debe_fallar('vacío',
  $$update public.plants set flower_color_detail = '' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('en blanco',
  $$update public.plants set flower_color_detail = '   ' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('solo un salto de línea',
  $$update public.plants set flower_color_detail = E'\n' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('espacio al principio',
  $$update public.plants set flower_color_detail = ' Manchas' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('espacio al final',
  $$update public.plants set flower_color_detail = 'Manchas ' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('espacios repetidos',
  $$update public.plants set flower_color_detail = 'Manchas  marrones' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('salto de línea dentro',
  $$update public.plants set flower_color_detail = E'Manchas\nmarrones' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('salto de línea al final',
  $$update public.plants set flower_color_detail = E'Manchas\n' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.debe_fallar('tabulador',
  $$update public.plants set flower_color_detail = E'Manchas\tmarrones' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', 'plants_flower_color_detail_clean');
select pruebas.iguales('guardado el texto limpio',
  (select flower_color_detail from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'Manchas marrón rojizas');

-- prueba: dos cuentas: cada una escribe el color de sus plantas y no lee ni escribe el de las ajenas
set local role authenticated;
set local request.jwt.claims = '{"sub": "user_a", "role": "authenticated"}';
update public.plants
  set flower_color = 'yellow', flower_secondary_color = 'orange', flower_lip_color = 'purple',
      flower_pattern = 'spotted', flower_color_detail = 'De A'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select pruebas.iguales('user_a lee las suyas',
  (select string_agg(flower_color_detail, ', ') from public.plants), 'De A');
set local request.jwt.claims = '{"sub": "user_b", "role": "authenticated"}';
update public.plants
  set flower_color = 'blue', flower_secondary_color = 'blue', flower_lip_color = 'blue',
      flower_pattern = 'solid', flower_color_detail = 'De B'
  where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select pruebas.iguales('user_b no ve el color de user_a',
  (select count(*) from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0::bigint);
select pruebas.iguales('user_b lee solo el suyo',
  (select string_agg(flower_color_detail, ', ') from public.plants), 'De B');
update public.plants
  set flower_color = 'red', flower_secondary_color = 'red', flower_lip_color = 'red',
      flower_pattern = 'striped', flower_color_detail = 'Escrito por B'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select pruebas.debe_fallar('user_b crea una planta con color a nombre de user_a',
  $$insert into public.plants (user_id, entered_name, genus_id, type, flower_color)
    values ('user_a', 'Intrusa', pruebas.genero('Cattleya'), 'unknown', 'red')$$,
  '42501');
set local request.jwt.claims = '{"sub": "user_admin", "role": "authenticated", "app_role": "catalog_admin"}';
select pruebas.iguales('el administrador no lee colores ajenos',
  (select count(*) from public.plants where flower_color is not null), 0::bigint);
update public.plants set flower_color_detail = 'Del administrador';
set local role postgres;
select pruebas.iguales(
  'el color de user_a, intacto',
  (select concat_ws(' | ', flower_color, flower_secondary_color, flower_lip_color, flower_pattern, flower_color_detail)
     from public.plants where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'yellow | orange | purple | spotted | De A'
);
select pruebas.iguales(
  'el color de user_b, el suyo',
  (select concat_ws(' | ', flower_color, flower_secondary_color, flower_lip_color, flower_pattern, flower_color_detail)
     from public.plants where id = 'bbbbbbbb-0000-4000-8000-000000000001'),
  'blue | blue | blue | solid | De B'
);

-- prueba: anon no lee ni escribe el color de ninguna planta
set local role anon;
set local request.jwt.claims = '{"sub": "user_a", "role": "anon"}';
select pruebas.debe_fallar('anon lee',
  $$select flower_color, flower_secondary_color, flower_lip_color, flower_pattern, flower_color_detail
      from public.plants$$,
  '42501');
select pruebas.debe_fallar('anon lee una columna nueva',
  $$select flower_color_detail from public.plants$$, '42501');
select pruebas.debe_fallar('anon escribe',
  $$update public.plants set flower_pattern = 'solid' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '42501');
select pruebas.debe_fallar('anon da de alta',
  $$insert into public.plants (user_id, entered_name, genus_id, type, flower_lip_color)
    values ('user_a', 'Anónima', pruebas.genero('Cattleya'), 'unknown', 'red')$$,
  '42501');
set local role postgres;
select pruebas.iguales('nada escrito',
  (select count(*) from public.plants where flower_pattern is not null or flower_lip_color is not null),
  0::bigint);

-- prueba: privilegios: authenticated inserta y actualiza las cuatro columnas nuevas; anon nada
select pruebas.iguales(
  'authenticated',
  (select string_agg(c || ' ' || p, ', ' order by c, p)
     from unnest(array['flower_secondary_color', 'flower_lip_color', 'flower_pattern', 'flower_color_detail']) c,
          unnest(array['SELECT', 'INSERT', 'UPDATE']) p
     where has_column_privilege('authenticated', 'public.plants', c, p)),
  'flower_color_detail INSERT, flower_color_detail SELECT, flower_color_detail UPDATE, '
    || 'flower_lip_color INSERT, flower_lip_color SELECT, flower_lip_color UPDATE, '
    || 'flower_pattern INSERT, flower_pattern SELECT, flower_pattern UPDATE, '
    || 'flower_secondary_color INSERT, flower_secondary_color SELECT, flower_secondary_color UPDATE'
);
select pruebas.iguales(
  'anon',
  (select count(*)
     from unnest(array['flower_secondary_color', 'flower_lip_color', 'flower_pattern', 'flower_color_detail']) c,
          unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) p
     where has_column_privilege('anon', 'public.plants', c, p)),
  0::bigint
);
