-- Moderación de las colecciones públicas: bloqueo de colección y de planta, lista de palabras no
-- permitidas y registro (issue #377, parte de #376).
--
-- Hasta aquí, una colección pública (#370, migración 20261203100000_colecciones_publicas.sql)
-- solo se podía retirar por SQL, y su dueño podía volver a activarla. Decisiones del responsable
-- (#376, 4 de diciembre de 2026):
--   - El administrador puede retirar la colección entera u ocultar una planta concreta de lo
--     público, siempre con un motivo, y queda registrado (quién, cuándo, sobre qué y por qué).
--   - Retirar: deja de ser pública de inmediato (páginas y fotos) y queda bloqueada; el dueño no
--     puede reactivarla hasta que el administrador la libere. Al liberar sigue privada hasta que
--     el dueño la active.
--   - Ocultar una planta: no aparece en la colección pública, su ficha no devuelve filas y sus
--     fotos no se leen sin ser el dueño; el resto de la colección sigue visible. El dueño la sigue
--     viendo y editando, y no puede volver a mostrarla.
--   - El administrador puede obligar a cambiar el nombre o la dirección: la colección deja de ser
--     pública y la dirección queda libre.
--   - El dueño ve el motivo dentro de la app (sin correo). Sin botón de denuncia.
--   - El nombre público y la dirección pasan por una lista de palabras no permitidas, que vive en
--     una tabla que el administrador amplía y reduce. No se aplica a notas, apodos ni bitácora.
--
-- Qué hace esta migración:
--   1. profiles gana el bloqueo (public_blocked_at, public_blocked_reason) y el aviso de cambio
--      obligado (public_rename_field, public_rename_reason, public_rename_requested_at); plants,
--      la ocultación (public_hidden_at, public_hidden_reason). Nadie las escribe por la API más
--      que las funciones de administrador: authenticated tiene permisos por columna en las dos
--      tablas y estas no se le conceden. Las lee el dueño, que ya lee su fila (RLS).
--   2. La restricción profiles_public_not_blocked impide activar una colección bloqueada.
--   3. blocked_words (la lista) y collection_moderation_log (el registro).
--   4. El disparador moderate_public_profile comprueba el nombre y la dirección contra la lista
--      y quita el aviso de cambio obligado al volver a activar.
--   5. Las funciones de lectura pública, la miniatura de muestra, los recuentos e
--      is_public_plant_photo() dejan fuera las plantas ocultadas (create or replace, misma firma
--      y misma forma del resultado); check_collection_slug() gana el valor not_allowed, y
--      check_public_name() dice si un nombre pasa la lista.
--   6. Funciones de administrador: listar y buscar colecciones, ver sus plantas, retirar y
--      liberar, ocultar y liberar una planta, obligar a cambiar nombre o dirección, el historial
--      y la gestión de la lista.
--   7. is_moderated_plant_photo() y la política de lectura de storage.objects de authenticated,
--      para que el administrador vea las fotos de lo que retiró u ocultó.
--
-- Compatibilidad con la app desplegada:
--   - Columnas nuevas que admiten nulos; las consultas de la app nombran sus columnas.
--   - Las funciones públicas no cambian de firma ni de columnas; solo dejan de devolver lo
--     ocultado.
--   - check_collection_slug() puede devolver not_allowed, que la app desplegada no conoce: su
--     isAvailability() lo trata como invalid (apps/web/src/account/public-collection.ts), así que
--     muestra «no vale» y no deja guardar. Es lo correcto hasta que llegue el #379.
--   - Guardar con una palabra no permitida o activar una colección bloqueada da 23514 con el
--     nombre de una restricción que la app desplegada no conoce (profiles_public_name_allowed,
--     profiles_public_slug_allowed, profiles_public_not_blocked): la traduce como fallo genérico.
--   - Los nombres y las direcciones que ya existen no se comprueban al aplicar la migración: el
--     disparador solo mira lo que se escribe a partir de ahora (ver 4).

-- 1. Columnas de moderación -------------------------------------------------------------------

alter table public.profiles
  add column public_blocked_at timestamptz,
  add column public_blocked_reason text,
  add column public_rename_field text,
  add column public_rename_reason text,
  add column public_rename_requested_at timestamptz;

comment on column public.profiles.public_blocked_at is
  'Moderación: desde cuándo la colección está retirada por un administrador; null = no lo está. Mientras no sea null, public_since tiene que ser null (profiles_public_not_blocked). Solo la escriben las funciones de administrador.';
comment on column public.profiles.public_blocked_reason is
  'Moderación: el motivo de la retirada, para que lo lea el dueño. Solo la escriben las funciones de administrador.';
comment on column public.profiles.public_rename_field is
  'Moderación: qué tuvo que cambiar el dueño por orden de un administrador (name, slug o both); null = nada. Se borra sola al volver a activar la colección.';
comment on column public.profiles.public_rename_reason is
  'Moderación: el motivo del cambio obligado de nombre o dirección, para que lo lea el dueño.';
comment on column public.profiles.public_rename_requested_at is
  'Moderación: cuándo pidió un administrador cambiar el nombre o la dirección.';

alter table public.profiles
  add constraint profiles_public_blocked_shape check (
    (public_blocked_at is null) = (public_blocked_reason is null)
  ),
  add constraint profiles_public_rename_shape check (
    (public_rename_field is null) = (public_rename_reason is null)
    and (public_rename_field is null) = (public_rename_requested_at is null)
    and (public_rename_field is null or public_rename_field in ('name', 'slug', 'both'))
  ),
  -- La que ve el dueño si intenta activar una colección retirada.
  add constraint profiles_public_not_blocked check (
    public_blocked_at is null or public_since is null
  );

alter table public.plants
  add column public_hidden_at timestamptz,
  add column public_hidden_reason text;

comment on column public.plants.public_hidden_at is
  'Moderación: desde cuándo un administrador ocultó la planta de la colección pública; null = no lo está. El dueño la sigue viendo y editando. Solo la escriben las funciones de administrador.';
comment on column public.plants.public_hidden_reason is
  'Moderación: el motivo de la ocultación, para que lo lea el dueño.';

alter table public.plants
  add constraint plants_public_hidden_shape check (
    (public_hidden_at is null) = (public_hidden_reason is null)
  );

-- Permisos: authenticated tiene insert y update por columna en profiles (#371) y en plants
-- (#64), así que las columnas nuevas nacen sin permiso de escritura para el dueño: no puede
-- quitarse un bloqueo ni mostrar una planta ocultada. Sí las lee (select de la tabla, limitado
-- por RLS a su fila): así sabe que su colección está retirada o una planta ocultada, y por qué
-- (#379). Una función de lectura para el dueño no aportaría nada: RLS ya le da su fila y solo
-- su fila, y el motivo está escrito para él. Lo que no ve es quién lo hizo: eso queda en el
-- registro, que solo leen los administradores.

-- 2. Lista de palabras no permitidas y registro -------------------------------------------------

-- La lista. Cada palabra se guarda en su forma normalizada (ver 3): solo letras de la a a la z y
-- la ñ, de 3 a 40, sin tildes ni mayúsculas ni separadores ("hijo de puta" se guarda
-- "hijodeputa"). whole_word dice cómo se busca:
--   - true (palabra completa): solo si es una palabra entera del texto, para las que aparecen
--     dentro de palabras inocentes (puta en «computadora», culo en «película», ass en «class»);
--   - false (en cualquier parte): también dentro de otra palabra, para las que no aparecen en
--     ninguna inocente (mierda, fuck).
create table public.blocked_words (
  word text primary key,
  whole_word boolean not null default true,
  created_at timestamptz not null default now(),
  -- Id de Clerk del administrador que la añadió, o null si viene de una migración.
  created_by text,
  constraint blocked_words_word_format check (word ~ '^[a-zñ]{3,40}$')
);

comment on table public.blocked_words is
  'Moderación: palabras no permitidas en el nombre público y la dirección de una colección, en su forma normalizada. Solo la gestionan los administradores, con add_blocked_word() y remove_blocked_word().';

alter table public.blocked_words enable row level security;

revoke all on table public.blocked_words from public, anon, authenticated, service_role;
grant select on table public.blocked_words to service_role;

-- El registro de moderación. Tabla propia y no catalog_audit_log porque:
--   - aquel es del catálogo: sin datos de usuarios, con species_id y el historial de una especie
--     (species_history), y sus acciones agrupan cambios de fila del catálogo;
--   - este es sobre colecciones de usuarios: guarda el id de Clerk del dueño, su nombre y su
--     dirección de ese momento (pueden cambiar o borrarse después) y el motivo, obligatorio;
--   - y así cada uno tiene sus permisos y su conservación.
-- Sin clave foránea a profiles: si el dueño elimina su cuenta, el registro de lo que pasó se
-- conserva (con el id de Clerk y el nombre y la dirección que tenía).
create table public.collection_moderation_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- Id de Clerk del administrador.
  actor text not null,
  action text not null,
  -- El dueño de la colección (id de Clerk), y su nombre y dirección públicos de ese momento.
  target_user_id text,
  collection_name text,
  collection_slug text,
  -- La planta, en las acciones sobre una planta, con su identificador (CAT-012) de ese momento.
  plant_id uuid,
  plant_code text,
  -- La palabra, en las acciones sobre la lista.
  word text,
  reason text not null,
  details jsonb not null default '{}',
  constraint collection_moderation_log_actor_not_blank check (btrim(actor) <> ''),
  constraint collection_moderation_log_action_valid check (action in (
    'retire_collection', 'release_collection', 'require_rename', 'hide_plant', 'release_plant',
    'add_blocked_word', 'remove_blocked_word'
  )),
  constraint collection_moderation_log_reason_valid check (char_length(reason) between 1 and 500),
  constraint collection_moderation_log_shape check (
    case
      when action in ('add_blocked_word', 'remove_blocked_word') then word is not null
      when action in ('hide_plant', 'release_plant') then plant_id is not null and target_user_id is not null
      else target_user_id is not null
    end
  )
);

comment on table public.collection_moderation_log is
  'Moderación: registro de cada acción de un administrador sobre las colecciones públicas y la lista de palabras (quién, cuándo, qué y por qué). De solo anexar; se lee con list_moderation_log().';

create index collection_moderation_log_target_idx
  on public.collection_moderation_log (target_user_id, id);

alter table public.collection_moderation_log enable row level security;

revoke all on table public.collection_moderation_log from public, anon, authenticated, service_role;
grant select on table public.collection_moderation_log to service_role;
revoke all on sequence public.collection_moderation_log_id_seq from public, anon, authenticated, service_role;

-- 3. Normalización y comprobación contra la lista ------------------------------------------------
--
-- Regla de coincidencia (las pruebas de tests/moderacion.sql tienen un ejemplo de cada caso):
--   1. Minúsculas y sin tildes (la ñ se conserva: «coño» no es «cono»).
--   2. Se parte en palabras por todo lo que no sea una letra a-z o ñ, una cifra, @ o $
--      (espacios, guiones, puntos, guiones bajos...).
--   3. Las letras sueltas seguidas se juntan: «p-u-t-a» y «p u t a» son «puta».
--   4. Se añade el texto entero sin separadores: «pu-ta» es «puta».
--   5. En las palabras con alguna letra, las cifras y los símbolos evidentes pasan a letras:
--      0→o, 1→i (y en una segunda pasada, 1→l), 3→e, 4→a, 5→s, 7→t, 8→b, @→a, $→s. Una palabra
--      solo de cifras se queda como está («coleccion-455» no es «ass»).
--   6. Las repeticiones no cuentan: cada letra de la palabra de la lista vale por una o más
--      («puuuta» es «puta»; «ass» pide al menos dos s, así que «as» no es «ass»).
--   7. Una palabra de la lista con whole_word coincide con una palabra entera del paso 2 o 3 o
--      con el texto entero del paso 4: «la-puta-coleccion» sí, «computadora» no. Una sin
--      whole_word coincide en cualquier parte del texto sin separadores: «mierdacoleccion» sí.
-- Lo que no detecta: letras de otros alfabetos que se parecen a las latinas, una palabra partida
-- en trozos de más de una letra dentro de un texto más largo («mi-pu-ta-coleccion») o pegada a
-- otras si es de palabra completa («laputacoleccion»). Es un filtro para lo evidente; lo demás lo
-- modera el administrador.

-- Las palabras de un texto según los pasos 1 a 5, con el texto entero al final. one_as es la
-- letra que toma la cifra 1 ('i' o 'l'). immutable: no lee tablas.
create function private.moderation_words(value text, one_as text)
returns text[]
language plpgsql
immutable
parallel safe
security invoker
set search_path = ''
as $$
declare
  normalized text;
  pieces text[];
  piece text;
  joined text[] := '{}';
  letters text := '';
  result text[] := '{}';
begin
  if value is null then
    return '{}';
  end if;

  -- Sin tildes antes de pasar a minúsculas: lower() no cambia las letras que no son ASCII con
  -- algunas configuraciones regionales (C).
  normalized := pg_catalog.lower(pg_catalog.translate(
    value,
    'ÁÀÂÄÃÅáàâäãåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÝýÿÇçÑ',
    pg_catalog.repeat('a', 12) || pg_catalog.repeat('e', 8) || pg_catalog.repeat('i', 8)
      || pg_catalog.repeat('o', 10) || pg_catalog.repeat('u', 8) || 'yyyccñ'
  ));

  pieces := pg_catalog.regexp_split_to_array(normalized, '[^a-z0-9ñ@$]+');

  -- Paso 3: las letras sueltas seguidas, juntas.
  foreach piece in array pieces loop
    continue when piece = '';
    if pg_catalog.char_length(piece) = 1 then
      letters := letters || piece;
    else
      if pg_catalog.char_length(letters) > 0 then
        joined := joined || letters;
        letters := '';
      end if;
      joined := joined || piece;
    end if;
  end loop;
  if pg_catalog.char_length(letters) > 0 then
    joined := joined || letters;
  end if;

  -- Paso 4: el texto entero sin separadores.
  joined := joined || pg_catalog.array_to_string(joined, '');

  -- Paso 5: cifras y símbolos, solo en las palabras con alguna letra.
  foreach piece in array joined loop
    continue when piece = '';
    if piece ~ '[a-zñ]' then
      piece := pg_catalog.translate(piece, '0134578@$', 'o' || one_as || 'eastbas');
    end if;
    result := result || piece;
  end loop;
  return result;
end;
$$;

comment on function private.moderation_words(text, text) is
  'Moderación: las palabras de un texto normalizadas para compararlas con blocked_words (minúsculas, sin tildes, letras sueltas juntas, cifras evidentes como letras), con el texto entero sin separadores al final. Ver la regla en la migración 20261204100000.';

revoke all on function private.moderation_words(text, text) from public;

-- La forma en que se guarda una palabra de la lista: los pasos 1 a 5 sobre el texto entero (con
-- 1→i) y sin nada que no sea una letra («Hijo de Pútá» → «hijodeputa»; «M1erda» → «mierda»).
create function private.normalize_blocked_word(value text)
returns text
language sql
immutable
parallel safe
security invoker
set search_path = ''
as $$
  select pg_catalog.regexp_replace(
    (private.moderation_words(value, 'i'))[pg_catalog.cardinality(private.moderation_words(value, 'i'))],
    '[^a-zñ]', '', 'g'
  )
$$;

comment on function private.normalize_blocked_word(text) is
  'Moderación: la forma normalizada en que se guarda una palabra de blocked_words.';

revoke all on function private.normalize_blocked_word(text) from public;

-- ¿Tiene el texto alguna palabra de la lista? Paso 6 y 7, con las dos lecturas del 1. Lee
-- blocked_words, así que la llaman funciones que corren como postgres (security definer):
-- check_collection_slug(), check_public_name(), el disparador y las de administrador.
create function private.has_blocked_word(value text)
returns boolean
language sql
stable
parallel safe
security invoker
set search_path = ''
as $$
  select exists (
    select
    from (
      select pg_catalog.unnest(private.moderation_words(value, 'i')) as piece
      union
      select pg_catalog.unnest(private.moderation_words(value, 'l'))
    ) t
    join public.blocked_words w
      on t.piece ~ case
        when w.whole_word then '^' || pg_catalog.regexp_replace(w.word, '(.)', '\1+', 'g') || '$'
        else pg_catalog.regexp_replace(w.word, '(.)', '\1+', 'g')
      end
  )
$$;

comment on function private.has_blocked_word(text) is
  'Moderación: si el texto contiene alguna palabra de blocked_words según la regla de la migración 20261204100000.';

revoke all on function private.has_blocked_word(text) from public;

-- Lista inicial, en español y en inglés: insultos, palabras sexuales explícitas y términos de
-- odio. La revisa el responsable antes de fusionar. Quedan fuera a propósito palabras corrientes
-- que también son insultos («zorra», «perra», «capullo», que además es el botón de una flor,
-- «rape», que es un pez) y algunas de palabra completa tienen la forma corta y la larga.
insert into public.blocked_words (word, whole_word)
values
  -- Español, en cualquier parte del texto.
  ('mierda', false), ('hijodeputa', false), ('hijadeputa', false), ('hijoputa', false),
  ('hijaputa', false), ('hijueputa', false), ('malparido', false), ('malparida', false),
  ('malnacido', false), ('malnacida', false), ('gonorrea', false), ('pendejo', false),
  ('pendeja', false), ('cabron', false), ('gilipolla', false), ('maricon', false),
  ('joder', false), ('follar', false), ('chingada', false), ('chingado', false),
  ('chingar', false), ('conchatumadre', false), ('conchetumadre', false),
  ('conchesumadre', false), ('conchasumadre', false), ('conchatumare', false),
  ('conchetumare', false), ('huevon', false), ('huevona', false), ('estupido', false),
  ('estupida', false), ('idiota', false), ('imbecil', false), ('subnormal', false),
  ('chupapolla', false), ('chupamela', false), ('pajillero', false), ('pichula', false),
  ('mongolico', false), ('mongolica', false), ('sudaca', false), ('negrata', false),
  ('bollera', false), ('marimacho', false), ('pederasta', false), ('pedofilo', false),
  ('pedofila', false), ('zoofilia', false), ('pornografia', false), ('hitler', false),
  -- Español, solo como palabra completa.
  ('puta', true), ('puto', true), ('putas', true), ('putos', true), ('putita', true),
  ('puton', true), ('putona', true), ('putero', true), ('culo', true), ('culos', true),
  ('coño', true), ('polla', true), ('pollas', true), ('verga', true), ('vergas', true),
  ('pinga', true), ('marica', true), ('maricas', true), ('chinga', true), ('carajo', true),
  ('cojones', true), ('cojon', true), ('mamon', true), ('mamona', true), ('mamada', true),
  ('weon', true), ('weona', true), ('mongolo', true), ('mongola', true), ('joto', true),
  ('jotos', true), ('travelo', true), ('sidoso', true), ('violador', true), ('pene', true),
  ('vagina', true), ('teta', true), ('tetas', true), ('chocho', true), ('orgia', true),
  ('bastardo', true), ('bastarda', true), ('nazi', true), ('nazis', true), ('ctm', true),
  ('hdp', true), ('csm', true), ('ptm', true),
  -- Inglés, en cualquier parte del texto.
  ('fuck', false), ('bitch', false), ('asshole', false), ('arsehole', false), ('bullshit', false),
  ('shithead', false), ('dickhead', false), ('cocksucker', false), ('slut', false),
  ('whore', false), ('nigger', false), ('nigga', false), ('faggot', false), ('wanker', false),
  ('porn', false), ('dildo', false), ('blowjob', false), ('jerkoff', false), ('hentai', false),
  ('wetback', false),
  -- Inglés, solo como palabra completa.
  ('shit', true), ('shits', true), ('shitty', true), ('cunt', true), ('cunts', true),
  ('ass', true), ('arse', true), ('dick', true), ('dicks', true), ('cock', true),
  ('cocks', true), ('pussy', true), ('bastard', true), ('bastards', true), ('fag', true),
  ('fags', true), ('retard', true), ('retarded', true), ('wank', true), ('twat', true),
  ('rapist', true), ('boobs', true), ('tits', true), ('penis', true), ('milf', true),
  ('xxx', true), ('piss', true), ('prick', true), ('kkk', true), ('spic', true),
  ('chink', true), ('kike', true), ('beaner', true), ('tranny', true);

-- 4. Disparador de profiles: lista de palabras y aviso de cambio obligado ------------------------
--
-- Corre después de clean_public_profile (los disparadores before de una tabla van en orden
-- alfabético), así que ve el nombre y la dirección ya limpios y public_since ya fijada.
--   - El nombre y la dirección se comprueban contra la lista al darlos de alta, al cambiarlos y
--     al activar la colección (para que una palabra añadida a la lista después no se vuelva a
--     publicar). Un nombre que ya estaba y no cambia no se comprueba en cualquier otra
--     escritura (por ejemplo, el idioma), así que la migración no rompe a nadie: el
--     administrador lo ve marcado en list_moderation_collections() y puede obligar a cambiarlo.
--   - El error imita al de una restricción check (23514, con su nombre en el mensaje y en el
--     campo constraint), como los que la app ya traduce: profiles_public_name_allowed y
--     profiles_public_slug_allowed. No es una restricción de verdad porque leería una tabla, y
--     Postgres da por hecho que una check es inmutable.
--   - Al pasar de privada a pública se borra el aviso de cambio obligado: el dueño ya eligió un
--     nombre y una dirección que pasan la lista.
-- security definer: lee blocked_words, que el dueño no puede leer. No escribe nada más que la
-- fila que se está guardando.
create function private.moderate_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  activating boolean;
begin
  activating := new.public_since is not null and (tg_op = 'INSERT' or old.public_since is null);

  if new.public_name is not null
     and (tg_op = 'INSERT' or activating or new.public_name is distinct from old.public_name)
     and private.has_blocked_word(new.public_name) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_public_name_allowed"'
      using errcode = '23514', constraint = 'profiles_public_name_allowed',
            schema = 'public', table = 'profiles', column = 'public_name';
  end if;

  if new.public_slug is not null
     and (tg_op = 'INSERT' or activating or new.public_slug is distinct from old.public_slug)
     and private.has_blocked_word(new.public_slug) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_public_slug_allowed"'
      using errcode = '23514', constraint = 'profiles_public_slug_allowed',
            schema = 'public', table = 'profiles', column = 'public_slug';
  end if;

  if activating then
    new.public_rename_field := null;
    new.public_rename_reason := null;
    new.public_rename_requested_at := null;
  end if;

  return new;
end;
$$;

comment on function private.moderate_public_profile() is
  'Disparador de profiles: rechaza un nombre o una dirección con una palabra de blocked_words (23514, profiles_public_name_allowed o profiles_public_slug_allowed) y quita el aviso de cambio obligado al activar la colección.';

revoke all on function private.moderate_public_profile() from public;

create trigger moderate_public_profile
  before insert or update on public.profiles
  for each row execute function private.moderate_public_profile();

-- 5. Lectura pública sin las plantas ocultadas ----------------------------------------------------
--
-- Las mismas funciones del #371 con una condición más, p.public_hidden_at is null, donde se
-- eligen plantas: en los recuentos, en la miniatura de muestra, en la colección, en la ficha y en
-- las fotos. Firma, columnas y orden iguales: la app desplegada no nota nada más que la planta
-- que falta. Una colección retirada ya queda fuera por public_since (es null mientras está
-- bloqueada, profiles_public_not_blocked).
--
-- El índice plants_active_user_id_created_at_idx (parcial, status = 'active') sigue sirviendo:
-- la condición nueva se comprueba en cada fila que da. Las plantas ocultadas son pocas.

create or replace function public.list_public_collectors(page_size integer default 24, page_number integer default 1)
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
      where p.user_id = pr.id and p.status = 'active' and p.public_hidden_at is null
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
       where p.user_id = l.id and p.status = 'active' and p.public_hidden_at is null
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
  'Colecciones públicas: los coleccionistas con la colección pública y alguna planta activa no ocultada (nombre, dirección, número de plantas y una miniatura de muestra), en orden alfabético, paginados (24 por página, 100 como máximo) y con el total. La pueden llamar anon y authenticated.';

create or replace function public.get_public_collector(target_slug text)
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
    (select pg_catalog.count(*) from public.plants p
      where p.user_id = pr.id and p.status = 'active' and p.public_hidden_at is null)
  from public.profiles pr
  where pr.public_slug = pg_catalog.lower(pg_catalog.btrim(get_public_collector.target_slug))
    and pr.public_since is not null;
end;

comment on function public.get_public_collector(text) is
  'Colecciones públicas: nombre, dirección y número de plantas activas no ocultadas de una colección pública. Ninguna fila si no existe o es privada. La pueden llamar anon y authenticated.';

create or replace function public.list_public_collection(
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
      where p.user_id = o.id and p.status = 'active' and p.public_hidden_at is null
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
    where p.user_id = pg.owner_id and p.status = 'active' and p.public_hidden_at is null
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
  'Colecciones públicas: las plantas activas no ocultadas de una colección pública con los datos de la tarjeta, de la más reciente a la más antigua, paginadas (48 por página, 100 como máximo) y con el total. Ninguna fila si la colección no existe, es privada o está vacía. La pueden llamar anon y authenticated.';

create or replace function public.get_public_plant(target_slug text, target_plant_id uuid)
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
    and p.status = 'active'
    and p.public_hidden_at is null;
end;

comment on function public.get_public_plant(text, uuid) is
  'Colecciones públicas: ficha de una planta activa y no ocultada de una colección pública, con todas sus fotos y sus 100 registros de bitácora más recientes. Ninguna fila si la colección no existe, es privada o la planta no es suya, no está activa o está ocultada. La pueden llamar anon y authenticated.';

create or replace function public.is_public_plant_photo(object_name text)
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
      and p.public_hidden_at is null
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
  'Colecciones públicas: si la ruta del bucket plant-photos es una foto (de la galería o de la bitácora) de una planta activa y no ocultada de una colección pública. La usan las políticas de lectura de storage.objects.';

-- check_collection_slug(): el valor nuevo not_allowed, después de invalid y reserved y antes de
-- mirar de quién es (también si ya es la de quien pregunta: al volver a activar no pasaría).
-- La app desplegada lo trata como invalid (ver la cabecera).
create or replace function public.check_collection_slug(candidate text)
returns text
language sql
stable
security definer
set search_path = ''
begin atomic
  select case
    when c.slug is null or public.collection_slug_problem(c.slug) = 'invalid' then 'invalid'
    when public.collection_slug_problem(c.slug) = 'reserved' then 'reserved'
    when private.has_blocked_word(c.slug) then 'not_allowed'
    when o.id is null then 'available'
    when o.id = public.requesting_user_id() then 'own'
    else 'taken'
  end
  from (select nullif(pg_catalog.lower(pg_catalog.btrim(check_collection_slug.candidate)), '') as slug) c
  left join public.profiles o on o.public_slug = c.slug;
end;

comment on function public.check_collection_slug(text) is
  'Colecciones públicas: si una dirección está libre (available), es de quien pregunta (own), la tiene otra persona (taken, sin decir quién), es reservada (reserved), tiene una palabra no permitida (not_allowed) o no vale (invalid). Solo authenticated.';

-- ¿Pasa un nombre público la lista? Para avisar en el formulario antes de guardar (#379):
-- not_allowed si tiene una palabra de la lista y allowed si no (también vacío o nulo: el formato
-- lo comprueba la restricción profiles_public_name_valid, y la app ya lo sabe). Lo que manda al
-- guardar es el disparador. Solo authenticated, como check_collection_slug().
create function public.check_public_name(candidate text)
returns text
language sql
stable
security definer
set search_path = ''
begin atomic
  select case
    when private.has_blocked_word(check_public_name.candidate) then 'not_allowed'
    else 'allowed'
  end;
end;

comment on function public.check_public_name(text) is
  'Colecciones públicas: si un nombre público tiene una palabra no permitida (not_allowed) o no (allowed). Solo authenticated.';

revoke all on function public.check_public_name(text) from public, anon, authenticated, service_role;
grant execute on function public.check_public_name(text) to authenticated;

-- 6. Funciones de administrador -------------------------------------------------------------------
--
-- Patrón de las funciones de administrador (supabase/README.md): security definer, search_path
-- vacío, el guardián como primera sentencia y solo authenticated. Todas las que escriben piden un
-- motivo (de 1 a 500 caracteres, sin espacios sobrantes) y dejan una fila en
-- collection_moderation_log antes de escribir, con el nombre y la dirección de ese momento. Si la
-- colección o la planta ya estaba como se pide (dos administradores a la vez, un doble clic),
-- devuelven null sin tocar nada ni registrar; si no, el id de la fila del registro.
--
-- Errores, con private.raise_catalog_error() (motivo en detail, como el backoffice del catálogo):
--   22023 reason_required, reason_too_long (max, length), invalid_rename_field,
--         invalid_status_filter, invalid_word (min, max), whole_word_required;
--   P0002 collection_not_found, plant_not_found, word_not_found;
--   23505 duplicate_word (word, whole_word).

-- El motivo limpio (sin espacios sobrantes; los saltos de línea pasan a espacios), o el error.
create function private.clean_moderation_reason(value text)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  cleaned text;
begin
  cleaned := nullif(pg_catalog.btrim(pg_catalog.regexp_replace(value, '\s+', ' ', 'g')), '');
  if cleaned is null then
    perform private.raise_catalog_error('22023', 'reason_required', 'Falta el motivo.');
  end if;
  if pg_catalog.char_length(cleaned) > 500 then
    perform private.raise_catalog_error('22023', 'reason_too_long',
      'El motivo pasa de 500 caracteres.',
      pg_catalog.jsonb_build_object('max', 500, 'length', pg_catalog.char_length(cleaned)));
  end if;
  return cleaned;
end;
$$;

comment on function private.clean_moderation_reason(text) is
  'Moderación: el motivo sin espacios sobrantes, o el error reason_required o reason_too_long.';

revoke all on function private.clean_moderation_reason(text) from public;

-- Registra una acción de moderación y devuelve su id. Toma el nombre y la dirección del dueño y
-- el identificador de la planta tal como están ahora: se llama antes de escribir.
create function private.log_moderation_action(
  entry_action text,
  entry_user_id text,
  entry_plant_id uuid,
  entry_word text,
  entry_reason text,
  entry_details jsonb default '{}'
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  entry_id bigint;
begin
  insert into public.collection_moderation_log
    (actor, action, target_user_id, collection_name, collection_slug, plant_id, plant_code, word,
     reason, details)
  select public.requesting_user_id(), entry_action, entry_user_id,
    (select pr.public_name from public.profiles pr where pr.id = entry_user_id),
    (select pr.public_slug from public.profiles pr where pr.id = entry_user_id),
    entry_plant_id,
    (select p.code from public.plants p where p.id = entry_plant_id),
    entry_word, entry_reason, coalesce(entry_details, '{}')
  returning id into entry_id;
  return entry_id;
end;
$$;

comment on function private.log_moderation_action(text, text, uuid, text, text, jsonb) is
  'Moderación: añade una fila a collection_moderation_log con el administrador de la petición y el nombre, la dirección y la planta de ese momento. Devuelve su id.';

revoke all on function private.log_moderation_action(text, text, uuid, text, text, jsonb) from public;

-- Colecciones para moderar: las públicas, las retiradas, las que tienen un cambio de nombre o
-- dirección pendiente y las que tienen alguna planta ocultada. Con target_user_id, solo esa
-- (aunque no esté en ninguno de esos casos: para el detalle). status:
--   retired (bloqueada), rename_required (cambio pendiente, sin bloqueo), public o private.
-- name_not_allowed y slug_not_allowed: si el nombre o la dirección de hoy tienen una palabra de la
-- lista (los que ya estaban antes de añadirla). Búsqueda: en el nombre (sin tildes ni
-- mayúsculas), en la dirección o por el id exacto. Orden alfabético por el nombre normalizado
-- (sin nombre, al final), la dirección y el id. 20 por página y 100 como máximo, como el resto
-- de paginaciones: fuera de rango no hay error.
create function public.list_moderation_collections(
  search_text text default null,
  status_filter text default null,
  target_user_id text default null,
  page_size integer default 20,
  page_number integer default 1
)
returns table (
  user_id text,
  public_name text,
  public_slug text,
  public_since timestamptz,
  status text,
  active_plant_count bigint,
  hidden_plant_count bigint,
  blocked_at timestamptz,
  blocked_reason text,
  rename_field text,
  rename_reason text,
  rename_requested_at timestamptz,
  name_not_allowed boolean,
  slug_not_allowed boolean,
  total_count bigint,
  current_page integer
)
language plpgsql
stable
security definer
set search_path = ''
rows 20
as $$
declare
  query_text text;
  size integer;
begin
  perform private.require_catalog_admin();

  if status_filter is not null
     and status_filter not in ('public', 'retired', 'rename_required', 'private') then
    perform private.raise_catalog_error('22023', 'invalid_status_filter',
      'El estado no es public, retired, rename_required ni private.');
  end if;

  query_text := nullif(pg_catalog.btrim(search_text), '');
  size := case when page_size is null or page_size <= 0 then 20 else least(page_size, 100) end;

  return query
  with candidates as (
    select pr.id, pr.public_name, pr.public_slug, pr.public_since, pr.public_blocked_at,
      pr.public_blocked_reason, pr.public_rename_field, pr.public_rename_reason,
      pr.public_rename_requested_at, c.active_count, c.hidden_count,
      case
        when pr.public_blocked_at is not null then 'retired'
        when pr.public_rename_field is not null then 'rename_required'
        when pr.public_since is not null then 'public'
        else 'private'
      end as state,
      public.normalize_search_text(pr.public_name) collate "C" as sort_name
    from public.profiles pr
    cross join lateral (
      select
        pg_catalog.count(*) filter (where p.status = 'active') as active_count,
        pg_catalog.count(*) filter (where p.public_hidden_at is not null) as hidden_count
      from public.plants p
      where p.user_id = pr.id
    ) c
    where case
      when list_moderation_collections.target_user_id is not null
        then pr.id = list_moderation_collections.target_user_id
      else pr.public_since is not null
        or pr.public_blocked_at is not null
        or pr.public_rename_field is not null
        or c.hidden_count > 0
    end
  ),
  filtered as (
    select x.*
    from candidates x
    where (status_filter is null or x.state = status_filter)
      and (
        query_text is null
        or x.id = query_text
        or pg_catalog.strpos(coalesce(public.normalize_search_text(x.public_name), ''),
                             public.normalize_search_text(query_text)) > 0
        or pg_catalog.strpos(coalesce(x.public_slug, ''), pg_catalog.lower(query_text)) > 0
      )
  ),
  paging as materialized (
    select t.total,
      least(greatest(coalesce(page_number, 1), 1), (t.total - 1) / size + 1)::integer as page
    from (select pg_catalog.count(*) as total from filtered) t
    where t.total > 0
  )
  select f.id, f.public_name, f.public_slug, f.public_since, f.state, f.active_count,
    f.hidden_count, f.public_blocked_at, f.public_blocked_reason, f.public_rename_field,
    f.public_rename_reason, f.public_rename_requested_at,
    coalesce(private.has_blocked_word(f.public_name), false),
    coalesce(private.has_blocked_word(f.public_slug), false),
    pg.total, pg.page
  from paging pg
  cross join lateral (
    select y.*
    from filtered y
    order by y.sort_name nulls last, y.public_slug nulls last, y.id
    offset (pg.page - 1) * size
    limit size
  ) f
  order by f.sort_name nulls last, f.public_slug nulls last, f.id;
end;
$$;

comment on function public.list_moderation_collections(text, text, text, integer, integer) is
  'Solo administradores: las colecciones públicas, retiradas, con un cambio pendiente o con plantas ocultadas (o una, por su id), con su estado, sus recuentos y si el nombre o la dirección tienen una palabra no permitida; búsqueda por nombre, dirección o id, paginadas (20 por página, 100 como máximo).';

revoke all on function public.list_moderation_collections(text, text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_moderation_collections(text, text, text, integer, integer)
  to authenticated;

-- Las plantas de una colección para moderar: las activas (las que pueden ser públicas) y las
-- ocultadas en cualquier estado (para poder liberarlas), de la más reciente a la más antigua, con
-- lo que se muestra en público (nombres, apodo, notas, ubicación, origen, foto principal y
-- recuentos) y la ocultación. 48 por página y 100 como máximo. collection_not_found si el
-- usuario no tiene perfil.
create function public.list_moderation_plants(
  target_user_id text,
  page_size integer default 48,
  page_number integer default 1
)
returns table (
  id uuid,
  code text,
  display_name text,
  entered_name text,
  genus_name text,
  status public.plant_status,
  nickname text,
  notes text,
  location text,
  origin text,
  photo_path text,
  thumbnail_path text,
  photo_count bigint,
  log_entry_count bigint,
  hidden_at timestamptz,
  hidden_reason text,
  created_at timestamptz,
  total_count bigint,
  current_page integer
)
language plpgsql
stable
security definer
set search_path = ''
rows 48
as $$
declare
  size integer;
begin
  perform private.require_catalog_admin();

  if not exists (select from public.profiles pr where pr.id = target_user_id) then
    perform private.raise_catalog_error('P0002', 'collection_not_found', 'La colección no existe.');
  end if;

  size := case when page_size is null or page_size <= 0 then 48 else least(page_size, 100) end;

  return query
  with selected as (
    select p.id, p.code, p.entered_name, p.species_id, p.genus_id, p.status, p.nickname, p.notes,
      p.location, p.origin, p.public_hidden_at, p.public_hidden_reason, p.created_at
    from public.plants p
    where p.user_id = target_user_id
      and (p.status = 'active' or p.public_hidden_at is not null)
  ),
  paging as materialized (
    select t.total,
      least(greatest(coalesce(page_number, 1), 1), (t.total - 1) / size + 1)::integer as page
    from (select pg_catalog.count(*) as total from selected) t
    where t.total > 0
  )
  select x.id, x.code, coalesce(s.scientific_name, x.entered_name), x.entered_name, g.name,
    x.status, x.nickname, x.notes, x.location, x.origin, mp.photo_path, mp.thumbnail_path,
    (select pg_catalog.count(*) from public.plant_photos ph where ph.plant_id = x.id),
    (select pg_catalog.count(*) from public.plant_log_entries le where le.plant_id = x.id),
    x.public_hidden_at, x.public_hidden_reason, x.created_at, pg.total, pg.page
  from paging pg
  cross join lateral (
    select y.*
    from selected y
    order by y.created_at desc, y.id desc
    offset (pg.page - 1) * size
    limit size
  ) x
  join public.genera g on g.id = x.genus_id
  left join public.species s on s.id = x.species_id
  left join lateral (
    select ph.photo_path, ph.thumbnail_path
    from public.plant_photos ph
    where ph.plant_id = x.id
    order by ph.position
    limit 1
  ) mp on true
  order by x.created_at desc, x.id desc;
end;
$$;

comment on function public.list_moderation_plants(text, integer, integer) is
  'Solo administradores: las plantas activas y las ocultadas de una colección, con lo que se muestra en público y la ocultación, paginadas (48 por página, 100 como máximo).';

revoke all on function public.list_moderation_plants(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_moderation_plants(text, integer, integer) to authenticated;

-- Retirar una colección: deja de ser pública (public_since a null) y queda bloqueada con su
-- motivo. Se puede retirar también una privada, para que no se active.
create function public.retire_public_collection(target_user_id text, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  was_public boolean;
  is_blocked boolean;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  clean_reason := private.clean_moderation_reason(reason);

  select pr.public_since is not null, pr.public_blocked_at is not null
    into was_public, is_blocked
    from public.profiles pr
    where pr.id = target_user_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'collection_not_found', 'La colección no existe.');
  end if;
  if is_blocked then
    return null;
  end if;

  entry_id := private.log_moderation_action('retire_collection', target_user_id, null, null,
    clean_reason, pg_catalog.jsonb_build_object('was_public', was_public));

  update public.profiles pr
    set public_since = null, public_blocked_at = pg_catalog.now(), public_blocked_reason = clean_reason
    where pr.id = target_user_id;

  return entry_id;
end;
$$;

comment on function public.retire_public_collection(text, text) is
  'Solo administradores: retira una colección (deja de ser pública y su dueño no puede activarla) con un motivo, y lo registra. Devuelve el id del registro, o null si ya estaba retirada.';

revoke all on function public.retire_public_collection(text, text) from public, anon, authenticated, service_role;
grant execute on function public.retire_public_collection(text, text) to authenticated;

-- Liberar una colección: quita el bloqueo y su motivo. Sigue privada hasta que el dueño la active.
create function public.release_public_collection(target_user_id text, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  is_blocked boolean;
  previous_reason text;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  clean_reason := private.clean_moderation_reason(reason);

  select pr.public_blocked_at is not null, pr.public_blocked_reason
    into is_blocked, previous_reason
    from public.profiles pr
    where pr.id = target_user_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'collection_not_found', 'La colección no existe.');
  end if;
  if not is_blocked then
    return null;
  end if;

  entry_id := private.log_moderation_action('release_collection', target_user_id, null, null,
    clean_reason, pg_catalog.jsonb_build_object('blocked_reason', previous_reason));

  update public.profiles pr
    set public_blocked_at = null, public_blocked_reason = null
    where pr.id = target_user_id;

  return entry_id;
end;
$$;

comment on function public.release_public_collection(text, text) is
  'Solo administradores: libera una colección retirada con un motivo, y lo registra; sigue privada hasta que el dueño la active. Devuelve el id del registro, o null si no estaba retirada.';

revoke all on function public.release_public_collection(text, text) from public, anon, authenticated, service_role;
grant execute on function public.release_public_collection(text, text) to authenticated;

-- Obligar a cambiar el nombre (name), la dirección (slug) o los dos (both): la colección deja de
-- ser pública, lo que se pide se borra (la dirección queda libre para cualquiera) y el dueño ve
-- el aviso con el motivo hasta que la vuelva a activar con otros (el disparador lo quita). No la
-- bloquea: si el administrador quiere revisar el nombre nuevo antes, la retira además.
create function public.require_public_rename(target_user_id text, rename_field text, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  was_public boolean;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  if rename_field is null or rename_field not in ('name', 'slug', 'both') then
    perform private.raise_catalog_error('22023', 'invalid_rename_field',
      'Lo que hay que cambiar no es name, slug ni both.');
  end if;
  clean_reason := private.clean_moderation_reason(reason);

  select pr.public_since is not null
    into was_public
    from public.profiles pr
    where pr.id = target_user_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'collection_not_found', 'La colección no existe.');
  end if;

  entry_id := private.log_moderation_action('require_rename', target_user_id, null, null,
    clean_reason, pg_catalog.jsonb_build_object('field', rename_field, 'was_public', was_public));

  update public.profiles pr
    set public_since = null,
        public_name = case when rename_field in ('name', 'both') then null else pr.public_name end,
        public_slug = case when rename_field in ('slug', 'both') then null else pr.public_slug end,
        public_rename_field = rename_field,
        public_rename_reason = clean_reason,
        public_rename_requested_at = pg_catalog.now()
    where pr.id = target_user_id;

  return entry_id;
end;
$$;

comment on function public.require_public_rename(text, text, text) is
  'Solo administradores: obliga a cambiar el nombre, la dirección o los dos (name, slug, both) con un motivo: la colección deja de ser pública, se borra lo pedido y el dueño ve el aviso hasta volver a activarla. Devuelve el id del registro.';

revoke all on function public.require_public_rename(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.require_public_rename(text, text, text) to authenticated;

-- Ocultar una planta de lo público, con su motivo. Se puede ocultar también una planta de una
-- colección privada o no activa: si llega a ser pública, ya está ocultada.
create function public.hide_public_plant(target_plant_id uuid, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  owner_id text;
  is_hidden boolean;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  clean_reason := private.clean_moderation_reason(reason);

  select p.user_id, p.public_hidden_at is not null
    into owner_id, is_hidden
    from public.plants p
    where p.id = target_plant_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'plant_not_found', 'La planta no existe.');
  end if;
  if is_hidden then
    return null;
  end if;

  entry_id := private.log_moderation_action('hide_plant', owner_id, target_plant_id, null,
    clean_reason);

  update public.plants p
    set public_hidden_at = pg_catalog.now(), public_hidden_reason = clean_reason
    where p.id = target_plant_id;

  return entry_id;
end;
$$;

comment on function public.hide_public_plant(uuid, text) is
  'Solo administradores: oculta una planta de la colección pública con un motivo, y lo registra; su dueño la sigue viendo. Devuelve el id del registro, o null si ya estaba ocultada.';

revoke all on function public.hide_public_plant(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.hide_public_plant(uuid, text) to authenticated;

-- Liberar una planta ocultada: vuelve a verse si la colección es pública y la planta está activa.
create function public.release_public_plant(target_plant_id uuid, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  owner_id text;
  previous_reason text;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  clean_reason := private.clean_moderation_reason(reason);

  select p.user_id, p.public_hidden_reason
    into owner_id, previous_reason
    from public.plants p
    where p.id = target_plant_id
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'plant_not_found', 'La planta no existe.');
  end if;
  if previous_reason is null then
    return null;
  end if;

  entry_id := private.log_moderation_action('release_plant', owner_id, target_plant_id, null,
    clean_reason, pg_catalog.jsonb_build_object('hidden_reason', previous_reason));

  update public.plants p
    set public_hidden_at = null, public_hidden_reason = null
    where p.id = target_plant_id;

  return entry_id;
end;
$$;

comment on function public.release_public_plant(uuid, text) is
  'Solo administradores: vuelve a mostrar una planta ocultada con un motivo, y lo registra. Devuelve el id del registro, o null si no estaba ocultada.';

revoke all on function public.release_public_plant(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.release_public_plant(uuid, text) to authenticated;

-- El historial de moderación, del más reciente al más antiguo; con target_user_id, solo el de esa
-- colección. Paginación por clave: la página siguiente se pide con before_entry_id igual al
-- entry_id de la última fila; has_more dice si hay más. 50 por página y 100 como máximo.
create function public.list_moderation_log(
  target_user_id text default null,
  page_size integer default 50,
  before_entry_id bigint default null
)
returns table (
  entry_id bigint,
  created_at timestamptz,
  actor text,
  action text,
  user_id text,
  collection_name text,
  collection_slug text,
  plant_id uuid,
  plant_code text,
  word text,
  reason text,
  details jsonb,
  has_more boolean
)
language plpgsql
stable
security definer
set search_path = ''
rows 50
as $$
declare
  size integer;
begin
  perform private.require_catalog_admin();

  size := case when page_size is null or page_size <= 0 then 50 else least(page_size, 100) end;

  return query
  with page as (
    select l.id, l.created_at, l.actor, l.action, l.target_user_id, l.collection_name,
      l.collection_slug, l.plant_id, l.plant_code, l.word, l.reason, l.details,
      pg_catalog.row_number() over (order by l.id desc) as n
    from public.collection_moderation_log l
    where (list_moderation_log.target_user_id is null
           or l.target_user_id = list_moderation_log.target_user_id)
      and (before_entry_id is null or l.id < before_entry_id)
    order by l.id desc
    limit size + 1
  )
  select x.id, x.created_at, x.actor, x.action, x.target_user_id, x.collection_name,
    x.collection_slug, x.plant_id, x.plant_code, x.word, x.reason, x.details,
    (select pg_catalog.count(*) from page) > size
  from page x
  where x.n <= size
  order by x.id desc;
end;
$$;

comment on function public.list_moderation_log(text, integer, bigint) is
  'Solo administradores: el registro de moderación (todo o el de una colección), del más reciente al más antiguo, paginado por clave (before_entry_id) con has_more.';

revoke all on function public.list_moderation_log(text, integer, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.list_moderation_log(text, integer, bigint) to authenticated;

-- La lista de palabras, en orden alfabético. Es corta (cientos): sin paginar.
create function public.list_blocked_words()
returns table (
  word text,
  whole_word boolean,
  created_at timestamptz,
  created_by text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_catalog_admin();

  return query
  select w.word, w.whole_word, w.created_at, w.created_by
  from public.blocked_words w
  order by w.word collate "C";
end;
$$;

comment on function public.list_blocked_words() is
  'Solo administradores: la lista de palabras no permitidas en el nombre público y la dirección, con cómo se buscan (whole_word).';

revoke all on function public.list_blocked_words() from public, anon, authenticated, service_role;
grant execute on function public.list_blocked_words() to authenticated;

-- Añadir una palabra. Se guarda normalizada (private.normalize_blocked_word: «Hijo de Pútá» se
-- guarda «hijodeputa» y «M1erda», «mierda»); tiene que quedar de 3 a 40 letras. match_whole_word: true, solo como
-- palabra completa; false, en cualquier parte. Afecta a lo que se escriba desde ahora; los
-- nombres que ya la tengan salen marcados en list_moderation_collections().
create function public.add_blocked_word(new_word text, match_whole_word boolean, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  normalized text;
  existing_whole_word boolean;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  normalized := private.normalize_blocked_word(new_word);
  if normalized is null or normalized !~ '^[a-zñ]{3,40}$' then
    perform private.raise_catalog_error('22023', 'invalid_word',
      'La palabra tiene que quedar de 3 a 40 letras.',
      pg_catalog.jsonb_build_object('min', 3, 'max', 40));
  end if;
  if match_whole_word is null then
    perform private.raise_catalog_error('22023', 'whole_word_required',
      'Falta decir si es solo como palabra completa.');
  end if;
  clean_reason := private.clean_moderation_reason(reason);

  select w.whole_word into existing_whole_word
    from public.blocked_words w
    where w.word = normalized;
  if found then
    perform private.raise_catalog_error('23505', 'duplicate_word',
      pg_catalog.format('La palabra «%s» ya está en la lista.', normalized),
      pg_catalog.jsonb_build_object('word', normalized, 'whole_word', existing_whole_word));
  end if;

  entry_id := private.log_moderation_action('add_blocked_word', null, null, normalized,
    clean_reason, pg_catalog.jsonb_build_object('whole_word', match_whole_word));

  insert into public.blocked_words (word, whole_word, created_by)
  values (normalized, match_whole_word, public.requesting_user_id());

  return entry_id;
end;
$$;

comment on function public.add_blocked_word(text, boolean, text) is
  'Solo administradores: añade una palabra a la lista de no permitidas (normalizada), con un motivo, y lo registra. Devuelve el id del registro.';

revoke all on function public.add_blocked_word(text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.add_blocked_word(text, boolean, text) to authenticated;

-- Quitar una palabra (se busca normalizada, como al añadirla).
create function public.remove_blocked_word(target_word text, reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
  normalized text;
  existing_whole_word boolean;
  entry_id bigint;
begin
  perform private.require_catalog_admin();

  clean_reason := private.clean_moderation_reason(reason);
  normalized := private.normalize_blocked_word(target_word);

  select w.whole_word into existing_whole_word
    from public.blocked_words w
    where w.word = normalized
    for update;
  if not found then
    perform private.raise_catalog_error('P0002', 'word_not_found', 'La palabra no está en la lista.');
  end if;

  entry_id := private.log_moderation_action('remove_blocked_word', null, null, normalized,
    clean_reason, pg_catalog.jsonb_build_object('whole_word', existing_whole_word));

  delete from public.blocked_words w where w.word = normalized;

  return entry_id;
end;
$$;

comment on function public.remove_blocked_word(text, text) is
  'Solo administradores: quita una palabra de la lista de no permitidas con un motivo, y lo registra. Devuelve el id del registro.';

revoke all on function public.remove_blocked_word(text, text) from public, anon, authenticated, service_role;
grant execute on function public.remove_blocked_word(text, text) to authenticated;

-- 7. Fotos de lo moderado para el administrador ----------------------------------------------------
--
-- Al retirar una colección u ocultar una planta, sus fotos dejan de ser públicas, y el
-- administrador (que no lee las carpetas de otros) dejaría de verlas: no podría revisar lo que
-- retiró antes de liberarlo. is_moderated_plant_photo() es verdadera si la ruta es exactamente
-- una foto o miniatura (de la galería o de la bitácora) de una planta ocultada, o de una planta
-- activa de una colección retirada. Mismo patrón que is_pending_plant_photo(): función de
-- administrador (guardián primero; para cualquier otro, 42501) que solo responde verdadero o
-- falso, y la política la llama dentro del case de is_catalog_admin().
create function public.is_moderated_plant_photo(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_segment text;
  plant_segment text;
begin
  perform private.require_catalog_admin();

  owner_segment := pg_catalog.split_part(object_name, '/', 1);
  plant_segment := pg_catalog.split_part(object_name, '/', 2);
  if object_name is null or owner_segment = ''
     or not coalesce(plant_segment ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false) then
    return false;
  end if;

  return exists (
    select
    from public.plants p
    join public.profiles pr on pr.id = p.user_id
    where p.id = plant_segment::uuid
      and p.user_id = owner_segment
      and (p.public_hidden_at is not null
           or (pr.public_blocked_at is not null and p.status = 'active'))
      and (
        exists (
          select from public.plant_photos ph
          where ph.plant_id = p.id
            and (ph.photo_path = object_name or ph.thumbnail_path = object_name)
        )
        or exists (
          select from public.plant_log_entries le
          where le.plant_id = p.id
            and (le.photo_path = object_name or le.thumbnail_path = object_name)
        )
      )
  );
end;
$$;

comment on function public.is_moderated_plant_photo(text) is
  'Solo administradores: si la ruta es una foto (de la galería o de la bitácora) de una planta ocultada o de una planta activa de una colección retirada, en el bucket plant-photos. La usa la política de lectura de storage.objects de authenticated.';

revoke all on function public.is_moderated_plant_photo(text) from public, anon, authenticated, service_role;
grant execute on function public.is_moderated_plant_photo(text) to authenticated;

-- La política de lectura de authenticated gana is_moderated_plant_photo() para el administrador.
-- Se borra y se crea de nuevo, con el mismo nombre, en la misma transacción: postgres no es dueño
-- de storage.objects y solo crear y borrar sus políticas está comprobado en Supabase (ver
-- 20261203100000_colecciones_publicas.sql). La de anon no cambia.
drop policy plant_photos_select_own_public_or_pending_for_admin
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
        when (select public.is_catalog_admin())
          then public.is_pending_plant_photo(name) or public.is_moderated_plant_photo(name)
        else false
      end
    )
  );
