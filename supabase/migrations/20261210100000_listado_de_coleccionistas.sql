-- Listado completo de coleccionistas para el backoffice (issue #385, parte de #384).
--
-- list_moderation_collections() (#377, migración 20261204100000_moderacion_de_colecciones_publicas.sql)
-- solo devuelve las colecciones con algo que moderar: públicas, retiradas, con un cambio pedido
-- o con plantas ocultadas. Quien nunca activó su colección no aparece, así que el administrador
-- no ve cuántos coleccionistas hay ni cuáles siguen en privado. Decisiones del responsable (#384,
-- 10 de diciembre de 2026):
--   - El listado muestra a todos los coleccionistas: cada fila de profiles y, además, cada dueño
--     de plantas que no tenga fila en profiles (la app crea el perfil al entrar y, si falla, lo
--     reintenta después; plants.user_id no tiene clave foránea a profiles). Una columna dice si
--     tiene perfil.
--   - Orden por id de Clerk, ascendente, con comparación binaria (collate "C"), estable entre
--     páginas y sin depender de la configuración regional del servidor.
--   - El filtro por estado sigue igual, pero «private» incluye a quienes nunca activaron la
--     colección. Los que no tienen perfil no tienen estado (nulo): solo salen sin filtro.
--   - Búsqueda por nombre público, dirección o id exacto, como hasta ahora.
--   - No se muestra el correo: vive en Clerk y la base no lo tiene.
--
-- Qué hace esta migración:
--   1. Crea public.list_moderation_collectors(search_text, status_filter, page_size,
--      page_number), función de administrador. Nombre: «collectors» porque lista personas (con
--      o sin colección pública, con o sin perfil), no colecciones; «moderation» porque es del
--      mismo grupo que list_moderation_collections(), list_moderation_plants() y
--      list_moderation_log(), con el mismo guardián, y la pantalla de moderación la usa.
--      Devuelve las mismas columnas que list_moderation_collections(), en el mismo orden, con
--      has_profile después de user_id. Para una fila sin perfil: has_profile = false, status y
--      los datos del perfil nulos, name_not_allowed y slug_not_allowed false, y sus recuentos de
--      plantas.
--   2. Los recuentos de plantas y la comprobación de palabras no permitidas se calculan solo para
--      las filas de la página que se devuelve, no para todos los coleccionistas (con todos los
--      perfiles, contarlas antes de paginar crecería con la base entera).
--
-- Sin target_user_id: el detalle de una colección sigue usando list_moderation_collections()
-- con target_user_id, y una fila sin perfil no tiene detalle de moderación (retirar, liberar y
-- pedir un cambio escriben en profiles).
--
-- Compatibilidad con la app desplegada:
--   - Solo se añade una función: list_moderation_collections() no cambia de firma, de columnas
--     ni de orden, y la app desplegada la sigue usando hasta que llegue la pantalla nueva (#386).
--   - Sin cambios en tablas, políticas ni permisos de lo que ya existe.
--   - La función nueva nace sin privilegios por defecto (#283) y solo authenticated la ejecuta,
--     con el guardián de administrador primero: un usuario sin rol, anon y la clave de servicio
--     reciben 42501.

create function public.list_moderation_collectors(
  search_text text default null,
  status_filter text default null,
  page_size integer default 20,
  page_number integer default 1
)
returns table (
  user_id text,
  has_profile boolean,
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
  with collectors as (
    -- Cada perfil, con su estado (el mismo cálculo que list_moderation_collections()).
    select pr.id, true as with_profile, pr.public_name, pr.public_slug, pr.public_since,
      pr.public_blocked_at, pr.public_blocked_reason, pr.public_rename_field,
      pr.public_rename_reason, pr.public_rename_requested_at,
      case
        when pr.public_blocked_at is not null then 'retired'
        when pr.public_rename_field is not null then 'rename_required'
        when pr.public_since is not null then 'public'
        else 'private'
      end as state
    from public.profiles pr
    union all
    -- Cada dueño de plantas sin perfil, una vez; sin estado.
    select p.user_id, false, null::text, null::text, null::timestamptz, null::timestamptz,
      null::text, null::text, null::text, null::timestamptz, null::text
    from public.plants p
    where not exists (select 1 from public.profiles pr where pr.id = p.user_id)
    group by p.user_id
  ),
  filtered as (
    select x.*
    from collectors x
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
  select f.id, f.with_profile, f.public_name, f.public_slug, f.public_since, f.state,
    c.active_count, c.hidden_count, f.public_blocked_at, f.public_blocked_reason,
    f.public_rename_field, f.public_rename_reason, f.public_rename_requested_at,
    coalesce(private.has_blocked_word(f.public_name), false),
    coalesce(private.has_blocked_word(f.public_slug), false),
    pg.total, pg.page
  from paging pg
  cross join lateral (
    select y.*
    from filtered y
    order by y.id collate "C"
    offset (pg.page - 1) * size
    limit size
  ) f
  -- Los recuentos, solo de las filas de la página.
  cross join lateral (
    select
      pg_catalog.count(*) filter (where p.status = 'active') as active_count,
      pg_catalog.count(*) filter (where p.public_hidden_at is not null) as hidden_count
    from public.plants p
    where p.user_id = f.id
  ) c
  order by f.id collate "C";
end;
$$;

comment on function public.list_moderation_collectors(text, text, integer, integer) is
  'Solo administradores: todos los coleccionistas (cada perfil y cada dueño de plantas sin perfil, con has_profile), ordenados por id de Clerk (collate "C"), con su estado, sus recuentos y si el nombre o la dirección tienen una palabra no permitida; filtro por estado (private incluye a quien nunca activó su colección; los que no tienen perfil solo salen sin filtro), búsqueda por nombre, dirección o id, paginados (20 por página, 100 como máximo).';

revoke all on function public.list_moderation_collectors(text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_moderation_collectors(text, text, integer, integer)
  to authenticated;
