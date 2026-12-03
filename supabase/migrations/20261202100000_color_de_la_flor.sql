-- Color de la flor de cada planta (issue #362, parte de #361).
--
-- Esta migración:
--   1. Añade seis valores al enumerado public.flower_color: cream, red, lilac, blue, green y
--      brown. Con los de antes quedan los once colores de #362, más bicolor (ver abajo).
--   2. Añade a public.plants cuatro columnas opcionales: flower_secondary_color y
--      flower_lip_color (del mismo enumerado, sin bicolor), flower_pattern (texto, lista
--      cerrada) y flower_color_detail (texto libre de hasta 120 caracteres).
--   3. Concede a authenticated insertarlas y actualizarlas, como plants.notes.
--
-- El color es de la planta (el ejemplar), no de la especie. Las cinco columnas son
-- independientes: cualquiera puede ser null con las demás puestas, también los detalles sin
-- color principal.
--
-- flower_color ya existía
-- -----------------------
-- #362 pide crear flower_color como texto con una lista cerrada de once colores, pero la
-- columna existe desde la primera migración del inventario (20261119233441), con el
-- enumerado public.flower_color (white, pink, purple, yellow, orange, bicolor), y la usan el
-- registro, los filtros y la exportación de la app desplegada. Cambiarle el tipo o quitarle
-- bicolor en una sola migración rompería esa app (ver «Expandir y contraer» en
-- supabase/README.md): una edición de una planta con bicolor, o el chip Bicolor del registro,
-- fallarían. Así que se expande el enumerado con los seis colores que faltan, que la app
-- desplegada no envía nunca, y bicolor sigue valiendo en flower_color. Retirarlo (y decidir
-- qué pasa con las plantas que lo tengan) es una migración posterior, cuando ninguna versión
-- desplegada en los últimos 30 días lo ofrezca.
--
-- Los valores nuevos van detrás de los de antes y delante de bicolor, en el orden de #362. El
-- orden del enumerado no es el de la pantalla: la app tiene el suyo (Blanco, Crema,
-- Amarillo...). Postgres no deja reordenar los valores que ya existen.
--
-- El color secundario y el del labelo usan el mismo enumerado, para que la app tenga un solo
-- tipo de color, con una restricción que excluye bicolor: en ellos solo valen los once.
--
-- Patrón y detalle
-- ----------------
-- flower_pattern es texto con una restricción check de lista cerrada, como pide #362: solid,
-- spotted, striped, veined, tessellated, picotee, gradient.
--
-- flower_color_detail es texto limpio, como las características de la especie
-- (20261202090000): sin espacios al principio ni al final, sin espacios repetidos por dentro,
-- sin saltos de línea ni tabuladores y nunca vacío (sin texto, null), y hasta 120 caracteres
-- contados con char_length. Lo garantiza la base: una escritura directa por la API con un
-- texto sucio o largo falla con 23514. La app limpia antes de guardar.
--
-- Quién escribe y quién lee
-- -------------------------
-- Como plants.notes (20261124120000): authenticated tiene select sobre la tabla entera, así
-- que las columnas nuevas se leen sin más; se le conceden insert y update de las cuatro
-- nuevas (flower_color ya los tenía). Las políticas RLS de plants no cambian: cada usuario
-- lee y escribe solo sus plantas, el administrador del catálogo no ve las ajenas y anon no
-- tiene ningún permiso.
--
-- Segura para la app ya desplegada
-- --------------------------------
-- - Las columnas nuevas admiten null y no tienen valor por defecto: la app inserta y edita
--   sin ellas, y una edición suya no las toca (envía solo las columnas que conoce).
-- - Lee columnas concretas (COLLECTION_PLANT_SELECT): las nuevas no le llegan hasta que las
--   pida.
-- - Los valores nuevos del enumerado no los envía; los que envía siguen valiendo.
-- - Ninguna función ni vista enumera las columnas de plants: la exportación CSV la hace la app
--   con lo que ya tiene leído, el borrado de la cuenta borra filas enteras y la cola de
--   propuestas no lee el color.

-- 1. Colores nuevos ----------------------------------------------------------------------------

alter type public.flower_color add value 'cream' before 'bicolor';
alter type public.flower_color add value 'red' before 'bicolor';
alter type public.flower_color add value 'lilac' before 'bicolor';
alter type public.flower_color add value 'blue' before 'bicolor';
alter type public.flower_color add value 'green' before 'bicolor';
alter type public.flower_color add value 'brown' before 'bicolor';

comment on type public.flower_color is
  'Color de la flor de una planta. bicolor solo vale en plants.flower_color y está por retirar (#361).';

-- 2. Columnas ----------------------------------------------------------------------------------

alter table public.plants
  add column flower_secondary_color public.flower_color,
  add column flower_lip_color public.flower_color,
  add column flower_pattern text,
  add column flower_color_detail text;

-- Las restricciones nombran solo bicolor, que ya existía: los valores nuevos del enumerado no
-- se pueden usar en la misma transacción que los añade.
alter table public.plants
  add constraint plants_flower_secondary_color_valid check (flower_secondary_color <> 'bicolor'),
  add constraint plants_flower_lip_color_valid check (flower_lip_color <> 'bicolor'),
  add constraint plants_flower_pattern_valid check (
    flower_pattern in ('solid', 'spotted', 'striped', 'veined', 'tessellated', 'picotee', 'gradient')
  ),
  add constraint plants_flower_color_detail_clean check (
    flower_color_detail is null
    or (flower_color_detail <> ''
        and flower_color_detail = regexp_replace(btrim(flower_color_detail), '\s+', ' ', 'g'))
  ),
  add constraint plants_flower_color_detail_length check (
    flower_color_detail is null or char_length(flower_color_detail) <= 120
  );

comment on column public.plants.flower_color is
  'Color principal de la flor de esta planta; null si no se indica. bicolor solo lo pone la app anterior (#361).';
comment on column public.plants.flower_secondary_color is
  'Color secundario de la flor (los once colores, sin bicolor); null si no se indica.';
comment on column public.plants.flower_lip_color is
  'Color del labelo (los once colores, sin bicolor); null si no se indica.';
comment on column public.plants.flower_pattern is
  'Patrón del color de la flor: solid, spotted, striped, veined, tessellated, picotee o gradient; null si no se indica.';
comment on column public.plants.flower_color_detail is
  'Detalle libre del color de la flor (hasta 120 caracteres, sin espacios sobrantes ni saltos de línea); null si no hay.';

-- 3. Permisos: como notes. select ya está concedido sobre la tabla entera y flower_color ya se
-- podía escribir.
grant insert (flower_secondary_color, flower_lip_color, flower_pattern, flower_color_detail),
  update (flower_secondary_color, flower_lip_color, flower_pattern, flower_color_detail)
  on table public.plants to authenticated;
