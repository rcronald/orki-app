-- Colecciones públicas: perfil público, funciones de lectura y fotos (issue #371, parte de #370).
--
-- Hasta ahora todo era privado: anon no lee plants, plant_photos, plant_log_entries ni profiles,
-- y el bucket plant-photos es privado. Desde aquí, quien quiera puede hacer pública su colección
-- con un nombre y una dirección propios, y desactivarla cuando quiera. Decisiones del
-- responsable (#370, 3 de diciembre de 2026):
--   - La colección es privada hasta que su dueño la activa, y puede desactivarla. Al desactivar
--     deja de verse todo, fotos incluidas.
--   - La ve cualquiera, sin sesión.
--   - Se identifica con un nombre público y una dirección (slug) única; nunca con el correo ni
--     con el id de Clerk (user_id) en una respuesta pública.
--   - De cada planta se muestra todo: identificador, nombres, especie, tipo, color de la flor,
--     apodo, fecha de adquisición, notas, ubicación, origen, todas sus fotos y su bitácora.
--
-- Qué hace esta migración:
--   1. profiles gana public_name, public_slug y public_since (nula = privada), con sus
--      restricciones, un disparador que limpia los textos y fija la fecha, y los permisos por
--      columna para que el dueño las escriba.
--   2. Funciones de solo lectura para anon y authenticated: list_public_collectors(),
--      get_public_collector(), list_public_collection() y get_public_plant(); y, solo para
--      authenticated, check_collection_slug() para saber si una dirección está libre.
--   3. is_public_plant_photo() y las políticas de lectura de storage.objects para las fotos de
--      las colecciones públicas. El bucket sigue privado.
--
-- Activar y desactivar: update directo de profiles --------------------------------------------
--
-- La app activa la colección con un update de su fila de profiles (public_name, public_slug y
-- public_since con cualquier valor no nulo) y la desactiva poniendo public_since a null. No hay
-- función de escritura, por qué:
--   - La fila ya es solo del dueño por RLS ("Cada usuario actualiza su perfil") y todas las
--     reglas viven en la base: formato, longitud, palabras reservadas y unicidad son
--     restricciones de la tabla, y public_since no se puede inventar (el disparador la fija a
--     now() al activar y la conserva después). Un update directo no puede saltarse nada.
--   - Una función de escritura security definer tendría que llevar el guardián de administrador
--     (patrón de tests/seguridad_general.sql) o ser una excepción nueva a esa regla; una
--     security invoker necesitaría los mismos permisos por columna que el update directo, sin
--     ganar nada.
--   - Los errores llegan con su código y el nombre de la restricción (23505 en
--     profiles_public_slug_key si la dirección está ocupada; 23514 en la restricción concreta
--     si el formato no vale), que es lo que la app traduce en el resto de formularios.
-- Al desactivar se conservan el nombre y la dirección (volver a activar es un clic) y la
-- dirección sigue reservada para su dueño. Para soltarla, el dueño la pone a null (con la
-- colección desactivada) o elimina su cuenta.
--
-- Qué plantas se ven ------------------------------------------------------------------------
--
-- Las activas (status = 'active'): las que el dueño ve en «Mi colección» al entrar (el filtro
-- de estado empieza en «activa», DEFAULT_FILTERS en apps/web/src/collection/filters.ts) y las
-- que cuentan en sus totales (plantsByStatus). Las perdidas o regaladas ya no están en la
-- colección: no se listan, su ficha no existe para el público y sus fotos no se pueden leer.
-- Las plantas con nombre por validar se muestran con el nombre que escribió el dueño
-- (display_name = el nombre científico de la especie si la tiene enlazada y, si no,
-- entered_name, como toCollectionPlant() en la app).
--
-- Seguridad de las funciones de lectura ------------------------------------------------------
--
-- Siguen el patrón del catálogo público (20261122150000_catalogo_publico.sql): security
-- definer (anon no lee las tablas), search_path vacío, language sql con cuerpo estándar
-- (begin atomic) para que Postgres registre en pg_depend lo que usan, y stable. La prueba de
-- tests/seguridad_general.sql las trata como un grupo propio, «lectura pública de
-- colecciones», que puede depender además de profiles, plants, plant_photos y
-- plant_log_entries (el catálogo sigue sin poder leerlas). Todas filtran por
-- public_since is not null y ninguna devuelve user_id ni profiles.id: el dueño se identifica
-- solo por su nombre público y su dirección. Una dirección que no existe y una de una
-- colección privada dan exactamente lo mismo: ninguna fila.

-- 1. Perfil público ---------------------------------------------------------------------------

alter table public.profiles
  add column public_name text,
  add column public_slug text,
  add column public_since timestamptz;

comment on column public.profiles.public_name is
  'Nombre público del coleccionista, elegido por él (2 a 40 caracteres). Solo se muestra si la colección es pública.';
comment on column public.profiles.public_slug is
  'Dirección de la colección pública (/coleccionistas/<public_slug>): única, minúsculas, letras, números y guiones, de 3 a 30 caracteres, sin palabras reservadas.';
comment on column public.profiles.public_since is
  'Desde cuándo la colección es pública; null = privada. La fija la base (now()) al activar.';

-- La dirección: qué falla de ella, o null si vale (también si es null). Una sola fuente para las
-- restricciones de la tabla y para check_collection_slug():
--   - 'invalid': no son de 3 a 30 caracteres de a-z, 0-9 y guiones, sin guion al principio ni al
--     final ni dos seguidos. Solo ASCII, para que la dirección se escriba y se comparta sin
--     codificar.
--   - 'reserved': una palabra reservada. Las rutas de la app y las que puede necesitar
--     (/coleccionistas/nueva...), los nombres de la app y los que se presten a suplantar a
--     quien la administra.
-- immutable y security invoker: no lee ninguna tabla. Las restricciones de la tabla la llaman
-- con los permisos de quien escribe, así que authenticated y service_role la ejecutan; anon no
-- escribe profiles y no la necesita.
create function public.collection_slug_problem(slug text)
returns text
language sql
immutable
parallel safe
security invoker
set search_path = ''
begin atomic
  select case
    when collection_slug_problem.slug is null then null
    when pg_catalog.char_length(collection_slug_problem.slug) not between 3 and 30
      or collection_slug_problem.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then 'invalid'
    when collection_slug_problem.slug = any (array[
      'acerca', 'admin', 'administracion', 'administrador', 'administradora', 'api', 'app', 'ayuda',
      'buscar', 'busqueda', 'catalogo', 'coleccion', 'colecciones', 'coleccionista',
      'coleccionistas', 'configuracion', 'contacto', 'creditos', 'cuenta', 'diagnostico', 'editar',
      'equipo', 'inicio', 'iniciar-sesion', 'login', 'logout', 'moderacion', 'moderador', 'muestra',
      'nueva', 'nuevo', 'null', 'oficial', 'orki', 'orqui', 'orqui-app', 'orquiapp', 'pagina',
      'perfil', 'privacidad', 'registro', 'root', 'salir', 'sistema', 'soporte', 'staff',
      'terminos', 'undefined', 'usuario', 'usuarios', 'www', 'ya-la-tengo'
    ]::text[]) then 'reserved'
  end;
end;

comment on function public.collection_slug_problem(text) is
  'Qué falla de una dirección de colección pública: invalid (formato o longitud), reserved (palabra reservada) o null si vale.';

revoke all on function public.collection_slug_problem(text) from public, anon, authenticated, service_role;
grant execute on function public.collection_slug_problem(text) to authenticated, service_role;

alter table public.profiles
  -- 2 a 40 caracteres, sin espacios al principio ni al final ni dos seguidos (el disparador
  -- los limpia antes), sin caracteres de control ni invisibles (de ancho cero, de dirección del
  -- texto, guion blando), con al menos una letra o un número.
  add constraint profiles_public_name_valid check (
    public_name is null or (
      pg_catalog.char_length(public_name) between 2 and 40
      and public_name !~ '^\s|\s$|\s\s'
      and public_name !~ '[[:cntrl:]­​-‏‪-‮⁠-⁤﻿]'
      and public_name ~ '[[:alnum:]]'
    )
  ),
  add constraint profiles_public_slug_format check (
    public.collection_slug_problem(public_slug) is distinct from 'invalid'
  ),
  add constraint profiles_public_slug_not_reserved check (
    public.collection_slug_problem(public_slug) is distinct from 'reserved'
  ),
  add constraint profiles_public_slug_key unique (public_slug),
  -- No se publica sin nombre ni dirección.
  add constraint profiles_public_requires_name_and_slug check (
    public_since is null or (public_name is not null and public_slug is not null)
  );

-- Limpia los textos y fija la fecha de publicación, en el alta y en cada cambio:
--   - public_name: sin espacios sobrantes (como private.clean_catalog_text, escrito aquí porque
--     el disparador corre con los permisos de quien escribe, que no usa el esquema private);
--     vacío pasa a null.
--   - public_slug: en minúsculas y sin espacios alrededor; vacío pasa a null.
--   - public_since: un valor no nulo significa «pública». Al pasar de privada a pública toma
--     now(); mientras sigue pública conserva la fecha que tenía, venga lo que venga; null la
--     desactiva. Así nadie puede adelantar ni cambiar la fecha.
create function private.clean_public_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.public_name := nullif(pg_catalog.btrim(pg_catalog.regexp_replace(new.public_name, '\s+', ' ', 'g')), '');
  new.public_slug := nullif(pg_catalog.lower(pg_catalog.btrim(new.public_slug)), '');
  if new.public_since is not null then
    if tg_op = 'INSERT' or old.public_since is null then
      new.public_since := pg_catalog.now();
    else
      new.public_since := old.public_since;
    end if;
  end if;
  return new;
end;
$$;

comment on function private.clean_public_profile() is
  'Disparador de profiles: limpia el nombre y la dirección públicos y fija public_since al activar la colección.';

revoke all on function private.clean_public_profile() from public;

create trigger clean_public_profile
  before insert or update on public.profiles
  for each row execute function private.clean_public_profile();

-- Permisos por columna. Hasta ahora authenticated tenía insert y update sobre toda la tabla
-- (20261120180000_politicas_de_perfiles_y_plantas.sql). Pasan a ser por columna, como en plants:
--   - insert: id (la app crea su perfil con upsert de {id} y "on conflict do nothing"; no
--     necesita update), el idioma y las tres columnas públicas;
--   - update: el idioma y las tres columnas públicas. Ni id ni las fechas, que pone la base.
-- La app desplegada solo hace ese upsert y el borrado del perfil: sigue funcionando.
revoke insert, update on table public.profiles from authenticated;
grant insert (id, preferred_language, public_name, public_slug, public_since)
  on table public.profiles to authenticated;
grant update (preferred_language, public_name, public_slug, public_since)
  on table public.profiles to authenticated;

-- 2. Lectura pública --------------------------------------------------------------------------
--
-- Paginación y topes, como el catálogo público (fuera de rango no hay error: se acota):
--   - Coleccionistas: 24 por página por defecto y 100 como máximo.
--   - Plantas de una colección: 48 por página por defecto y 100 como máximo.
--   - Nulo, cero o negativo: el valor por defecto. Página desde 1; más allá de la última
--     devuelve la última; current_page dice cuál es.
--   - Ficha: todas las fotos (son 6 como máximo) y los 100 registros de bitácora más recientes,
--     con el total.

-- Coleccionistas con la colección pública y al menos una planta activa (una colección vacía no
-- tiene nada que enseñar en el listado; se sigue viendo por su dirección). Orden: el nombre
-- normalizado (sin tildes ni mayúsculas) con intercalación "C" y, a igualdad, la dirección.
-- sample_thumbnail_path: la miniatura de la foto principal de su planta activa con foto más
-- reciente (null si ninguna tiene foto), una ruta del bucket plant-photos que las políticas de
-- abajo dejan leer.
create function public.list_public_collectors(page_size integer default 24, page_number integer default 1)
returns table (
  display_name text,
  slug text,
  plant_count bigint,
  sample_thumbnail_path text,
  total_count bigint,
  current_page integer
)
language sql
stable
security definer
set search_path = ''
rows 24
begin atomic
  with listed as (
    select pr.id, pr.public_name, pr.public_slug, c.plant_count,
      public.normalize_search_text(pr.public_name) collate "C" as sort_name
    from public.profiles pr
    cross join lateral (
      select pg_catalog.count(*) as plant_count
      from public.plants p
      where p.user_id = pr.id and p.status = 'active'
    ) c
    where pr.public_since is not null
      and c.plant_count > 0
  ),
  paging as materialized (
    select t.total, z.size,
      least(
        greatest(coalesce(list_public_collectors.page_number, 1), 1),
        (t.total - 1) / z.size + 1
      )::integer as page
    from (select pg_catalog.count(*) as total from listed) t
    cross join (
      select case
        when list_public_collectors.page_size is null or list_public_collectors.page_size <= 0 then 24
        else least(list_public_collectors.page_size, 100)
      end as size
    ) z
    where t.total > 0
  )
  select
    l.public_name,
    l.public_slug,
    l.plant_count,
    (select ph.thumbnail_path
       from public.plants p
       join public.plant_photos ph on ph.plant_id = p.id
       where p.user_id = l.id and p.status = 'active'
       order by p.created_at desc, p.id desc, ph.position
       limit 1),
    pg.total,
    pg.page
  from paging pg
  cross join lateral (
    select x.id, x.public_name, x.public_slug, x.plant_count, x.sort_name
    from listed x
    order by x.sort_name, x.public_slug
    offset (pg.page - 1) * pg.size
    limit pg.size
  ) l
  order by l.sort_name, l.public_slug;
end;

comment on function public.list_public_collectors(integer, integer) is
  'Colecciones públicas: los coleccionistas con la colección pública y alguna planta activa (nombre, dirección, número de plantas y una miniatura de muestra), en orden alfabético, paginados (24 por página, 100 como máximo) y con el total. La pueden llamar anon y authenticated.';

revoke all on function public.list_public_collectors(integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_public_collectors(integer, integer) to anon, authenticated;

-- Cabecera de una colección: una fila, o ninguna si la dirección no existe o la colección es
-- privada (sin distinguir los dos casos). La dirección se compara en minúsculas y sin espacios
-- alrededor, como la guarda el disparador. Una colección pública sin plantas activas sí tiene
-- fila (plant_count = 0).
create function public.get_public_collector(target_slug text)
returns table (
  display_name text,
  slug text,
  plant_count bigint
)
language sql
stable
security definer
set search_path = ''
rows 1
begin atomic
  select
    pr.public_name,
    pr.public_slug,
    (select pg_catalog.count(*) from public.plants p where p.user_id = pr.id and p.status = 'active')
  from public.profiles pr
  where pr.public_slug = pg_catalog.lower(pg_catalog.btrim(get_public_collector.target_slug))
    and pr.public_since is not null;
end;

comment on function public.get_public_collector(text) is
  'Colecciones públicas: nombre, dirección y número de plantas activas de una colección pública. Ninguna fila si no existe o es privada. La pueden llamar anon y authenticated.';

revoke all on function public.get_public_collector(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_collector(text) to anon, authenticated;

-- Plantas de una colección pública, con los datos de la tarjeta: las más recientes primero (el
-- orden por defecto de «Mi colección»: fecha de alta y, a igualdad, id). Ninguna fila si la
-- dirección no existe, la colección es privada o no tiene plantas activas. La foto principal es
-- la de position más baja de plant_photos (photo_path, thumbnail_path y main_photo_in_bloom
-- null si no tiene). Las páginas se leen del índice plants_active_user_id_created_at_idx.
create function public.list_public_collection(
  target_slug text,
  page_size integer default 48,
  page_number integer default 1
)
returns table (
  id uuid,
  code text,
  display_name text,
  entered_name text,
  species_id uuid,
  scientific_name text,
  genus_id uuid,
  genus_name text,
  type public.plant_type,
  validation public.plant_validation,
  acquired_on date,
  origin text,
  location text,
  nickname text,
  notes text,
  flower_color public.flower_color,
  flower_secondary_color public.flower_color,
  flower_lip_color public.flower_color,
  flower_pattern text,
  flower_color_detail text,
  photo_path text,
  thumbnail_path text,
  main_photo_in_bloom boolean,
  photo_count bigint,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint,
  current_page integer
)
language sql
stable
security definer
set search_path = ''
rows 48
begin atomic
  with collector as materialized (
    select pr.id
    from public.profiles pr
    where pr.public_slug = pg_catalog.lower(pg_catalog.btrim(list_public_collection.target_slug))
      and pr.public_since is not null
  ),
  paging as materialized (
    select o.id as owner_id, t.total, z.size,
      least(
        greatest(coalesce(list_public_collection.page_number, 1), 1),
        (t.total - 1) / z.size + 1
      )::integer as page
    from collector o
    cross join lateral (
      select pg_catalog.count(*) as total
      from public.plants p
      where p.user_id = o.id and p.status = 'active'
    ) t
    cross join (
      select case
        when list_public_collection.page_size is null or list_public_collection.page_size <= 0 then 48
        else least(list_public_collection.page_size, 100)
      end as size
    ) z
    where t.total > 0
  )
  select
    x.id,
    x.code,
    coalesce(s.scientific_name, x.entered_name),
    x.entered_name,
    s.id,
    s.scientific_name,
    g.id,
    g.name,
    x.type,
    x.validation,
    x.acquired_on,
    x.origin,
    x.location,
    x.nickname,
    x.notes,
    x.flower_color,
    x.flower_secondary_color,
    x.flower_lip_color,
    x.flower_pattern,
    x.flower_color_detail,
    mp.photo_path,
    mp.thumbnail_path,
    mp.in_bloom,
    (select pg_catalog.count(*) from public.plant_photos ph where ph.plant_id = x.id),
    x.created_at,
    x.updated_at,
    pg.total,
    pg.page
  from paging pg
  cross join lateral (
    select p.id, p.code, p.entered_name, p.species_id, p.genus_id, p.type, p.validation,
      p.acquired_on, p.origin, p.location, p.nickname, p.notes, p.flower_color,
      p.flower_secondary_color, p.flower_lip_color, p.flower_pattern, p.flower_color_detail,
      p.created_at, p.updated_at
    from public.plants p
    where p.user_id = pg.owner_id and p.status = 'active'
    order by p.created_at desc, p.id desc
    offset (pg.page - 1) * pg.size
    limit pg.size
  ) x
  join public.genera g on g.id = x.genus_id
  left join public.species s on s.id = x.species_id
  left join lateral (
    select ph.photo_path, ph.thumbnail_path, ph.in_bloom
    from public.plant_photos ph
    where ph.plant_id = x.id
    order by ph.position
    limit 1
  ) mp on true
  order by x.created_at desc, x.id desc;
end;

comment on function public.list_public_collection(text, integer, integer) is
  'Colecciones públicas: las plantas activas de una colección pública con los datos de la tarjeta, de la más reciente a la más antigua, paginadas (48 por página, 100 como máximo) y con el total. Ninguna fila si la colección no existe, es privada o está vacía. La pueden llamar anon y authenticated.';

revoke all on function public.list_public_collection(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_public_collection(text, integer, integer) to anon, authenticated;

-- Ficha de un ejemplar: una fila, o ninguna si la colección no existe o es privada, la planta
-- no es de ese coleccionista o no está activa (sin distinguir los casos).
--   - photos: arreglo de {photo_path, thumbnail_path, in_bloom, taken_at, note, position}, por
--     position (la primera es la principal).
--   - log_entries: arreglo de {id, type, title, description, photo_path, thumbnail_path,
--     in_bloom, created_at}, del más reciente al más antiguo, hasta 100; log_entry_count, el
--     total.
--   - species_characteristics y genus_details: los textos del catálogo (#356).
create function public.get_public_plant(target_slug text, target_plant_id uuid)
returns table (
  id uuid,
  code text,
  display_name text,
  entered_name text,
  species_id uuid,
  scientific_name text,
  species_characteristics text,
  genus_id uuid,
  genus_name text,
  genus_details text,
  type public.plant_type,
  validation public.plant_validation,
  acquired_on date,
  origin text,
  location text,
  nickname text,
  notes text,
  flower_color public.flower_color,
  flower_secondary_color public.flower_color,
  flower_lip_color public.flower_color,
  flower_pattern text,
  flower_color_detail text,
  created_at timestamptz,
  updated_at timestamptz,
  photos jsonb,
  log_entries jsonb,
  log_entry_count bigint,
  collector_name text,
  collector_slug text
)
language sql
stable
security definer
set search_path = ''
rows 1
begin atomic
  select
    p.id,
    p.code,
    coalesce(s.scientific_name, p.entered_name),
    p.entered_name,
    s.id,
    s.scientific_name,
    s.characteristics,
    g.id,
    g.name,
    g.details,
    p.type,
    p.validation,
    p.acquired_on,
    p.origin,
    p.location,
    p.nickname,
    p.notes,
    p.flower_color,
    p.flower_secondary_color,
    p.flower_lip_color,
    p.flower_pattern,
    p.flower_color_detail,
    p.created_at,
    p.updated_at,
    coalesce(
      (select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'photo_path', ph.photo_path,
                  'thumbnail_path', ph.thumbnail_path,
                  'in_bloom', ph.in_bloom,
                  'taken_at', ph.taken_at,
                  'note', ph.note,
                  'position', ph.position)
                order by ph.position)
         from public.plant_photos ph
         where ph.plant_id = p.id),
      '[]'::jsonb
    ),
    coalesce(
      (select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', e.id,
                  'type', e.type,
                  'title', e.title,
                  'description', e.description,
                  'photo_path', e.photo_path,
                  'thumbnail_path', e.thumbnail_path,
                  'in_bloom', e.in_bloom,
                  'created_at', e.created_at)
                order by e.created_at desc, e.id desc)
         from (
           select le.id, le.type, le.title, le.description, le.photo_path, le.thumbnail_path,
             le.in_bloom, le.created_at
           from public.plant_log_entries le
           where le.plant_id = p.id
           order by le.created_at desc, le.id desc
           limit 100
         ) e),
      '[]'::jsonb
    ),
    (select pg_catalog.count(*) from public.plant_log_entries le where le.plant_id = p.id),
    pr.public_name,
    pr.public_slug
  from public.profiles pr
  join public.plants p on p.user_id = pr.id
  join public.genera g on g.id = p.genus_id
  left join public.species s on s.id = p.species_id
  where pr.public_slug = pg_catalog.lower(pg_catalog.btrim(get_public_plant.target_slug))
    and pr.public_since is not null
    and p.id = get_public_plant.target_plant_id
    and p.status = 'active';
end;

comment on function public.get_public_plant(text, uuid) is
  'Colecciones públicas: ficha de una planta activa de una colección pública, con todas sus fotos y sus 100 registros de bitácora más recientes. Ninguna fila si la colección no existe, es privada o la planta no es suya o no está activa. La pueden llamar anon y authenticated.';

revoke all on function public.get_public_plant(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_plant(text, uuid) to anon, authenticated;

-- ¿Está libre una dirección? Para el formulario de la cuenta, antes de guardar. Devuelve:
--   - 'invalid' o 'reserved': no se puede usar (collection_slug_problem);
--   - 'own': es la de quien pregunta (activa o no);
--   - 'taken': la tiene otra persona, con la colección pública o no; no dice quién;
--   - 'available': libre.
-- Normaliza como el disparador (minúsculas, sin espacios alrededor). Es una ayuda: lo que manda
-- es la restricción profiles_public_slug_key al guardar (dos personas pueden ver «available» a
-- la vez y solo la primera la consigue). Solo authenticated: sin sesión no hay dirección que
-- elegir.
create function public.check_collection_slug(candidate text)
returns text
language sql
stable
security definer
set search_path = ''
begin atomic
  select case
    when c.slug is null or public.collection_slug_problem(c.slug) = 'invalid' then 'invalid'
    when public.collection_slug_problem(c.slug) = 'reserved' then 'reserved'
    when o.id is null then 'available'
    when o.id = public.requesting_user_id() then 'own'
    else 'taken'
  end
  from (select nullif(pg_catalog.lower(pg_catalog.btrim(check_collection_slug.candidate)), '') as slug) c
  left join public.profiles o on o.public_slug = c.slug;
end;

comment on function public.check_collection_slug(text) is
  'Colecciones públicas: si una dirección está libre (available), es de quien pregunta (own), la tiene otra persona (taken, sin decir quién), es reservada (reserved) o no vale (invalid). Solo authenticated.';

revoke all on function public.check_collection_slug(text)
  from public, anon, authenticated, service_role;
grant execute on function public.check_collection_slug(text) to authenticated;

-- 3. Fotos ------------------------------------------------------------------------------------
--
-- ¿Es la ruta una foto que el público puede ver? Verdadero si:
--   - el primer segmento es un usuario con la colección pública;
--   - el segundo es una planta suya y activa;
--   - y la ruta es exactamente la foto o la miniatura de una de sus filas de plant_photos o de
--     su bitácora (plant_log_entries). No basta con estar en la carpeta: los restos de subidas
--     anteriores, una subida a medias o una foto ya retirada no se pueden leer ni listar.
-- No devuelve ningún dato: solo verdadero o falso para una ruta concreta, y quien la conoce
-- completa (con la versión aleatoria del nombre) ya la ha recibido de las funciones de arriba.
--
-- Rendimiento: se evalúa por cada objeto que mira una consulta de Storage (una al firmar o
-- descargar un archivo; uno por objeto de la carpeta al listar). Cada llamada son búsquedas por
-- índice: profiles_pkey, plants_pkey, plant_photos_plant_id_position_key (6 filas como mucho) y
-- plant_log_entries_plant_id_created_at_idx (los registros de una planta). No hace falta un
-- índice nuevo. Un segundo segmento que no es un uuid da falso sin intentar convertirlo.
create function public.is_public_plant_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
begin atomic
  select exists (
    select
    from public.profiles pr
    join public.plants p on p.user_id = pr.id
    where pr.id = pg_catalog.split_part(is_public_plant_photo.object_name, '/', 1)
      and pr.public_since is not null
      and p.id = case
        when pg_catalog.split_part(is_public_plant_photo.object_name, '/', 2)
          ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then pg_catalog.split_part(is_public_plant_photo.object_name, '/', 2)::uuid
      end
      and p.status = 'active'
      and (
        exists (
          select from public.plant_photos ph
          where ph.plant_id = p.id
            and (ph.photo_path = is_public_plant_photo.object_name
                 or ph.thumbnail_path = is_public_plant_photo.object_name)
        )
        or exists (
          select from public.plant_log_entries le
          where le.plant_id = p.id
            and (le.photo_path = is_public_plant_photo.object_name
                 or le.thumbnail_path = is_public_plant_photo.object_name)
        )
      )
  );
end;

comment on function public.is_public_plant_photo(text) is
  'Colecciones públicas: si la ruta del bucket plant-photos es una foto (de la galería o de la bitácora) de una planta activa de una colección pública. La usan las políticas de lectura de storage.objects.';

revoke all on function public.is_public_plant_photo(text)
  from public, anon, authenticated, service_role;
grant execute on function public.is_public_plant_photo(text) to anon, authenticated;

-- Políticas de lectura de storage.objects (bucket plant-photos):
--   - authenticated: la política de select que ya tenía (su carpeta y, para el administrador,
--     las fotos de plantas por validar) gana las fotos públicas. Se borra y se crea de nuevo
--     con otro nombre en lugar de añadir otra, para no tener dos políticas permisivas para el
--     mismo rol y la misma orden. Borrar y crear (y no "alter policy ... rename") porque
--     storage.objects es de supabase_storage_admin y postgres solo puede tocar sus políticas
--     por supautils.policy_grants, que con seguridad cubre crear y borrar; va en la misma
--     transacción, así que no hay un momento sin política.
--   - anon: una política nueva, solo de select y solo para las fotos públicas. Es aparte porque
--     la de authenticated llama a is_pending_plant_photo(), que anon no puede ejecutar (Postgres
--     comprueba el permiso al preparar la expresión aunque el case no llegue a llamarla).
-- Al desactivar la colección, is_public_plant_photo() da falso y ninguna de las dos deja leer
-- nada más que al dueño. Las de insert, update y delete no cambian: siguen siendo solo del
-- dueño, y anon no tiene ninguna.

drop policy plant_photos_select_own_or_pending_for_admin
  on storage.objects;

create policy plant_photos_select_own_public_or_pending_for_admin
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'plant-photos'
    and (
      (storage.foldername(name))[1] = (select public.requesting_user_id())
      or public.is_public_plant_photo(name)
      or case
        when (select public.is_catalog_admin()) then public.is_pending_plant_photo(name)
        else false
      end
    )
  );

create policy plant_photos_select_public
  on storage.objects
  for select
  to anon
  using (
    bucket_id = 'plant-photos'
    and public.is_public_plant_photo(name)
  );

-- Índice para leer las plantas activas de un usuario en el orden de la colección pública
-- (list_public_collection, la muestra de list_public_collectors): sin él, cada página ordena en
-- memoria todas las plantas activas del dueño. Parcial: solo las activas, que son las públicas.
create index plants_active_user_id_created_at_idx
  on public.plants (user_id, created_at desc, id desc)
  where status = 'active';
