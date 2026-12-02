-- Detalle del género y características de la especie (issue #354, parte de #353).
--
-- Esta migración:
--   1. Añade public.genera.details y public.species.characteristics, textos opcionales de
--      hasta 240 caracteres cada uno, con sus restricciones. El límite era de 200 y 120 en el
--      planteamiento de #353; el responsable lo dejó en 240 para los dos (2 de diciembre de 2026).
--   2. Crea private.clean_catalog_note(): limpia uno de estos textos y comprueba su largo.
--   3. Crea cuatro funciones de administrador nuevas, con el mismo nombre que las que ya usa
--      el backoffice y un parámetro más al final: create_catalog_species(..., new_characteristics),
--      update_catalog_species(..., new_characteristics), create_catalog_genus(..., new_details)
--      y update_catalog_genus(..., new_details).
--   4. Cambia public.merge_species() para que la conservada herede las características de la
--      absorbida si no tiene.
--
-- Qué son
-- -------
-- Dos textos cortos que escribe a mano el administrador del catálogo desde el backoffice: el
-- detalle de un género (sus características) y las principales características de una especie,
-- que la app del coleccionista muestra en la colección. Un solo texto, en español, sin
-- traducciones por ahora (decisión del 2 de diciembre de 2026 en #353).
--
-- Texto limpio, como el resto del catálogo
-- ----------------------------------------
-- Igual que los nombres (restricciones "_clean" de la migración del catálogo): sin espacios al
-- principio ni al final, sin espacios repetidos por dentro y nunca vacío; sin texto, null. Los
-- saltos de línea y los tabuladores cuentan como espacios: son textos de una línea. El límite
-- se cuenta en caracteres (char_length), ya limpio, y lo garantiza la base con una restricción
-- (no solo el formulario): una escritura directa por la API con un texto sucio o largo falla
-- con 23514. Las funciones del backoffice limpian antes de guardar (un texto en blanco se
-- guarda como null) y rechazan el largo con un motivo que la app sabe traducir.
--
-- Cómo se escriben
-- ----------------
-- Por las mismas funciones de administrador con las que el backoffice escribe hoy la especie y
-- el género, que envían el formulario entero. Postgres no deja añadir un parámetro a una
-- función sin crear otra (ver «Expandir y contraer» en supabase/README.md), así que se crea
-- una versión nueva de cada una con el texto como último parámetro, obligatorio y sin valor
-- por defecto (con valor por defecto, una llamada con los parámetros de antes sería ambigua):
--
--   create_catalog_species(new_scientific_name, new_genus_id, new_type, new_status,
--                          new_characteristics)
--   update_catalog_species(target_species_id, new_scientific_name, new_genus_id, new_type,
--                          new_status, new_characteristics)
--   create_catalog_genus(new_name, new_is_quick_access, new_details)
--   update_catalog_genus(target_genus_id, new_name, new_is_quick_access, new_details)
--
-- PostgREST elige la versión por los nombres de los parámetros que recibe: la app desplegada
-- sigue llamando a las de antes, que no cambian y no tocan estos textos (una edición con la
-- app anterior no borra lo que escribió otra pestaña con la nueva). Cuando ninguna versión
-- desplegada en los últimos 30 días llame a las de antes, se podrán retirar (contraer).
-- En las nuevas, null o un texto en blanco borran el texto; el resto se guarda limpio.
--
-- Cambiar solo las características de una especie importada no la pasa a validada: el
-- disparador validate_edited_imported mira el nombre, el género y el tipo, y la importación no
-- toca este texto (ver abajo), así que no hace falta protegerla.
--
-- Quién escribe y quién lee
-- -------------------------
-- Los privilegios y las políticas de las dos tablas no cambian: authenticated tiene select y
-- escritura sobre la tabla entera (también sobre las columnas nuevas), y las políticas solo
-- dejan escribir a los administradores del catálogo; sin sesión (anon) no se lee ninguna tabla.
-- Las funciones nuevas son de administrador (guardián como primera sentencia). Cada cambio
-- queda en catalog_audit_log por el disparador audit_change, que registra las columnas que
-- cambian de cualquier escritura con token.
--
-- La app del coleccionista lee la colección directamente de plants, con la especie y el género
-- embebidos (COLLECTION_PLANT_SELECT): basta con pedir species(characteristics) y
-- genera(details). El backoffice lee el detalle de una especie y el de un género directamente
-- de las tablas (getSpeciesDetail y getGenusDetail). Ninguna función ni vista de lectura cambia.
-- Las del catálogo público tampoco: el detalle del género lo usará cuando exista esa pantalla.
--
-- Importación
-- -----------
-- La carga de COL y la de la lista de híbridos (scripts/catalog-import) escriben las especies y
-- los géneros nombrando sus columnas (nombre, género, tipo, estado, fuente y referencia) y nunca
-- borran especies ni géneros, así que no escriben ni borran estos textos. Lo comprueba
-- test_curated_texts_survive_reload en scripts/catalog-import/tests/test_load_db.py.
--
-- Fusión de especies
-- ------------------
-- Se conservan las características de la que queda; si no tiene y la absorbida sí, las hereda.
-- Va en la misma sentencia que la valida (si era importada), para que el historial siga
-- teniendo una sola edición de la conservada, y en los detalles de la acción
-- (characteristics_inherited).
--
-- Errores nuevos (detail en JSON, como en 20261121120000_escritura_de_especies_del_backoffice.sql)
--   22023 characteristics_too_long  Las características pasan de 240 caracteres (max, length).
--   22023 details_too_long          El detalle del género pasa de 240 caracteres (max, length).

-- 1. Columnas ----------------------------------------------------------------------------------

alter table public.genera
  add column details text;

alter table public.genera
  add constraint genera_details_clean check (
    details is null
    or (details <> '' and details = regexp_replace(btrim(details), '\s+', ' ', 'g'))
  ),
  add constraint genera_details_length check (details is null or char_length(details) <= 240);

comment on column public.genera.details is
  'Detalle del género: sus características, escritas por un administrador (hasta 240 caracteres, sin espacios sobrantes); null si no hay. La importación no lo toca.';

alter table public.species
  add column characteristics text;

alter table public.species
  add constraint species_characteristics_clean check (
    characteristics is null
    or (characteristics <> ''
        and characteristics = regexp_replace(btrim(characteristics), '\s+', ' ', 'g'))
  ),
  add constraint species_characteristics_length check (
    characteristics is null or char_length(characteristics) <= 240
  );

comment on column public.species.characteristics is
  'Principales características de la especie, escritas por un administrador (hasta 240 caracteres, sin espacios sobrantes); null si no hay. La importación no las toca y la fusión las hereda si la conservada no tiene.';

-- 2. Limpieza ----------------------------------------------------------------------------------
--
-- private.clean_catalog_note(value, max_length, too_long_reason, too_long_message)
--
-- El texto como lo exigen las restricciones de arriba: los espacios, tabuladores y saltos de
-- línea seguidos pasan a un espacio y se quitan los de los extremos; null si queda vacío. Si
-- limpio pasa de max_length caracteres, lanza el error 22023 con el motivo indicado, el máximo
-- (max) y el largo (length). private.clean_catalog_text() solo quita espacios en los extremos
-- antes de unificar, así que un salto de línea al final quedaría como un espacio: por eso se
-- unifican antes.

create function private.clean_catalog_note(
  value text,
  max_length integer,
  too_long_reason text,
  too_long_message text
)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  clean text;
begin
  clean := private.clean_catalog_text(pg_catalog.regexp_replace(value, '\s+', ' ', 'g'));
  if pg_catalog.char_length(clean) > max_length then
    perform private.raise_catalog_error('22023', too_long_reason, too_long_message,
      pg_catalog.jsonb_build_object('max', max_length, 'length', pg_catalog.char_length(clean)));
  end if;
  return clean;
end;
$$;

comment on function private.clean_catalog_note(text, integer, text, text) is
  'Texto corto del catálogo sin espacios sobrantes (null si queda vacío), o el error indicado si pasa del máximo.';

revoke all on function private.clean_catalog_note(text, integer, text, text) from public;

-- 3. Funciones de administrador ------------------------------------------------------------------
--
-- Las mismas comprobaciones y el mismo resultado que las versiones de antes
-- (20261121120000_escritura_de_especies_del_backoffice.sql y
-- 20261121130000_nombres_generos_y_abreviaturas_del_backoffice.sql), con el texto nuevo.

create function public.create_catalog_species(
  new_scientific_name text,
  new_genus_id uuid,
  new_type public.species_type,
  new_status public.species_status,
  new_characteristics text
)
returns public.species
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text;
  clean_characteristics text;
  created public.species;
begin
  perform private.require_catalog_admin();

  clean_name := private.clean_catalog_text(new_scientific_name);
  if clean_name is null then
    perform private.raise_catalog_error('22023', 'name_required', 'Escribe el nombre científico.');
  end if;
  if new_type is null then
    perform private.raise_catalog_error('22023', 'type_required', 'Elige si es una especie o un híbrido.');
  end if;
  if new_status is null then
    perform private.raise_catalog_error('22023', 'status_required', 'Elige el estado.');
  end if;
  if new_status = 'imported' then
    perform private.raise_catalog_error('22023', 'invalid_status',
      'Una especie dada de alta a mano no puede quedar como importada: elige validada u observada.');
  end if;
  clean_characteristics := private.clean_catalog_note(new_characteristics, 240,
    'characteristics_too_long', 'Las características pueden tener como mucho 240 caracteres.');
  perform from public.genera g where g.id = new_genus_id;
  if not found then
    perform private.raise_catalog_error('23503', 'genus_not_found', 'El género elegido ya no existe.');
  end if;
  perform private.check_species_name_free(clean_name, null);

  insert into public.species (scientific_name, genus_id, type, status, source, source_ref, characteristics)
  values (clean_name, new_genus_id, new_type, new_status, 'curated', null, clean_characteristics)
  returning * into created;
  return created;
end;
$$;

comment on function public.create_catalog_species(text, uuid, public.species_type, public.species_status, text) is
  'Backoffice: da de alta una especie o un híbrido (fuente curated, sin referencia) con sus características. Función de administrador.';

revoke all on function public.create_catalog_species(text, uuid, public.species_type, public.species_status, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_catalog_species(text, uuid, public.species_type, public.species_status, text)
  to authenticated;

create function public.update_catalog_species(
  target_species_id uuid,
  new_scientific_name text,
  new_genus_id uuid,
  new_type public.species_type,
  new_status public.species_status,
  new_characteristics text
)
returns public.species
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text;
  clean_characteristics text;
  current_name text;
  updated public.species;
begin
  perform private.require_catalog_admin();

  select s.scientific_name into current_name
    from public.species s where s.id = target_species_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'species_not_found', 'Esta especie ya no está en el catálogo.');
  end if;

  clean_name := private.clean_catalog_text(new_scientific_name);
  if clean_name is null then
    perform private.raise_catalog_error('22023', 'name_required', 'Escribe el nombre científico.');
  end if;
  if new_type is null then
    perform private.raise_catalog_error('22023', 'type_required', 'Elige si es una especie o un híbrido.');
  end if;
  if new_status is null then
    perform private.raise_catalog_error('22023', 'status_required', 'Elige el estado.');
  end if;
  clean_characteristics := private.clean_catalog_note(new_characteristics, 240,
    'characteristics_too_long', 'Las características pueden tener como mucho 240 caracteres.');
  perform from public.genera g where g.id = new_genus_id;
  if not found then
    perform private.raise_catalog_error('23503', 'genus_not_found', 'El género elegido ya no existe.');
  end if;
  if clean_name <> current_name then
    perform private.check_species_name_free(clean_name, target_species_id);
  end if;

  update public.species s
    set scientific_name = clean_name,
        genus_id = new_genus_id,
        type = new_type,
        status = new_status,
        characteristics = clean_characteristics
    where s.id = target_species_id
    returning * into updated;
  return updated;
end;
$$;

comment on function public.update_catalog_species(uuid, text, uuid, public.species_type, public.species_status, text) is
  'Backoffice: cambia el nombre, el género, el tipo, el estado y las características de una especie. Función de administrador.';

revoke all on function public.update_catalog_species(uuid, text, uuid, public.species_type, public.species_status, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_catalog_species(uuid, text, uuid, public.species_type, public.species_status, text)
  to authenticated;

create function public.create_catalog_genus(
  new_name text,
  new_is_quick_access boolean,
  new_details text
)
returns public.genera
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text;
  clean_details text;
  created public.genera;
begin
  perform private.require_catalog_admin();

  clean_name := private.clean_genus_name(new_name);
  if new_is_quick_access is null then
    perform private.raise_catalog_error('22023', 'quick_access_required', 'Indica si es de acceso rápido.');
  end if;
  clean_details := private.clean_catalog_note(new_details, 240,
    'details_too_long', 'El detalle del género puede tener como mucho 240 caracteres.');
  perform private.check_genus_name_free(clean_name, null);

  insert into public.genera (name, is_quick_access, details)
  values (clean_name, new_is_quick_access, clean_details)
  returning * into created;
  return created;
end;
$$;

comment on function public.create_catalog_genus(text, boolean, text) is
  'Backoffice: crea un género con su detalle. Función de administrador.';

revoke all on function public.create_catalog_genus(text, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_catalog_genus(text, boolean, text) to authenticated;

create function public.update_catalog_genus(
  target_genus_id uuid,
  new_name text,
  new_is_quick_access boolean,
  new_details text
)
returns public.genera
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_name text;
  clean_name text;
  clean_details text;
  updated public.genera;
begin
  perform private.require_catalog_admin();

  select g.name into current_name from public.genera g where g.id = target_genus_id for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'genus_not_found', 'Este género ya no está en el catálogo.');
  end if;
  clean_name := private.clean_genus_name(new_name);
  if new_is_quick_access is null then
    perform private.raise_catalog_error('22023', 'quick_access_required', 'Indica si es de acceso rápido.');
  end if;
  clean_details := private.clean_catalog_note(new_details, 240,
    'details_too_long', 'El detalle del género puede tener como mucho 240 caracteres.');
  if clean_name <> current_name then
    perform private.check_genus_name_free(clean_name, target_genus_id);
  end if;

  update public.genera g
    set name = clean_name,
        is_quick_access = new_is_quick_access,
        details = clean_details
    where g.id = target_genus_id
    returning * into updated;
  return updated;
end;
$$;

comment on function public.update_catalog_genus(uuid, text, boolean, text) is
  'Backoffice: renombra un género y cambia su marca de acceso rápido y su detalle. Función de administrador.';

revoke all on function public.update_catalog_genus(uuid, text, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_catalog_genus(uuid, text, boolean, text) to authenticated;

-- 4. Fusión con características ------------------------------------------------------------------
--
-- public.merge_species() de la migración 20261124110000_fotos_de_referencia.sql, igual salvo por
-- las características (ver «Fusión de especies» arriba): el paso 4 deja validada la conservada
-- si era importada y le pone las características de la absorbida si no tiene, en una sola
-- sentencia, y los detalles de la acción dicen si las heredó (characteristics_inherited). La
-- firma y el resultado no cambian.

create or replace function public.merge_species(merged_species_id uuid, kept_species_id uuid)
returns table (
  action_id uuid,
  plant_count bigint,
  moved_name_count integer,
  skipped_name_count integer,
  kept_validated boolean,
  remembered_keys jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  merged_id uuid;
  kept_id uuid;
  merged public.species;
  kept public.species;
  plan jsonb;
  keys jsonb;
  moving_plants bigint;
  new_action_id uuid;
  who text;
  merged_photo public.species_photos;
  kept_photo public.species_photos;
  photo_outcome text;
  moving_rejections integer;
  inherits_characteristics boolean;
begin
  perform private.require_catalog_admin();

  merged_id := merge_species.merged_species_id;
  kept_id := merge_species.kept_species_id;
  if merged_id = kept_id then
    perform private.raise_catalog_error('22023', 'same_species',
      'Elige dos especies distintas: una especie no se puede fusionar consigo misma.');
  end if;

  -- Las dos a la vez y en orden de id: dos fusiones que comparten una especie no se
  -- interbloquean (ver "Concurrencia" en la migración de la fusión).
  perform from public.species s
    where s.id in (merged_id, kept_id)
    order by s.id
    for update;

  select s.* into merged from public.species s where s.id = merged_id;
  if not found then
    perform private.raise_catalog_error('P0002', 'species_not_found',
      'La especie que se absorbe ya no está en el catálogo.',
      pg_catalog.jsonb_build_object('species_id', merged_id, 'species_role', 'merged'));
  end if;
  select s.* into kept from public.species s where s.id = kept_id;
  if not found then
    perform private.raise_catalog_error('P0002', 'species_not_found',
      'La especie que se conserva ya no está en el catálogo.',
      pg_catalog.jsonb_build_object('species_id', kept_id, 'species_role', 'kept'));
  end if;

  -- Lo que se va a hacer, calculado antes de escribir nada.
  inherits_characteristics := kept.characteristics is null and merged.characteristics is not null;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)), '[]'::jsonb) into plan
    from private.species_merge_plan(merged_id, kept_id) p;

  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('source', r.source, 'source_ref', r.source_ref, 'inherited', r.inherited)
           order by r.inherited, r.source, r.source_ref collate "C"), '[]'::jsonb)
    into keys
    from (
      select merged.source, merged.source_ref, false as inherited
        where merged.source_ref is not null
      union all
      select k.source, k.source_ref, true
        from public.species_merge_keys k
        where k.species_id = merged_id
    ) r;

  -- Las plantas que se mueven, bloqueadas: nadie las desenlaza entre la cuenta y el cambio, y
  -- nadie puede enlazar otra a la absorbida mientras está bloqueada.
  select pg_catalog.count(*) into moving_plants
    from (select from public.plants p where p.species_id = merged_id for update) locked;

  -- Fotos de referencia: las dos filas bloqueadas, y qué pasará con la de la absorbida.
  select p.* into merged_photo from public.species_photos p where p.species_id = merged_id for update;
  select p.* into kept_photo from public.species_photos p where p.species_id = kept_id for update;
  photo_outcome := case
    when merged_photo.id is null then null
    when kept_photo.id is null
         and not exists (
           select from public.species_photo_rejections r
           where r.species_id = kept_id
             and r.source = merged_photo.source
             and r.source_photo_id = merged_photo.source_photo_id
         ) then 'moved'
    else 'discarded'
  end;
  select pg_catalog.count(*)::integer into moving_rejections
    from public.species_photo_rejections r
    where r.species_id = merged_id
      and not exists (
        select from public.species_photo_rejections k
        where k.species_id = kept_id and k.source = r.source and k.source_photo_id = r.source_photo_id
      );

  -- 1. La acción, antes de escribir: lo que sigue queda bajo ella.
  new_action_id := private.log_catalog_action(
    'merge_species',
    pg_catalog.jsonb_build_object(
      'merged_species_id', merged.id,
      'merged_scientific_name', merged.scientific_name,
      'merged_source', merged.source,
      'merged_source_ref', merged.source_ref,
      'kept_species_id', kept.id,
      'kept_scientific_name', kept.scientific_name,
      'plant_count', moving_plants,
      'moved_names', (select coalesce(pg_catalog.jsonb_agg(e -> 'name'), '[]'::jsonb)
                        from pg_catalog.jsonb_array_elements(plan) e
                        where (e ->> 'moves')::boolean),
      'skipped_names', (select coalesce(pg_catalog.jsonb_agg(e -> 'name'), '[]'::jsonb)
                          from pg_catalog.jsonb_array_elements(plan) e
                          where not (e ->> 'moves')::boolean),
      'kept_validated', kept.status = 'imported',
      'characteristics_inherited', inherits_characteristics,
      'remembered_keys', keys,
      'reference_photo', pg_catalog.jsonb_build_object(
        'outcome', photo_outcome,
        'merged_source_photo_id', merged_photo.source_photo_id,
        'kept_source_photo_id', kept_photo.source_photo_id,
        'moved_rejection_count', moving_rejections
      )
    ),
    'species',
    kept.id
  );
  who := public.requesting_user_id();

  -- 2. Las plantas de todos los usuarios. sync_with_species les pone el género y el tipo de la
  --    conservada; entered_name no cambia.
  update public.plants p
    set species_id = kept_id
    where p.species_id = merged_id;

  -- 3. Los nombres que pasan: se mueve la fila (conserva id, tipo e idioma)...
  update public.species_names n
    set species_id = kept_id
    where n.species_id = merged_id
      and n.id in (
        select (e ->> 'name_id')::uuid
          from pg_catalog.jsonb_array_elements(plan) e
          where (e ->> 'moves')::boolean and e ->> 'name_id' is not null
      );

  -- ...y el nombre científico de la absorbida, como sinónimo, si no existía.
  insert into public.species_names (species_id, name, type, language)
  select kept_id, e ->> 'name', 'synonym', null
    from pg_catalog.jsonb_array_elements(plan) e
    where (e ->> 'moves')::boolean and e ->> 'origin' = 'scientific_name';

  -- 4. La conservada queda validada si era importada, y hereda las características de la
  --    absorbida si no tiene. Una sola sentencia: una sola edición en el historial.
  update public.species s
    set status = case when s.status = 'imported' then 'validated'::public.species_status else s.status end,
        characteristics = case when inherits_characteristics then merged.characteristics else s.characteristics end
    where s.id = kept_id
      and (s.status = 'imported' or inherits_characteristics);

  -- 5. Memoria: las claves heredadas pasan a la conservada (antes de borrar la absorbida, que
  --    se las llevaría en cascada) y se guarda la clave propia de la absorbida.
  update public.species_merge_keys k
    set species_id = kept_id
    where k.species_id = merged_id;

  if merged.source_ref is not null then
    insert into public.species_merge_keys
      (source, source_ref, species_id, merged_species_id, merged_scientific_name, merged_by, action_id)
    values
      (merged.source, merged.source_ref, kept_id, merged.id, merged.scientific_name, who, new_action_id)
    on conflict (source, source_ref) do update
      set species_id = excluded.species_id,
          merged_species_id = excluded.merged_species_id,
          merged_scientific_name = excluded.merged_scientific_name,
          merged_by = excluded.merged_by,
          merged_at = excluded.merged_at,
          action_id = excluded.action_id;
  end if;

  -- 6. Fotos de referencia: las retiradas de la absorbida pasan a la conservada (las que ya
  --    tenía se quedan y las repetidas se van en cascada con la absorbida) y, si toca, su foto.
  update public.species_photo_rejections r
    set species_id = kept_id
    where r.species_id = merged_id
      and not exists (
        select from public.species_photo_rejections k
        where k.species_id = kept_id and k.source = r.source and k.source_photo_id = r.source_photo_id
      );

  if photo_outcome = 'moved' then
    update public.species_photos p
      set species_id = kept_id
      where p.id = merged_photo.id;
  end if;

  -- 7. La absorbida, con los nombres que no pasaron (y su foto, si no pasó).
  delete from public.species s where s.id = merged_id;

  return query
  select
    new_action_id,
    moving_plants,
    (select pg_catalog.count(*)::integer from pg_catalog.jsonb_array_elements(plan) e
       where (e ->> 'moves')::boolean),
    (select pg_catalog.count(*)::integer from pg_catalog.jsonb_array_elements(plan) e
       where not (e ->> 'moves')::boolean),
    kept.status = 'imported',
    keys;
end;
$$;

comment on function public.merge_species(uuid, uuid) is
  'Backoffice: fusiona una especie en otra (plantas, nombres, memoria de su clave, foto de referencia, fotos retiradas y características si la conservada no tiene) y borra la absorbida, en una transacción. Función de administrador.';

revoke all on function public.merge_species(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.merge_species(uuid, uuid) to authenticated;
