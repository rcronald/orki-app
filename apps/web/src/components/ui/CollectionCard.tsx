import {
  useId,
  useRef,
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
} from 'react'
import sinFoto from '../../assets/sin-foto.svg?inline'
import { Icon } from './Icon.tsx'
import { ScientificName } from './ScientificName.tsx'
import type { SpecimenPhoto } from './SpecimenCard.tsx'

export type CollectionCardProps = Omit<
  ComponentPropsWithRef<'article'>,
  'children'
> & {
  /** Nombre del ejemplar: el científico o, con nameStyle="plain", el ingresado. */
  scientificName: string
  /**
   * scientific (por defecto): cursiva de nomenclatura en font-display.
   * plain: texto en la fuente de cuerpo, para un nombre por validar.
   */
  nameStyle?: 'scientific' | 'plain'
  /** Segunda línea opcional: el apodo. */
  nickname?: ReactNode
  /**
   * Insignia opcional, solo si aplica (por ejemplo <StatusBadge
   * status="pending" />); la tarjeta no decide cuándo.
   */
  badge?: ReactNode
  /** Ubicación, con el icono map-pin; sin ella no hay fila. */
  location?: ReactNode
  /**
   * Características de la especie enlazada (#356), antes de las notas y
   * recortadas a dos líneas (el texto completo está en el detalle). Con
   * ellas, las notas quedan en una línea; sin ellas, ni fila ni hueco.
   */
  characteristics?: string
  /** Notas del ejemplar: dos líneas, o una si hay características. */
  notes?: string
  /**
   * Aviso de la planta, tras las notas y en dos líneas como mucho: que el
   * equipo la ocultó de lo público y por qué (#379).
   */
  notice?: string
  /** Nombre del color principal de la flor; sin él, ni fila ni hueco. */
  flowerColor?: string
  /**
   * Muestra del color (#364): el estilo de un círculo de 16 px que sustituye
   * al icono de la flor, junto al nombre. Decorativa: el nombre va al lado.
   */
  flowerColorSwatch?: CSSProperties
  acquisitionDate?: { value: string; label: string }
  /**
   * Identificador del ejemplar («PHA-001», #292): una línea discreta bajo el
   * nombre, que el lector lee como «Identificador PHA-001.» en la
   * descripción de la tarjeta (el nombre sigue siendo el del encabezado). Sin
   * él, nada.
   */
  code?: string
  /** Sin foto se muestra el marcador sin-foto.svg del sistema. */
  photo?: SpecimenPhoto
  typeLabel?: string
  genus?: string
  /**
   * Número de fotos de la planta. Con más de una, un indicador sobre la
   * esquina de la foto (icono image y el número) y «N fotos» como
   * descripción de la tarjeta; con 0 o 1, nada.
   */
  photoCount?: number
  /** Nivel del encabezado del nombre; h3 por defecto. */
  headingLevel?: 2 | 3 | 4
  /** grid (por defecto): foto 3:2 arriba. list: miniatura a la izquierda. */
  layout?: 'grid' | 'list'
  /**
   * Envuelve el nombre en un enlace al detalle. Con la clase
   * orki-card__link, el enlace cubre toda la tarjeta (también la foto) y el
   * anillo de foco rodea la tarjeta.
   */
  actions?: ReactNode
  renderName?: (name: ReactNode) => ReactNode
}

const DETAIL_CLASS =
  'flex items-center gap-space-1 text-sm text-neutral-700 wrap-anywhere'
const NO_PHOTO_ALT = 'Sin foto'
const TAG_CLASS =
  'block max-w-full wrap-anywhere rounded-pill px-space-2 py-space-1 text-xs font-semibold text-secondary-strong'

