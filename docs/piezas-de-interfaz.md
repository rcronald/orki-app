# Piezas de interfaz para «Mi colección», «¿Ya la tengo?», «Tu cuenta», el registro y el detalle

Guía de uso de las piezas del design system que dejaron listas el #206, el #213,
el #207 y el #220 para los rediseños de «Mi colección» (#208), «¿Ya la tengo?»
(#209), «Tu cuenta» (#214) y el registro con galería (#221). Basta con esta
página: no hace falta abrir ni tocar `apps/web/src/styles/bundle.css`,
`tokens.css`, `Icon` ni la barra. Todas se ven, con sus variantes, en `/muestra`
(secciones «Mi colección: piezas», «Tu cuenta: piezas» y «Registro: piezas»).

Rutas relativas a `apps/web/src/`. Los componentes se importan cada uno de su
archivo (no hay índice).

## Reglas comunes

- **Los textos siguen el [glosario](app/textos.md)** (#290): «orquídea» en las
  acciones, «planta» en la ficha y la edición, «ejemplar» en los recuentos,
  «Mi colección» y «Tu cuenta».
- **El verde es la acción principal en toda la app.** `Button variant="primary"`
  (`orki-btn--primary`) es verde (`color-secondary-strong`, y
  `color-secondary` al pasar por encima). `strong` es un alias que conserva la
  portada; dentro de la app usa `primary`. Una sola acción principal por
  pantalla. El rosa (`color-primary`) es solo de la marca (el logotipo): no lo
  uses para acciones ni para selección.
- **Selección**: chip seleccionado relleno en verde con el texto claro
  (`aria-pressed="true"` o `orki-chip--selected`); el hover y la opción activa
  de listas en `color-secondary-soft`.
- Tailwind 4 aquí: las utilidades numéricas (`gap-4`, `top-0`, `min-w-0`) no
  generan CSS. Usa los tokens (`gap-space-4`, `p-space-3`) o valores arbitrarios
  (`min-w-[0]`).
- Hasta 720 px (`@media (max-width: 720px)`) las piezas cambian solas; para
  ajustar algo alrededor al mismo corte, la variante `publico-estrecho:`.
- Iconos (`components/ui/Icon.tsx`, `<Icon name="…" />`). Nuevos:
  `sliders-horizontal`, `layout-grid`, `list`, `download`, `cloud-off`, `file`,
  `shield`, `log-out` y `settings`. Ya estaban, entre otros: `plus`,
  `circle-check`, `check`, `search`, `x`, `map-pin`, `arrow-left`,
  `arrow-right`, `chevron-right`, `user`, `sprout`, `layers`, `triangle-alert`,
  `camera`.
- Las pruebas de cada pieza (con axe) están junto a su componente. Para axe en
  jsdom: `document.documentElement.lang = 'es'`, `document.title` y un
  `<main>` alrededor.

## Barra de la app (ya montada)

`components/AppBar.tsx` + `auth/AccountMenu.tsx`, montadas por
`components/AppShell.tsx`. **No hay que hacer nada en las pantallas**: toda
ruta dentro de `AppShell` la lleva.

- Con sesión (o con la sesión recordada sin confirmar): logotipo (a `/`),
  pestaña «Mi colección» con `aria-current="page"` en `/coleccion`, sus hijas
  y `/ya-la-tengo` (`PATHS.ownershipCheck`, la ruta propuesta del #209; si
  usas otra, avisa: está en `COLLECTION_AREA` de `AppBar.tsx`), pestaña
  «Catálogo» (#232, icono `book-open`) en todo `/catalogo`, «Coleccionistas»
  (#373, icono `user`, desde 900 px) en todo `/coleccionistas`, y el menú
  «Tu cuenta» (foto o iniciales; «Tu cuenta», «Administración» solo con
  `catalog_admin`, «Cerrar sesión»).
- Hasta 720 px, el logotipo es solo la flor (`Logo variant="compact"`, un
  `<picture>` con una sola imagen) y las pestañas van sin icono: las dos caben
  en 360 px junto a la cuenta.
- Sin sesión: la barra pública (`PublicHeader`), con «Catálogo» en
  `orki-nav__links` (solo en escritorio). Mientras Clerk carga, el logotipo y
  «Catálogo», sin los botones de acceso. Sin Clerk ni sesión: lo mismo y un
  aviso breve debajo.
- Sin lupa: «¿Ya la tengo?» se abre con un botón desde «Mi colección».
- El `<main id="contenido">` lleva `pt-space-5`; el pie (`SiteFooter`) y
  «Saltar al contenido» siguen igual.

Piezas: `orki-appbar` (`__brand`, `__logo`, `__nav`, `__tabs`, `__tab`,
`__end`) y el botón con menú `orki-menu` (`__button`, `__label`, `__popup`,
`__header`, `__list`, `__item`, `__separator`).

### `MenuButton` (`components/ui/MenuButton.tsx`)

Botón con menú (patrón «menu button» de las ARIA APG): `aria-haspopup="menu"`,
`aria-expanded`, foco en la primera opción al abrir, flechas en bucle, Inicio,
Fin, Escape devuelve el foco, Tab y clic fuera cierran (no atrapa el foco).

```ts
type MenuItem =
  | { kind: 'link'; label: string; icon?: IconName; to: string; state?: unknown }
  | { kind: 'action'; label: string; icon?: IconName; onSelect: () => void }
  | { kind: 'separator' }
interface MenuButtonProps {
  children: ReactNode // contenido del botón: le da el nombre accesible
  items: readonly MenuItem[]
  header?: ReactNode // texto fijo arriba, fuera del menú
  className?: string
}
```

## Cabecera de pantalla

`components/ui/PageHeader.tsx`, normalmente **a través de `Page`** (prop
`header`), que pone el título de la pestaña y lleva el foco al `h1` al navegar.

```ts
interface PageHeaderProps {
  title: ReactNode // h1, en Page sale de title o heading
  meta?: ReactNode // «18 ejemplares · 5 géneros» o la frase de apoyo
  actions?: ReactNode // hasta dos; solo en la variante por defecto
  back?: ReactNode // enlace de volver, con la clase orki-pagehead__back
  variant?: 'default' | 'center'
  art?: boolean // ilustración de la esquina; por defecto, true
  headingLevel?: 1 | 2 // 1 salvo en la muestra
  headingRef?: Ref<HTMLHeadingElement> // lo pone Page
  className?: string
}
```

- Título 64 px (32 px hasta 720 px) en `font-display` y `color-secondary-strong`;
  `meta` en `color-neutral-700`.
- Acciones a la derecha en escritorio; hasta 720 px, apiladas a todo el ancho
  debajo del título, en el orden en que las pases (la principal primero).
- Ilustración en color, decorativa (`alt=""`), arriba a la izquierda: el texto
  se aparta (`padding-left`) y no hay desplazamiento horizontal. Una por
  pantalla. Es `assets/ilustraciones/cabecera-{240,480}.webp` (ver su `LEEME.md`);
  no va en el precaché: si no carga (sin conexión), la pieza la quita sola
  (`onError`) y la cabecera se ve sin ella, sin el hueco de una imagen rota.
  No hace falta pasar `art: false` sin conexión.
- `variant="center"`: pantallas de una sola tarea («¿Ya la tengo?»): enlace de
  volver arriba, título y frase centrados, sin acciones.

```html
<div class="orki-pagehead [orki-pagehead--center]">
  <img class="orki-pagehead__art" alt="" />
  <div class="orki-pagehead__text">
    <a class="orki-link orki-pagehead__back">…</a>
    <h1 class="orki-pagehead__title" tabindex="-1">Mi colección</h1>
    <p class="orki-pagehead__meta">18 ejemplares · 5 géneros</p>
  </div>
  <div class="orki-pagehead__actions">…</div>
</div>
```

```tsx
// «Mi colección» (#208)
<Page
  title="Mi colección"
  width="wide"
  header={{
    meta: '18 ejemplares · 5 géneros',
    actions: (
      <>
        <Link to={PATHS.newPlant} className="orki-btn orki-btn--primary">
          <Icon name="plus" />
          Registrar orquídea
        </Link>
        <Link to={PATHS.ownershipCheck} className="orki-btn orki-btn--secondary">
          <Icon name="circle-check" />
          ¿Ya la tengo?
        </Link>
      </>
    ),
  }}
>
  …
</Page>

// «¿Ya la tengo?» (#209)
<Page
  title="¿Ya la tengo?"
  header={{
    variant: 'center',
    meta: 'Comprueba si una orquídea ya está en tu colección',
    back: (
      <Link to={PATHS.collection} className="orki-link orki-pagehead__back">
        <Icon name="arrow-left" />
        Volver a Mi colección
      </Link>
    ),
  }}
>
  …
</Page>
```

Si «Volver» tiene que recuperar la vista anterior (búsqueda, filtros y
posición), usa la misma técnica que el detalle (`detail/navigation.ts`,
`FROM_INVENTORY`, «atrás» con `navigate(-1)`): `back` acepta cualquier nodo.

## Barra de búsqueda del inventario

Tres piezas dentro de `<div className="orki-toolbar">` (fila que se parte; el
primer hijo, el campo, ocupa lo que sobra), y en escritorio «Ordenar» entre
«Filtros» y la vista (ver más abajo):

### `SearchField` (`components/ui/SearchField.tsx`)

```ts
type SearchFieldProps = Omit<InputProps, 'value' | 'onChange' | 'type'> & {
  label: string // nombre accesible: «Buscar en mi colección»
  hideLabel?: boolean // etiqueta solo para el lector (escritorio)
  value: string
  onValueChange: (value: string) => void // al escribir, borrar y con Escape
  clearLabel?: string // «Borrar la búsqueda»
  inputRef?: RefObject<HTMLInputElement | null>
  className?: string // del contenedor orki-field
}
```

`role="searchbox"`, lupa a la izquierda, botón de borrar de 44 × 44 px (solo con
texto) que devuelve el foco al campo; Escape también borra. No filtra: el
contador de coincidencias va en un `role="status"` aparte, enlazado con
`aria-describedby`. Marcado: `orki-field` > `orki-search` > `orki-search__icon`
\+ `input.orki-field__input.orki-search__input` + `button.orki-search__clear`.

Para la etiqueta visible solo en móvil (como en la maqueta), deja `hideLabel`
en `false` y oculta la etiqueta en escritorio con una utilidad, o al revés.

### `FiltersButton` (`components/ui/FiltersButton.tsx`)

```ts
type FiltersButtonProps = ButtonProps & {
  activeCount: number // 0: sin indicador
  label?: string // «Filtros»
}
```

`orki-btn orki-btn--secondary` con `sliders-horizontal` y, con filtros, el
indicador `orki-count` (verde, número claro). Nombre accesible: «Filtros, 2
activos». Si abre un panel, pásale `aria-expanded` y `aria-controls`.

### `SegmentedControl` (`components/ui/SegmentedControl.tsx`)

```ts
interface SegmentedOption<V extends string> {
  value: V
  label: string
  icon?: IconName
}
type SegmentedControlProps<V extends string> = {
  label: string // nombre del grupo: «Vista»
  options: readonly SegmentedOption<V>[]
  value: V
  onValueChange: (value: V) => void
  iconOnly?: boolean // nombres solo para el lector y como tooltip
}
```

Grupo con nombre de botones de alternar (`aria-pressed`); la elegida, rellena en
verde. 44 × 44 px. Marcado: `div.orki-segmented[role=group]` >
`button.orki-segmented__option[aria-pressed]`.

```tsx
<div className="orki-toolbar">
  <SearchField
    label="Buscar en mi colección"
    hideLabel
    placeholder="Buscar en mi colección"
    value={query}
    onValueChange={setQuery}
    aria-describedby={statusId}
  />
  <FiltersButton
    activeCount={activeFilters}
    aria-expanded={open}
    aria-controls={panelId}
    onClick={toggle}
  />
  <SegmentedControl
    label="Vista"
    iconOnly
    value={view}
    onValueChange={setView}
    options={[
      { value: 'grid', label: 'Cuadrícula', icon: 'layout-grid' },
      { value: 'list', label: 'Lista', icon: 'list' },
    ]}
  />
</div>
```

### «Ordenar» (`inventory/SortSelect.tsx`, #292)

Un `select` nativo con la etiqueta visible «Ordenar» (`orki-field__label`) y
las opciones «Más recientes», «Nombre (A–Z)» y «Fecha de adquisición». Sin CSS
nuevo: el mismo patrón que el filtro de la bitácora (`orki-field__input`,
`appearance-none`, 48 px de alto como mínimo y `chevron-down` encima, porque
Safari ignora el alto de un `select` nativo). Dos disposiciones:

- `layout="inline"`: la etiqueta a la izquierda, en la barra del buscador
  entre `FiltersButton` y `SegmentedControl`, solo desde 721 px
  (`publico-estrecho:hidden`).
- `layout="stacked"`: la etiqueta encima, dentro del panel de filtros, en
  «Organizar», solo hasta 720 px (`min-[721px]:hidden`). A 360 px, junto a
  «Filtros» (126 px) y la vista (96 px) le quedarían unos 80 px y pasaría a
  otra fila antes de la primera tarjeta.

Los dos cambian la misma preferencia; en cada ancho solo uno está en el
documento accesible (el otro va con `display: none`).

## Fila de chips desplazable

`ChipGroup` (`components/ui/ChipGroup.tsx`) con `scroll`: una sola fila con
desplazamiento horizontal, sin barra visible; Tab recorre los chips y el
navegador lleva el que tiene el foco a la vista. Clases `orki-chips
orki-chips--scroll`. Los chips son `Chip` (`selected` → `aria-pressed`, relleno
verde con `check`).

```tsx
<ChipGroup aria-label="Género" scroll>
  <Chip selected={genus === null} onClick={() => setGenus(null)}>
    Todos
  </Chip>
  {genera.map((g) => (
    <Chip key={g} selected={genus === g} onClick={() => setGenus(g)}>
      {g}
    </Chip>
  ))}
</ChipGroup>
```

Un chip que no es un botón de alternar pero debe verse seleccionado (por
ejemplo, un filtro activo que se quita al pulsarlo) usa la clase
`orki-chip--selected`.

## Tarjeta de ejemplar con borde

`CollectionCard` (`components/ui/CollectionCard.tsx`). `SpecimenCard` y
`orki-card` siguen igual para el detalle y otras pantallas.

```ts
type CollectionCardProps = ArticleProps & {
  scientificName: string
  nameStyle?: 'scientific' | 'plain' // plain: nombre por validar, sin cursiva
  nickname?: ReactNode // segunda línea (apodo)
  badge?: ReactNode // insignia, solo si aplica: <StatusBadge status="pending" />
  location?: ReactNode // fila con map-pin («Ubicación:» para el lector)
  code?: string // identificador bajo el nombre: «PHA-001» (#292)
  notice?: string // aviso tras las notas, dos líneas como mucho (#379)
  photo?: { src: string; alt: string } // sin foto, el marcador sin-foto.svg
  photoCount?: number // con más de 1, el número de fotos sobre la foto
  headingLevel?: 2 | 3 | 4 // h3 por defecto
  layout?: 'grid' | 'list' // list: miniatura de 96 px a la izquierda
  renderName?: (name: ReactNode) => ReactNode // el enlace al detalle
}
```

Borde `color-neutral-200` sobre `color-neutral-0`, `radius-lg`, sin sombra; foto
3:2; nombre en cursiva `font-display`. El enlace con `orki-card__link` cubre
toda la tarjeta (también la foto) y pinta el anillo de foco por dentro.
Marcado: `article.orki-card.orki-card--outline[.orki-card--row]` >
`img.orki-card__photo` + `div.orki-card__body` > `hN.orki-card__name` +
`p.orki-card__meta` (identificador) + `p.orki-card__common` + insignia +
`p.orki-card__place`.

Identificador (`code`, #292): justo bajo el nombre, en `orki-card__meta` (12 px,
`color-neutral-700`; la clase que antes llevaba el género) con `mt-[0]`, sin
CSS nuevo. Distingue las tarjetas de varias plantas de la misma especie. El
lector lo lee en la descripción de la tarjeta («Identificador PHA-001.», con
el rótulo `sr-only`), antes de «3 fotos» si las hay; el nombre accesible sigue
siendo el del encabezado. Sin `code` (una copia sin conexión anterior al
#265), ni línea ni descripción.

Aviso (`notice`, #379): tras las notas, en `orki-card__meta` con
`line-clamp-2` y `font-semibold`, sin CSS nuevo. Lo usa «Mi colección» para la
planta que el equipo ocultó de lo público («Oculta de lo público. Motivo: …»).

Número de fotos (`photoCount > 1`, #181): la píldora `orki-count` (la de
`FiltersButton`, `color-secondary-strong` con el número en `color-neutral-0`)
con el icono `image` de 14 px y el número, sobre la esquina de la foto: arriba a
la derecha en la cuadrícula y arriba a la izquierda de la miniatura en la lista.
No añade CSS al sistema: la colocan utilidades de Tailwind (`absolute
top-space-2 right-space-2`/`left-space-2`, `grid-flow-col gap-space-1
px-space-2`), con un anillo de 2 px en `color-neutral-0` que la separa de
cualquier foto, y `pointer-events-none` para que el toque siga llegando al
enlace. Lo visible es `aria-hidden`; el lector lee «3 fotos» (texto `sr-only`),
que es también la descripción de la tarjeta (`aria-describedby`). El nombre
accesible no cambia. Con 0 o 1 foto no hay indicador ni descripción.

```tsx
<CollectionCard
  ref={ref} // para usePlantThumbnail
  scientificName={plant.displayName}
  nameStyle={plant.displayNameIsScientific ? 'scientific' : 'plain'}
  nickname={plant.nickname ?? undefined}
  location={plant.location ?? undefined}
  code={plant.code ?? undefined}
  badge={
    status !== 'validated' ? <StatusBadge status={status} /> : undefined
  }
  photo={photo}
  photoCount={plant.photoCount}
  layout={view === 'list' ? 'list' : 'grid'}
  headingLevel={2}
  renderName={(name) => (
    <Link
      to={plantDetailPath(plant.id)}
      state={FROM_INVENTORY}
      className="orki-card__link"
    >
      {name}
    </Link>
  )}
/>
```

La rejilla (dos por fila en móvil, tres desde 768 px y cuatro desde 1200 px,
#292) se compone con Tailwind: `grid grid-cols-2 gap-space-3
md:max-[1199px]:grid-cols-3 min-[1200px]:grid-cols-4`. Las tres columnas van
acotadas hasta 1199 px porque Tailwind escribe la regla de `min-[1200px]`
antes que la de `md` y, si se solaparan, ganaría `md`.

## Resultado de consulta

`QueryAnswer` (`components/ui/QueryAnswer.tsx`), pieza `orki-answer`.
`OwnershipAnswer` (el texto actual del inventario) está hecha sobre ella y
admite las mismas `action` y `announce`. Pinta el nombre como la pantalla
«¿Ya la tengo?» (#336), según `nameKind`: `scientific` (por defecto), en
cursiva con `ScientificName`; `entered`, un nombre por validar, en redonda;
`typed`, lo escrito, entre comillas.

```ts
type QueryAnswerTone = 'yes' | 'similar' | 'no' | 'notice'
type QueryAnswerProps = DivProps & {
  tone: QueryAnswerTone
  title: ReactNode // «Sí, la tienes»
  detail?: ReactNode // «2 ejemplares»
  action?: ReactNode // enlace con orki-answer__action
  icon?: IconName // por defecto: check, layers, search, cloud-off
  announce?: boolean // role="status" propio; por defecto, true
  children?: ReactNode // texto adicional (<p className="orki-answer__text">)
}
```

| Tono      | Para                                                      | Aspecto                                        |
| --------- | --------------------------------------------------------- | ---------------------------------------------- |
| `yes`     | «Sí, la tienes»                                           | Fondo `color-secondary-soft`, icono verde lleno |
| `similar` | «Tienes parecidas», «Podrías tenerla» (ficha del catálogo) | Mismo fondo, icono con borde verde             |
| `no`      | «Aún no la tienes», «No, pero la tuviste»                 | Neutro (`color-neutral-50`), nunca rojo        |
| `notice`  | Un aviso que no es respuesta: «Sin copia disponible»      | Neutro, icono sobre `color-warning`            |

La acción va a la derecha en escritorio y debajo hasta 720 px. Marcado:
`div.orki-answer.orki-answer--{tono}` > `span.orki-answer__icon` +
`div.orki-answer__body` > `p.orki-answer__title` + `p.orki-answer__detail` +
`a.orki-link.orki-answer__action`.

```tsx
<QueryAnswer
  tone="yes"
  title="Sí, la tienes"
  detail={count === 1 ? '1 ejemplar' : `${count} ejemplares`}
  action={
    <Link to={matchesPath} className="orki-link orki-answer__action">
      Ver en mi colección
      <Icon name="arrow-right" />
    </Link>
  }
/>
```

Si la respuesta cambia mientras se escribe, deja una región `role="status"`
siempre montada y pon dentro `QueryAnswer announce={false}` (como hace hoy
`inventory/OwnershipPanel.tsx`). La acción de registrar con ese nombre va
debajo, fuera del bloque, como `Button`/`Link` `orki-btn--primary`.

## Piezas de «Tu cuenta»

### `Panel` (`components/ui/Panel.tsx`): sección con borde y de peligro

```ts
type PanelProps = SectionProps & {
  title: ReactNode // h2 en font-display
  headingLevel?: 2 | 3
  tone?: 'default' | 'danger'
}
```

`section.orki-panel[aria-labelledby]` > `h2.orki-panel__title` + contenido; para
un párrafo, `p.orki-panel__text`. `tone="danger"` (`orki-panel--danger`): borde
`color-danger`, fondo `color-danger-soft`, título en `color-danger`.

### `Avatar` (`components/ui/Avatar.tsx`)

```ts
interface AvatarProps {
  name?: string | null // iniciales: «Ana López» → «AL»
  imageUrl?: string | null // con Clerk: user.hasImage ? user.imageUrl : null
  size?: 'sm' | 'lg' // 36 px (barra) o 96 px (perfil)
  className?: string
}
```

Foto redonda; sin foto (o si no carga), iniciales en `font-display` sobre
`color-neutral-50`; sin nombre, el icono `user`. Decorativo (`aria-hidden`):
va siempre junto al nombre. `initialsOf()` está en `components/ui/initials.ts`.

### `ProfileSummary` (`components/ui/ProfileSummary.tsx`)

```ts
interface ProfileSummaryProps {
  name?: string | null
  email?: string | null
  imageUrl?: string | null
  action?: ReactNode // «Editar perfil»
}
```

Avatar grande, nombre (negrita) y correo; sin nombre, el correo ocupa su
lugar y el avatar muestra `user`. La acción a la derecha; hasta 720 px, debajo
a todo el ancho. Clases `orki-profile`, `__text`, `__name`, `__email`.

### `ActionList` y `ActionRow` (`components/ui/ActionRow.tsx`)

```ts
type ActionRowProps = {
  icon: IconName
  title: string // nombre accesible (junto con el texto)
  description?: ReactNode // texto secundario, también en el nombre
  disabledReason?: string // deshabilitada: aria-disabled y este motivo como texto
} & ({ to: string; state?: unknown } | { onClick?: () => void })
```

Fila de todo el ancho (mínimo 56 px) con icono, título, texto y
`chevron-right`; con `to`, un `Link`; sin él, un botón. Deshabilitada sigue
recibiendo el foco (se lee el motivo) y no hace nada; se ve atenuada por sí
sola (`.orki-action[aria-disabled="true"]`: texto en `color-neutral-700`,
título sin negrita, chevron en `color-neutral-200` y `cursor: not-allowed`),
sin utilidades alrededor. El nombre accesible es
el título seguido del texto secundario (o del motivo): todo el texto visible
de la fila, como pide WCAG 2.5.3 y comprueba axe
(`label-content-name-mismatch`, #214). `ActionList`
(`ul.orki-actions`) pone la línea entre filas; cada fila en su `<li>`. Marcado:
`a|button.orki-action` > `svg` + `span.orki-action__text` >
`span.orki-action__title` + `span.orki-action__desc` + `svg` (chevron).

### Botón de peligro con borde

`<Button variant="danger-outline">Eliminar mi cuenta</Button>`
(`orki-btn--danger-outline`): abre la confirmación. El relleno
(`variant="danger"`) queda para la confirmación final del diálogo.

```tsx
const privacy = privacyLinkProps('cuenta')
const editor = useProfileEditor()

<Panel title="Perfil">
  <ProfileSummary
    name={user?.fullName}
    email={user?.primaryEmailAddress?.emailAddress}
    imageUrl={user?.hasImage ? user.imageUrl : null}
    action={
      <Button disabled={!editor.available} onClick={editor.open}>
        Editar perfil
      </Button>
    }
  />
</Panel>
<Panel title="Datos y privacidad">
  <ActionList>
    <li>
      <ActionRow icon="file" title="Exportar tu colección a CSV"
        description="El archivo CSV no incluye las fotos." onClick={exportCsv} />
    </li>
    <li>
      <ActionRow icon="shield" title="Aviso de privacidad"
        description="Consulta qué datos guardamos y quién puede verlos."
        to={privacy.to} state={privacy.state} />
    </li>
  </ActionList>
</Panel>
<Panel title="Eliminar cuenta" tone="danger">
  <p className="orki-panel__text">
    Se eliminarán tu cuenta, tus plantas y sus fotos. Esta acción es irreversible.
  </p>
  <Button variant="danger-outline" className="self-start">Eliminar mi cuenta</Button>
</Panel>
```

Para un «Editar perfil» deshabilitado con motivo visible, envuelve el botón con
un texto enlazado por `aria-describedby`, o usa `ActionRow` con
`disabledReason`.

## Editor de perfil de Clerk

`auth/profile-editor.ts`:

```ts
export const PROFILE_EDITOR_PROPS // { appearance: { elements: { profileSection__danger: { display: 'none' } } } }
export function useProfileEditor(): {
  available: boolean // sesión confirmada por Clerk, Clerk cargado y conexión
  open: () => void // clerk.openUserProfile(PROFILE_EDITOR_PROPS); sin available, nada
}
```

La apariencia del design system llega del `ClerkProvider`; las props solo
ocultan el «Eliminar cuenta» propio de Clerk (borraría la cuenta sin borrar
los datos; la cuenta se elimina desde `/cuenta`). Al cerrar el editor,
`useUser()` ya trae el nombre y la foto nuevos, sin recargar. Lo usa el
botón «Editar perfil» de «Tu cuenta» (`pages/AccountPage.tsx`, #214).

En las pruebas:

- Unitarias (`test/clerk-mock.tsx`): `openUserProfile` es un `vi.fn` (se
  reinicia con `resetFakeClerk()`); `setFakeClerk({ fullName, imageUrl })` fija
  el nombre (por defecto «Persona de Prueba»; `null` sin nombre) y la foto
  (por defecto `null`: `hasImage` false). `useUser().user` trae `fullName`,
  `firstName`, `hasImage`, `imageUrl` y `primaryEmailAddress`. Como el real,
  `useUser()` es reactivo: `changeFakeUser({ fullName, imageUrl })` cambia los
  datos y repinta (por ejemplo, desde `openUserProfile.mockImplementation`).
- De extremo a extremo (`medicion/clerk-simulado.tsx`): `openUserProfile()`
  marca `<body data-perfil-simulado="abierto">`; la sesión de la prueba admite
  `nombre` (`test.use({ sesion: { usuario: 'user_x', nombre: null } })`) y
  `foto` (una URL del mismo origen), y el correo es `persona@orki.invalid`.
  Para simular que se guardó un cambio en el editor, el evento
  `orki-perfil-simulado` en `window` con `{ nombre, foto }` en `detail`.

## Cerrar sesión

`auth/useSignOutHere.ts`: `const signOut = useSignOutHere()` devuelve la
función del cierre propio de la app (va a `/`, `markSignedOut`; Clerk se
entera con `PendingSignOut`, también si se hizo sin conexión; ver
`docs/sin-conexion.md`). La usan el menú «Tu cuenta» y debe usarla el
«Cerrar sesión» de la pantalla de cuenta.

## Enlace a la privacidad con su origen

`routes/text-page-origin.ts`: el enlace lleva en el estado de navegación de
dónde se viene, para que la página ofrezca la vuelta correcta («Volver a Tu
cuenta», «Volver a Mi colección»…).

```tsx
import { privacyLinkProps } from '../routes/text-page-origin.ts'

<Link {...privacyLinkProps('cuenta')} className="orki-link">
  Aviso de privacidad
</Link>
// o en una fila: <ActionRow to={p.to} state={p.state} … />
```

Orígenes: `inicio`, `registro`, `coleccion`, `cuenta` y `catalogo` (#232). Para otra página de
texto, `textPageState(origen)` como `state` del `Link`. Un origen nuevo se
añade a `ORIGINS` en ese archivo.

## Piezas del registro (#220)

Para el formulario de registro y edición con galería (#221). En `/muestra`,
sección «Registro: piezas».

### `PhotoGallery` (`components/ui/PhotoGallery.tsx`)

```ts
type GalleryPhotoState =
  | { status: 'preparing' } // sin imagen todavía: «Preparando…»
  | { status: 'ready' } // lista, sin texto
  | { status: 'uploading'; progress?: number } // «Subiendo… 40 %» y barra
  | { status: 'saved' } // «Guardada» con check
  | { status: 'error'; message?: string } // «No se subió» y «Reintentar»
interface GalleryPhoto {
  id: string
  src?: string
  state: GalleryPhotoState
}
interface PhotoGalleryProps {
  photos: readonly GalleryPhoto[] // la primera es la principal
  max: number // 6
  title?: string // «Fotos»
  titleSuffix?: string // «(opcional)»
  headingLevel?: 2 | 3
  onRemove?: (id: string) => void // sin él, no hay botón de quitar
  onRetry?: (id: string) => void // «Reintentar» en las que tienen error
  onTakePhoto?: () => void // «Tomar foto»; sin él, no se muestra
  onChoosePhotos: () => void // «Añadir fotos»
  chooseLabel?: string // la edición (#266): «Añadir fotos»
  chooseIcon?: IconName // por defecto image; la edición, plus
  extraActions?: ReactNode // tras «Añadir fotos» (la edición: «Gestionar fotos»)
  disabled?: boolean // nada que añadir ni quitar (aria-disabled)
  help?: ReactNode // por defecto «Puedes añadir hasta 6 fotos.»
  notice?: ReactNode // aviso bajo el título; describe el recuadro
  emptyText?: string // «Aún no hay fotos.»
  children?: ReactNode // al final: mensajes, inputs ocultos, «Deshacer»
}
```

- Recuadro `orki-gallery` (región con el nombre del título): fondo
  `color-neutral-50` y borde `color-neutral-200` en escritorio; hasta 720 px,
  fondo `color-neutral-0` y borde `color-secondary`. Contador «3 de 6» en
  píldora (`orki-gallery__count`, `color-secondary-strong` sobre
  `color-secondary-soft`).
- Cuadrícula de tres columnas (`orki-gallery__grid`, lista «Fotos elegidas»)
  con miniaturas cuadradas (`orki-gallery__item`); hasta 720 px, dos columnas
  (a 360 px la miniatura de tres columnas medía unos 70 px y el estado no
  cabía, #247). Cada imagen tiene nombre:
  «Foto principal», «Foto 2 de 3» (`galleryPhotoLabel` en
  `components/ui/gallery-label.ts`). «Principal» (`orki-gallery__badge`) es
  visual (`aria-hidden`) y se aparta cuando la miniatura muestra un estado.
- Quitar: `orki-gallery__remove`, de 44 × 44 px en la esquina con el círculo de
  28 px dentro; nombre «Quitar foto 2 de 3». Al quitar, el foco pasa al botón
  de quitar de la que ocupa su lugar, a la anterior o, si no queda ninguna, a
  «Añadir fotos». Subiendo o guardada no se puede quitar.
- Estados de cada miniatura (`orki-gallery__item--{estado}` y
  `orki-gallery__state` abajo): preparando (hueco con el texto), subiendo
  (texto y `orki-gallery__bar`), guardada, y error (`color-danger` sobre
  `color-danger-soft`, la foto atenuada y `orki-gallery__retry`, «Reintentar
  foto 2 de 3»). En escritorio el estado va sobre el borde inferior de la
  miniatura (preparando la cubre entera); hasta 720 px va en una franja bajo
  ella, a todo el ancho, para que se lea entero y no se solape con quitar ni
  con «Principal». El hueco sin imagen también lleva `orki-gallery__photo`.
  En «Subiendo… 40 %» hay un espacio duro antes de «%».
- Acciones: «Tomar foto» (`camera`) y «Añadir fotos» (`image`; era «Elegir
  fotos» hasta el #290, que lo igualó con la edición y la ficha), botones
  secundarios en `orki-gallery__actions` (columnas automáticas). Llena, las dos
  quedan con `aria-disabled` y su descripción es el motivo, que sustituye a la
  ayuda: «Ya tienes 6 fotos. Quita una para añadir otra.».
- Vacía: `orki-gallery__empty`, recuadro discontinuo con `image` y el texto.
- La edición (#266, `editing/`) la usa con «Añadir fotos» y «Gestionar fotos»
  (cada uno a todo el ancho, con la utilidad
  `[&_.orki-gallery\_\_actions]:grid-cols-[minmax(0,1fr)]`, sin reglas nuevas)
  y sin quitar en las miniaturas: quitar, ordenar, la principal, la fecha y la
  nota van en «Gestionar fotos» (`editing/PhotoManager.tsx`), un modo del
  mismo recuadro con una ficha por foto, hecho con utilidades.
- No sabe de archivos: quien la usa abre sus `<input type="file">`, prepara las
  fotos y anuncia los cambios en su región `role="status"`. «Tomar foto» solo
  donde hay pantalla táctil: `useTouchDevice()` (`photos/useCoarsePointer.ts`).

```tsx
<PhotoGallery
  photos={fotos}
  max={6}
  onRemove={quitar}
  onTakePhoto={tactil ? () => camara.current?.click() : undefined}
  onChoosePhotos={() => archivos.current?.click()}
>
  <input ref={archivos} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={elegir} />
</PhotoGallery>
```

### `MatchBadge` (`components/ui/MatchBadge.tsx`)

Insignia «Coincidencia en el catálogo» con `check`, `color-secondary-strong`
sobre `color-secondary-soft`, en píldora (`orki-match`). Bajo el campo de
nombre, dentro de su ayuda (así el lector la lee con el campo). `children`
cambia el texto.

### Grupo de opciones segmentado

`ChipGroup segmented` (`orki-chips--segmented`): en escritorio, chips como
siempre (el elegido relleno en verde); hasta 720 px, una fila de ancho
completo con borde `color-secondary` y aspecto de control segmentado (cada chip
ocupa lo mismo, 44 px de alto). Los chips siguen siendo botones de alternar con
`aria-pressed` dentro de un grupo con nombre, como `SegmentedControl`. Para dos
o tres opciones cortas (el tipo del registro). `ChoiceField` del registro lo
pasa con su prop `segmented`.

### `FormLayout`, `FormPair` y `FormActions` (`components/ui/FormLayout.tsx`)

```ts
interface FormLayoutProps {
  main: ReactNode // datos: columna izquierda
  aside?: ReactNode // galería: columna derecha, arriba
  extra?: ReactNode // «Más detalles»: bajo main en escritorio
}
```

- `orki-form`: en escritorio, dos columnas (3 y 2 partes) con `aside` alineado
  arriba con el primer campo y ocupando dos filas, así `extra` sigue bajo
  `main`. Hasta 720 px, una columna en el orden del documento: main, aside y
  extra (la galería después de la fecha y el origen). El orden del tabulador es
  siempre el del documento.
- `FormPair` (`orki-form__pair`): dos campos cortos en una fila (fecha y
  origen); uno sobre otro hasta 720 px.
- `FormActions` (`orki-formactions`): las acciones al final del formulario,
  a la derecha, la secundaria antes de la principal. Hasta 720 px, en columna:
  la secundaria con la clase `orki-formactions__secondary` se ve como un enlace
  centrado y la principal ocupa todo el ancho, al final. Nada queda fijo al
  desplazar la página (sin `data-barra-inferior`).

```tsx
<FormActions>
  <Button className="orki-formactions__secondary" onClick={cancelar}>Cancelar</Button>
  <Button type="submit" variant="primary">Registrar orquídea</Button>
</FormActions>
```

## Piezas del catálogo público (#232)

Las usan las pantallas de `/catalogo` (`catalog/`). En `/muestra`, sección
«Catálogo: piezas».

### Índice alfabético (`orki-letters`)

Fila de letras como chips enlace: `ul.orki-letters` > `li` >
`a.orki-chip.orki-letters__link` (44 × 44 px como mínimo, sin subrayado). La
elegida lleva `orki-chip--selected` y `aria-current="true"`. Va dentro de un
`<nav>` con nombre («Géneros por letra»). En escritorio las letras se parten
en filas; hasta 720 px, una sola fila con desplazamiento horizontal sin barra
visible, como `orki-chips--scroll` (Tab lleva cada letra a la vista).

```tsx
<nav aria-label="Géneros por letra">
  <ul className="orki-letters">
    <li>
      <Link to="/catalogo?letra=c" aria-current="true"
        className="orki-chip orki-letters__link orki-chip--selected">C</Link>
    </li>
  </ul>
</nav>
```

### Filas de especie o de género

Sin pieza nueva: la fila de `ActionRow` (`orki-action` dentro de
`ActionList`) escrita a mano para poner el nombre en cursiva botánica, con la
utilidad `scientific-name` sobre `orki-action__title` y `ScientificName`
dentro; debajo, `orki-action__desc` con el género, el tipo o por qué nombre
coincidió. Ver `SpeciesRow` en `catalog/SearchResults.tsx`. La lista de
géneros va en tres columnas desde `md` (`[columns:3]`, cada fila con
`break-inside-avoid`).

### Paginación (`orki-pager`, `catalog/Pager.tsx`)

```ts
interface PagerProps {
  page: number
  pageCount: number // con 1 no se pinta
  pathFor: (page: number) => string // dirección de cada página (?pagina=)
  label?: string // nombre del <nav>: «Páginas de Cattleya»
}
```

`nav.orki-pager` > `a.orki-btn.orki-btn--secondary.orki-pager__prev` +
`p.orki-pager__status` («Página 2 de 5») + `a.….orki-pager__next`. Son enlaces
con su dirección, así se abren en otra pestaña y se comparten. En la primera y
la última página falta el enlace que no lleva a ningún sitio (no hay botones
desactivados). En escritorio, tres columnas (anterior a la izquierda, la
página en el centro, siguiente a la derecha); hasta 720 px, la página arriba a
todo el ancho y los dos enlaces debajo, cada uno en su mitad. La pantalla lleva
el foco al título de la lista al cambiar de página.

### Foto de referencia (#234)

`components/ui/ReferencePhoto.tsx`: la foto de iNaturalist que enseña cómo es
una especie (nunca la planta de nadie). Recibe un `ReferencePicture` de
`lib/referencePhotos.ts`, con las direcciones públicas ya resueltas y el
crédito. **No añade CSS al sistema**: se compone con utilidades y el rótulo es
la píldora `orki-gallery__count`.

```ts
interface ReferencePhotoProps {
  picture: ReferencePicture // medium (o null), thumbnail, credit, sourcePhotoId
  scientificName: string // alt: «Foto de referencia de Cattleya maxima»
  variant?: 'figure' | 'viewer' | 'compact'
  title?: ReactNode // solo compact: «Así es su especie»
  fallback?: ReactNode // si la imagen no carga; por defecto, nada
  className?: string
}
```

- Siempre rotulada «Foto de referencia» y con su crédito visible
  (`ReferenceCreditText`): «Foto: autor, licencia[, reducida]. Ver el original
  en iNaturalist.», con la licencia enlazada a su texto legal en Creative
  Commons (`REFERENCE_LICENSES`) y los dos enlaces en otra pestaña.
- `figure` (ficha del catálogo, backoffice): la media (o la miniatura) hasta
  480 px de ancho (`max-w-[480px]`, `radius-lg`, fondo `color-neutral-50`),
  el rótulo arriba a la izquierda (`absolute left-space-2 top-space-2`) y el
  crédito debajo (`text-sm`, `color-neutral-700`).
- `viewer` (detalle de una planta sin fotos propias): lo mismo dentro del
  recuadro 4:3 de la galería (`orki-viewer__main` > `orki-viewer__photo`),
  que no cambia de tamaño al llegar la imagen.
- `compact` (registro): la miniatura de 88 px a la izquierda y, a la
  derecha, el título, el rótulo y el crédito, sobre `color-neutral-50`.
- La imagen lleva `width` y `height`, `loading="lazy"`, `decoding="async"` y
  `referrerPolicy="no-referrer"`. Si no carga, la pieza se retira entera (o
  pinta `fallback`).
- `ReferenceThumb`: la miniatura de 44 px de las filas del catálogo
  (decorativa, `alt=""`; el crédito va en el texto de la fila con
  `referenceCreditPlain`, sin enlaces porque la fila ya es uno). Con
  `reserve`, sin miniatura deja un hueco del mismo tamaño para alinear los
  nombres. `SpeciesRow` (`catalog/SearchResults.tsx`) la usa con sus props
  `reference` y `reserve`.

```tsx
<ReferencePhoto picture={species.reference} scientificName={species.scientificName} />
<ReferencePhoto picture={picture} scientificName={name} variant="compact" title="Así es su especie" />
```

Para pedirla con sesión, `useReferencePhoto(speciesId)` (`lib/useReferencePhoto.ts`):
una consulta por especie, recordada en memoria; ninguna sin conexión.

## Galería del detalle y visor (#183)

Para el detalle de una planta (`/coleccion/:id`). En `/muestra`, sección
«Detalle del ejemplar» (abre «Ver el detalle»): la ficha entera del #265 con
la galería de tres fotos en memoria, visor, fecha y nota, principal y orden,
notas editables (con un chip para simular un fallo) y «Gestionar planta».

### Ficha del ejemplar (#265)

Maqueta «Ficha de la planta» del #263. **No añade CSS al sistema**: se compone
con las piezas de siempre y utilidades.

- **Cabecera** (`Page` con `header`): `back` es «Mi colección» (para el
  lector, «Volver a Mi colección»: un `span.sr-only` «Volver a» y un espacio
  fuera, que en el `inline-flex` no se pinta pero separa las palabras del
  nombre accesible); el nombre en el `h1`; `meta` es `PlantMeta`
  (`detail/PlantDetailView.tsx`) y `actions`, «Editar planta»
  (`orki-btn--secondary`, a todo el ancho hasta 720 px por `orki-pagehead`).
- **`PlantMeta`**: un `dl` en fila con los términos en `sr-only` («Nombre»,
  «Identificador», «Tipo de planta», «Estado») y, como valores,
  `StatusBadge`, el identificador en negrita (`CAT-012`), el tipo y el
  estado. Cada dato lleva una raya `border-l color-neutral-200` y
  `px-space-3`; la lista se corre `-(space-3 + 1px)` dentro de un contenedor
  `overflow-hidden`, así el primero de cada línea (también al partirse a
  360 px) va sin raya. `PageHeader` pinta `meta` en un `p` si es texto y en un
  `div` (misma clase `orki-pagehead__meta`) si es un elemento.
- **Dos columnas** (`orki-detail`), la de la galería algo más ancha
  (`min-[721px]:grid-cols-[minmax(0,7fr)_minmax(0,6fr)]`, solo por encima de
  720 px para no pisar la columna única del sistema). A la derecha, «Datos de
  la planta» (`Panel` con un `dl` en rejilla `auto | 1fr`: término en
  `text-sm color-neutral-700`, valor en negrita; solo los datos opcionales
  con valor) y «Notas» (`detail/PlantNotes.tsx`). Debajo, a todo el ancho,
  la bitácora (`detail/PlantLogSection.tsx`, #267, ver abajo) y «Gestionar
  planta».
- **Enlaces discretos** al pie de «Datos de la planta»: «Ver la especie en el
  catálogo» (`book-open`) si tiene especie y «Completar datos» (`pencil`,
  `font-normal`) si falta algún dato opcional y hay conexión. Los dos con
  `orki-link -my-[10px] min-h-[44px]`.
- **Notas** (`PlantNotes`): `section.orki-panel` compuesta a mano (el título
  lleva su acción al lado). «Editar» (para el lector, «Editar notas») o
  «Añadir notas», `orki-link` con icono; al pulsarlo, un
  `textarea.orki-field__input` (6 filas, etiquetado por el título) con
  contador «N de 2000 caracteres» en `orki-field__hint`, error en
  `orki-field__error`, fallo del guardado en `orki-viewer__error` y
  «Cancelar» y «Guardar» con `orki-viewer__formactions`. Escape cancela; el
  foco vuelve a «Editar». El texto se pinta con `whitespace-pre-line`.
- **Gestionar planta**: `Collapsible` con `headingLevel={2}`, borde
  (`rounded-lg border border-neutral-200`) y el icono `settings` en el título;
  plegado al entrar. Dentro, `PlantActions`: cada acción con su frase en
  `text-sm color-neutral-700`, «Dar de baja» (o «Reactivar») secundario y
  «Eliminar planta» `danger-outline`, separados por una raya.
- **Sin conexión**: un solo motivo arriba (`role="status"`, `cloud-off`, sobre
  `color-neutral-50`) al que remiten por `aria-describedby` «Editar planta»,
  las notas, la galería (prop `reasonId`) y las acciones (prop `reasonId`).

### Bitácora del ejemplar (#267)

Maquetas «Ficha de la planta» (la sección) y «Nuevo registro de bitácora»
(el diálogo) del #263. **No añade CSS al sistema**: piezas de siempre y
utilidades. En `/muestra`, dentro de «Detalle del ejemplar».

- **Sección** (`detail/PlantLogSection.tsx`): `section` con una raya arriba
  (`border-t color-neutral-200`), el título «Bitácora» (`h2.orki-panel__title`)
  y «Añadir registro» (`Button variant="primary" icon="plus"`, la acción
  principal de la sección) en una fila; debajo, el filtro: un `select` con
  `orki-field__input`, `appearance-none` y el icono `chevron-down` encima
  (Safari ignora el alto de un `select` nativo y lo dejaba en 26 px), de
  48 px de alto, con la etiqueta «Filtrar por actividad» solo para el lector.
- **Registro** (`log/LogEntryItem.tsx`): `li > article` (con `tabIndex=-1`
  para recibir el foco tras borrar otro) con borde `color-neutral-200` y
  `radius-lg`, en rejilla: el icono del tipo en un círculo de 48 px
  (`color-secondary-soft`), el tipo (`text-sm` semibold
  `color-secondary-strong`), el título (`h3`) y, solo si existen, la
  descripción, «Floración observada» (icono `flower`) y la miniatura
  (`orki-viewer__thumb` de 72 px, abre `PhotoLightbox`); la fecha
  (`calendar` y `time`) a la derecha en escritorio y bajo el texto hasta
  720 px; la papelera (`trash-2`, 44 × 44, nombre «Eliminar el registro
  «…»»).
- **Estados:** vacío y filtro sin resultados en un recuadro discontinuo;
  error y fallo de «Cargar más» con `orki-viewer__notice` y «Reintentar»;
  sin conexión, el motivo con `cloud-off` sobre `color-neutral-50`, al que
  remiten «Añadir registro» y las papeleras. Los anuncios van a una región
  `role="status"` oculta.
- **Diálogo** (`log/AddLogEntryDialog.tsx`, sobre `Modal`): en escritorio,
  caja de 560 px como mucho con «Cerrar» (`x`, 44 px) arriba a la derecha;
  hasta 720 px, a pantalla completa (sin margen ni radio) con «Volver a la
  ficha» (`orki-link` con `arrow-left`) arriba. El título (`h2`,
  `font-display`) lleva encima el nombre en cursiva y el identificador
  («Cattleya adelinae · CAT-012»), dentro del mismo título accesible.
- **Grupos de opción única** del diálogo: radios nativos ocultos (`sr-only`)
  dentro de `label` con aspecto de tarjeta (borde de 1,5 px
  `color-neutral-200`, `radius-md`), con el anillo de foco por
  `has-[:focus-visible]`. Tipo de actividad: dos columnas de 56 px, con el
  icono del tipo; la elegida en `color-secondary-soft`, con borde
  `color-secondary-strong` y `circle-check`. Floración observada: tres
  columnas de 48 px, con un círculo de radio dibujado; la elegida rellena en
  `color-secondary-strong` con el texto claro.
- Iconos nuevos en el subconjunto (`components/ui/icons.ts`), los de la
  maqueta: `flask-conical` (nutrición), `scissors` (mantenimiento) y `clock`
  (la nota de la fecha). Riego usa `droplets` y sanidad, `shield`.
- Las acciones van al final del formulario, sin barras fijas: con el
  teclado del celular abierto se llega a ellas desplazando el diálogo. Al
  recibir el foco, cada campo se lleva a la vista dentro del diálogo
  (`log/reveal.ts`): entero si cabe, su parte de arriba si no, medido contra
  el área que de verdad se ve (`visualViewport`), también cuando el teclado
  la encoge. No todos los motores lo hacen solos: el WebKit de Linux dejaba
  un campo que ya asomaba visible al 40 %.

### Diseño del detalle: `orki-detail`

`div.orki-detail` > `div.orki-detail__media` (galería) + `div.orki-detail__info`
(`Panel` de datos y notas). En escritorio, dos columnas alineadas arriba (en la
ficha, la de la galería algo más ancha); hasta 720 px, una columna en el orden
del documento. Lo pinta `PlantDetailView` (props `gallery`, `notes`, `log` y
`manage`).

### Galería: `orki-viewer`

`detail/PlantGallery.tsx` (sabe de plantas: pide las miniaturas con
`usePlantImage` y escribe con los servicios que le pasan). Marcado:

```html
<section class="orki-viewer" aria-labelledby="…">
  <h2 class="sr-only">Fotos</h2>
  <div class="relative">
    <button class="orki-viewer__main aspect-[3/2] publico-estrecho:max-h-[240px]" aria-label="Ver en grande: Foto principal de …">
      <img class="orki-viewer__photo" alt="Foto principal de …" />
    </button>
    <span class="orki-gallery__count pointer-events-none absolute right-space-3 top-space-3"><span class="sr-only">Foto </span>1 de 3</span>
    <button aria-label="Foto anterior" aria-disabled="true">…</button>
    <button aria-label="Foto siguiente">…</button>
  </div>
  <div class="flex flex-wrap items-center">
    <ul class="orki-viewer__thumbs flex flex-wrap" aria-label="Elegir la foto que se ve">
      <li class="w-[64px] publico-estrecho:w-[48px]"><button class="orki-viewer__thumb" aria-pressed="true" aria-label="Foto principal"><img alt="" /></button></li>
    </ul>
    <button class="orki-link ml-auto">Editar fecha y nota</button>
  </div>
  <div class="orki-viewer__facts">
    <p class="orki-viewer__meta">Foto del 5 de octubre de 2026 <span class="orki-match">En flor</span></p>
    <p class="orki-viewer__note">…</p>
  </div>
  <div class="flex flex-wrap items-center">
    <a class="orki-link">Añadir o quitar fotos</a>
    <button class="orki-link" aria-expanded="false" aria-controls="…">Ordenar fotos</button>
  </div>
  <div class="orki-viewer__tools" id="…">Hacer principal, Mover antes, Mover después</div>
  <p class="orki-viewer__hint" id="…">motivo de los deshabilitados</p>
  <p class="orki-viewer__status" role="status"></p>
</section>
```

- Ficha (#265): el título «Fotos» solo para el lector; la foto en 3:2 (hasta
  720 px, como mucho 240 px de alto); con más de una foto, la posición
  («1 de 3», la píldora `orki-gallery__count`) sobre la esquina y las flechas
  «Foto anterior» y «Foto siguiente» sobre los lados (44 px, `rounded-pill`,
  `color-neutral-0` con borde; en los extremos `aria-disabled` sobre
  `color-neutral-50`, sin dar la vuelta, como el visor). «Editar fecha y nota»
  junto a las miniaturas; «Hacer principal», «Mover antes» y «Mover después»
  dentro de «Ordenar fotos» (un botón de despliegue con `aria-expanded`),
  junto a «Añadir o quitar fotos». Con una sola foto no hay posición,
  flechas, miniaturas ni orden.
- Sin fotos, un estado vacío compacto: `ReferencePhoto variant="compact"`
  («Así es su especie») si su especie tiene foto de referencia, o el marcador
  `sin-foto.svg` de 64 px con «Aún no tienes fotos de esta planta.», y
  «Añadir fotos» (`orki-btn--secondary`).

- Foto grande 4:3 (3:2 en la ficha) sobre `color-neutral-50`, `radius-lg`, entera
  (`object-fit: contain`); sin foto, `orki-viewer__photo--empty` con el
  marcador `sin-foto.svg`. Es siempre el mismo botón (el foco vuelve a él al
  cerrar el visor).
- Miniaturas en seis columnas (mínimo 44 px de alto), recortadas; la elegida
  con borde de 3 px `color-secondary-strong`.
- Hueco de una foto que no está (sin conexión o que no cargó):
  `span.orki-viewer__missing` con `cloud-off` y «Disponible con conexión» (en
  la miniatura, solo el icono y el texto en su nombre). Nunca una imagen rota.
- Avisos: `orki-viewer__notice` (neutro, con icono y, si aplica,
  «Reintentar») y `orki-viewer__error` (`role="alert"`, `color-danger-soft`).
- Acciones (`orki-viewer__tools`): en fila; hasta 720 px, rejilla de dos
  columnas con las dos primeras a todo el ancho.
- Formulario de fecha y nota (`orki-viewer__form`, con `__formtitle` h3 y
  `__formactions`): `TextField type="date"`, un `textarea.orki-field__input`
  con contador en `orki-field__hint`, `Chip` «En flor», y «Cancelar» y
  «Guardar» (principal) a la derecha; hasta 720 px, uno sobre otro con
  «Guardar» arriba.

### `PhotoLightbox` (`components/ui/PhotoLightbox.tsx`)

Visor a pantalla completa sobre `Modal` (foco atrapado, Escape, foco devuelto).

```ts
interface PhotoLightboxProps {
  title: string // nombre del diálogo: «Fotos de Cattleya maxima»
  count: number
  index: number // la que se ve, desde 0
  onIndexChange: (index: number) => void
  onClose: () => void
  children: ReactNode // la imagen: <img className="orki-lightbox__photo" alt="…">
  caption?: ReactNode // fecha y nota (PhotoFacts)
}
```

- Fondo `color-neutral-900`, texto y anillo de foco `color-neutral-0`.
  Título y «Foto 2 de 4» (`aria-live="polite"`) arriba a la izquierda,
  «Cerrar» (48 px, primer foco) arriba a la derecha, la imagen entera en el
  centro y el texto debajo (con su propio desplazamiento si es largo).
- «Foto anterior» y «Foto siguiente» (48 px, a los lados de la imagen), las
  flechas ← y → del teclado y deslizar el dedo (más de 48 px en horizontal).
  En los extremos, `aria-disabled` sobre `color-neutral-700`; no da la vuelta.
  Con una sola foto no aparecen.
- No sabe de dónde salen las imágenes: quien lo usa decide qué descargar (el
  detalle pide la foto completa solo aquí y muestra la miniatura mientras
  tanto).
- Clases: `orki-lightbox` (capa), `__panel`, `__title`, `__count`, `__close`,
  `__stage`, `__photo`, `__nav` (`--previous`, `--next`), `__notice`,
  `__caption`.

## Objetivos táctiles (#174)

Todo control (enlace, botón, campo, casilla, pestaña, chip) mide al menos
44 × 44 px de área pulsable, también a 360 px. Las piezas del design system ya
lo cumplen (`orki-btn`, `orki-chip`, `orki-appbar__tab`,
`orki-pagehead__back`, `orki-search__clear`…); lo que hay que vigilar son los
enlaces sueltos con `orki-link` (24 px de alto) o con utilidades de texto.

- **Agrandar sin mover nada**: `min-h-[44px]` (o `min-w-[44px]`) y un margen
  negativo de la mitad de lo que crece, así ocupa en la maqueta lo mismo que
  antes. `orki-link` ya es `inline-flex` con `items-center`:
  `className="orki-link -my-[10px] min-h-[44px]"` (24 → 44 px). Lo usan
  «Volver al inicio» de las páginas de texto, el género de la ficha del
  catálogo (`-my-[9px]`, 26 px), el logotipo y «Privacidad» de las pantallas
  de acceso y el logotipo de la barra hasta 720 px
  (`publico-estrecho:-mx-[8px] publico-estrecho:min-w-[44px]`, la flor mide
  28 px de ancho).
- **Acción de `QueryAnswer`** («Ver en mi colección»): `orki-link
orki-answer__action min-h-[44px] publico-estrecho:-mt-[2px]
publico-estrecho:-mb-[10px]` (a la derecha no cambia nada; debajo, el margen
  descuenta lo que crece).
- **Casillas en una tabla** (backoffice, «Especies»): la casilla sigue de
  24 px; la envuelve una `<label>` que ocupa la celda (`flex min-h-[44px]
w-full justify-center px-space-3`, la celda sin relleno), así la fila no
  crece y pulsar cerca de la casilla la marca. El nombre accesible sigue en el
  `aria-label` de la casilla y el foco, en la casilla.

`e2e/objetivos-tactiles.spec.ts` recorre a 360 px la portada, el catálogo (con
su índice, una letra, una búsqueda, un género y una ficha), créditos,
privacidad, las pantallas de acceso, «Mi colección» en cuadrícula y en lista
con los filtros abiertos, el menú «Tu cuenta», el registro, la edición,
«¿Ya la tengo?», el detalle con galería y el visor (y, desde el #265, la ficha
con «Ordenar fotos», las notas en edición y «Gestionar planta» abiertos),
«Tu cuenta» y el
backoffice (especies, detalle y propuestas), y las barras a 360, 390 y
1440 px. Falla con la lista de los controles de menos de 44 px que no sean
una de estas **excepciones** (`EXCEPCIONES` en la prueba):

| Excepción                                                          | Dónde                                                                                                                         | Motivo                                                                                                                                                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enlace dentro de un texto                                          | Licencia y DOI del catálogo y de las fotos de referencia, «Ver el original en iNaturalist», créditos, privacidad, pie del backoffice | WCAG 2.5.8 exime los objetivos dentro de una frase: su tamaño lo marca la línea de texto. La prueba lo reconoce porque el enlace está en un `p`, `li`, `dd`, `figcaption` o `small` con más texto que el suyo.          |
| Nombre de especie en la tabla del backoffice (`scientific-name`)   | Backoffice, «Especies»                                                                                                        | Herramienta interna de escritorio: es el texto de la celda (21 px en una fila de 45) y agrandarlo cambiaría la tabla. Cumple AA (24 px por el espaciado). La casilla de la misma fila mide 48 × 44.                      |

No son excepciones, porque su área pulsable es mayor que la caja que se ve:
los enlaces estirados de las tarjetas (`orki-card__link`, cuyo `::after` cubre
la tarjeta; la prueba mide la tarjeta), las casillas con etiqueta (se mide la
etiqueta) y «Saltar al contenido» (1 px hasta que recibe el foco; no se mide).
Las casillas de la pestaña «Géneros» y los botones de opción de los diálogos
del backoffice (fusionar especies, foto de referencia) llevan la etiqueta con
su texto al lado, que también es pulsable; no los recorre la prueba.

## Contraste

Todos los pares usados están en `styles/contrast.ts` (los comprueba
`contrast.test.ts` y los enseña `/muestra`). Si una pantalla combina colores
de otra forma, añade el par ahí.