// Tarjeta de ejemplar de «Mi colección» (#206): borde fino color-neutral-200
// sobre color-neutral-0, radius-lg y sin sombra (orki-card orki-card--outline,
// un modificador de orki-card, que siguen usando el detalle y la muestra).
// Foto 3:2, nombre en cursiva font-display, apodo, insignia opcional y la fila
// de ubicación con map-pin. layout="list" (orki-card--row) es la fila de la
// vista en lista: miniatura de 96 px a la izquierda y el texto a la derecha.
export function CollectionCard({
  scientificName,
  nameStyle = 'scientific',
  nickname,
  badge,
  location,
  characteristics,
  notes,
  notice,
  flowerColor,
  flowerColorSwatch,
  acquisitionDate,
  code,
  photo,
  typeLabel,
  genus,
  photoCount = 0,
  headingLevel = 3,
  layout = 'grid',
  renderName,
  actions,
  className,
  onPointerMove,
  onPointerLeave,
  ...props
}: CollectionCardProps) {
  const photoFrameRef = useRef<HTMLDivElement>(null)
  const headingId = useId()
  const photoCountId = useId()
  const codeId = useId()
  const showPhotoCount = photoCount > 1
  const describedBy =
    [code != null && codeId, showPhotoCount && photoCountId]
      .filter(Boolean)
      .join(' ') || undefined
  const Heading = `h${headingLevel}` as const
  const classes = [
    // «a» y no «.orki-card__link»: en una variante arbitraria de Tailwind el
    // guion bajo es un espacio, y el selector con «__» no llegaba a aplicarse.
    'orki-card orki-card--outline group [&_a::after]:z-[2]',
    layout === 'list' && 'orki-card--row',
    actions &&
      'has-[[aria-expanded=true]]:z-[10] has-[[aria-expanded=true]]:overflow-visible!',
    className,
  ]
    .filter(Boolean)
    .join(' ')
  const name =
    nameStyle === 'plain' ? (
      scientificName
    ) : (
      <ScientificName name={scientificName} />
    )

  return (
    <article
      aria-labelledby={headingId}
      aria-describedby={describedBy}
      {...props}
      className={classes}
      onPointerMove={(event) => {
        onPointerMove?.(event)
        if (event.pointerType !== 'mouse' || !photo?.src) return
        const frame = photoFrameRef.current
        if (!frame) return
        // El enlace cubre la tarjeta. Las coordenadas distinguen la foto del texto.
        const { left, right, top, bottom } = frame.getBoundingClientRect()
        const { clientX, clientY } = event
        event.currentTarget.toggleAttribute(
          'data-photo-hover',
          clientX >= left &&
            clientX < right &&
            clientY >= top &&
            clientY < bottom,
        )
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event)
        event.currentTarget.removeAttribute('data-photo-hover')
      }}
    >
      <div
        ref={photoFrameRef}
        className={
          layout === 'grid'
            ? 'relative overflow-hidden rounded-t-lg'
            : 'flex shrink-[0] overflow-hidden rounded-l-lg'
        }
      >
        <img
          className="orki-card__photo motion-safe:[transition:scale_.2s_cubic-bezier(.4,0,.2,1)] motion-safe:group-data-[photo-hover]:scale-[1.04]"
          src={photo?.src ?? sinFoto}
          alt={photo?.alt ?? NO_PHOTO_ALT}
          loading="lazy"
          decoding="async"
        />
        {(typeLabel || genus) && (
          <div className="pointer-events-none absolute z-[1] inset-x-space-2 top-space-2 flex items-start justify-between gap-space-1">
            <span className="min-w-[0]">
              {typeLabel && (
                <span className={`${TAG_CLASS} bg-secondary-soft`}>
                  {typeLabel}
                </span>
              )}
            </span>
            {genus && (
              <span
                className={`${TAG_CLASS} min-w-[0] truncate bg-neutral-0`}
                title={genus}
              >
                {genus}
              </span>
            )}
          </div>
        )}
        {badge != null && (
          <div
            className={`pointer-events-none absolute z-[1] bottom-space-2 left-space-2 ${layout === 'list' ? 'max-w-[80px] [&_.orki-badge]:px-space-1 [&_.orki-badge_svg]:hidden' : showPhotoCount ? 'right-[60px]' : 'right-space-2'}`}
          >
            {badge}
          </div>
        )}
        {showPhotoCount && (
          <span className="orki-count pointer-events-none absolute z-[1] right-space-2 bottom-space-2 grid-flow-col gap-space-1 px-space-2 shadow-[0_0_0_2px_var(--color-neutral-0)]">
            <Icon name="image" className="size-[14px]" />
            <span aria-hidden="true">{photoCount}</span>
            <span id={photoCountId} className="sr-only">
              {photoCount} fotos
            </span>
          </span>
        )}
      </div>
      <div
        className={[
          'orki-card__body grow bg-[#fff]',
          layout === 'grid' ? 'rounded-b-lg' : 'rounded-r-lg',
          layout === 'list' && genus && 'pt-[var(--space-6)]!',
          layout === 'list' && showPhotoCount && 'pb-[var(--space-6)]!',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="flex w-full items-start justify-between gap-space-1">
          <Heading
            id={headingId}
            className={
              nameStyle === 'plain'
                ? 'orki-card__name font-body not-italic'
                : 'orki-card__name text-secondary-strong'
            }
          >
            {renderName ? renderName(name) : name}
          </Heading>
          {actions}
        </div>
        {code != null && (
          <p className="orki-card__meta mt-[0]">
            {/* El espacio fuera del rótulo: dentro, el cálculo del texto
                accesible lo recorta y se leería «IdentificadorPHA-001». */}
            <span className="sr-only">Identificador</span> {code}
            {/* La descripción, de una pieza: armada con los trozos de
                arriba, los navegadores la leen «PHA-001 .» o sin punto. */}
            <span id={codeId} hidden>
              {`Identificador ${code}.`}
            </span>
          </p>
        )}
        {nickname != null && (
          <p className="orki-card__common font-semibold">{nickname}</p>
        )}
        {characteristics && (
          <p className="orki-card__meta line-clamp-2">
            <span className="sr-only">Características de la especie: </span>
            {characteristics}
          </p>
        )}
        {notes && (
          <p
            className={`orki-card__meta ${characteristics ? 'max-w-full truncate' : 'line-clamp-2'}`}
          >
            {notes}
          </p>
        )}
        {notice && (
          <p className="orki-card__meta line-clamp-2 font-semibold">{notice}</p>
        )}
        {(flowerColor || acquisitionDate || location != null) && (
          <div className="mt-space-2 flex w-full grow flex-col border-t border-neutral-200 pt-space-2">
            {flowerColor && (
              <p className={`${DETAIL_CLASS} font-semibold`}>
                {flowerColorSwatch ? (
                  <span
                    aria-hidden="true"
                    className="size-[16px] shrink-[0] rounded-pill"
                    style={flowerColorSwatch}
                  />
                ) : (
                  <Icon name="flower" className="size-[16px] shrink-[0]" />
                )}
                <span className="sr-only">Color de la flor: </span>
                {flowerColor}
              </p>
            )}
            {(location != null || acquisitionDate) && (
              <div
                className={`mt-auto flex items-end gap-space-2${flowerColor ? ' pt-space-1' : ''}`}
              >
                {location != null && (
                  <p className="orki-card__place m-[0] min-w-[0] text-xs">
                    <Icon name="map-pin" className="size-[14px]" />
                    <span className="sr-only">Ubicación: </span>
                    {location}
                  </p>
                )}
                {acquisitionDate && (
                  <p
                    className={`${DETAIL_CLASS} ml-auto min-w-[0] text-right text-xs`}
                  >
                    <Icon name="calendar" className="size-[14px] shrink-[0]" />
                    <span className="sr-only">Fecha de adquisición: </span>
                    <time dateTime={acquisitionDate.value}>
                      {acquisitionDate.label}
                    </time>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
