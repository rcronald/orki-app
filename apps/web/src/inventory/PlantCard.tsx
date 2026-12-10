import { lazy, memo, Suspense, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { flowerColorSwatchStyle } from '../collection/flower-color.ts'
import { FLOWER_COLOR_LABEL, PLANT_TYPE_LABEL } from '../collection/labels.ts'
import type { CollectionPlant } from '../collection/model.ts'
import { CollectionCard } from '../components/ui/CollectionCard.tsx'
import { MenuButton } from '../components/ui/MenuButton.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'
import { formatCalendarDate } from '../detail/format.ts'
import { FROM_INVENTORY } from '../detail/navigation.ts'
import { plantDetailPath } from '../routes/paths.ts'
import { plantValidationStatus } from './plant-display.ts'
import type { InventoryView } from './preferences.ts'
import { usePlantThumbnail } from './usePlantThumbnail.ts'

const PlantPreviewModal = lazy(() => import('./PlantPreviewModal.tsx'))

interface PlantCardProps {
  plant: CollectionPlant
  view: InventoryView
  headingLevel: 2 | 3
  /**
   * Colecciones públicas (#373): la tarjeta en lectura, que lleva a esta
   * dirección (la ficha pública) y no tiene acciones.
   */
  publicPath?: string
}

// Tarjeta de una planta del inventario (CollectionCard, #208): foto o el
// marcador sin foto, nombre (en cursiva si es del catálogo; el ingresado, sin
// cursiva, si está por validar), apodo y ubicación si los hay, e insignia solo
// cuando el nombre pide atención: «Nombre por validar» o «No identificable».
// Con más de una foto, el número sobre la esquina de la foto (#181).
// Bajo el apodo, las características de la especie enlazada (#356), en dos
// líneas, y las notas del ejemplar, en una si hay características.
// Las validadas no llevan insignia: es lo normal. La miniatura se pide solo
// cuando la tarjeta está cerca de la pantalla (usePlantThumbnail).
//
// Es la entrada al detalle (#16): el nombre del encabezado es un enlace
// (orki-card__link), que es también el nombre accesible de la tarjeta, y su
// ::after cubre la tarjeta entera, así que se puede tocar en cualquier parte
// (también la foto); el anillo de foco va por dentro del borde. Lleva en el
// estado de la navegación que se llegó desde el inventario: "Volver" en el
// detalle es entonces "atrás" y recupera la búsqueda, los filtros y la
// posición. Va con memo: escribir en el buscador no vuelve a pintar las
// tarjetas que siguen igual.
export const PlantCard = memo(function PlantCard({
  plant,
  view,
  headingLevel,
  publicPath,
}: PlantCardProps) {
  const ref = useRef<HTMLElement>(null)
  const [preview, setPreview] = useState<'detail' | 'bloom' | null>(null)
  const photo = usePlantThumbnail(plant, ref)
  const status = plantValidationStatus(plant)
  const detailPath = publicPath ?? plantDetailPath(plant.id)
  return (
    <>
      <CollectionCard
        ref={ref}
        className="h-full"
        layout={view}
        headingLevel={headingLevel}
        scientificName={plant.displayName}
        nameStyle={plant.displayNameIsScientific ? 'scientific' : 'plain'}
        nickname={plant.nickname ?? undefined}
        location={plant.location ?? undefined}
        characteristics={plant.species?.characteristics ?? undefined}
        notes={plant.notes ?? undefined}
        notice={
          plant.publicHiddenReason
            ? `Oculta de lo público. Motivo: ${plant.publicHiddenReason}`
            : undefined
        }
        flowerColor={
          plant.flowerColor ? FLOWER_COLOR_LABEL[plant.flowerColor] : undefined
        }
        flowerColorSwatch={
          plant.flowerColor
            ? flowerColorSwatchStyle(plant.flowerColor)
            : undefined
        }
        acquisitionDate={{
          value: plant.acquiredOn,
          label: formatCalendarDate(plant.acquiredOn, 'short'),
        }}
        badge={
          status === 'validated' ? undefined : <StatusBadge status={status} />
        }
        typeLabel={PLANT_TYPE_LABEL[plant.type]}
        genus={plant.genus.name}
        photo={photo}
        photoCount={plant.photoCount}
        actions={
          publicPath === undefined && (
            <MenuButton
              hideChevron
              className="z-[3] shrink-[0]"
              buttonClassName="grid size-[44px] min-h-[44px] place-items-center p-[0]"
              popupClassName="min-w-[0] max-w-[min(200px,calc(50vw_-_var(--space-6)))]"
              items={[
                {
                  kind: 'action',
                  label: 'Ver detalle de especie',
                  icon: 'book-open',
                  onSelect: () => setPreview('detail'),
                },
                {
                  kind: 'action',
                  label: 'Ver floración de especie',
                  icon: 'flower',
                  onSelect: () => setPreview('bloom'),
                },
              ]}
            >
              <span aria-hidden="true" className="text-[24px]">
                ⋮
              </span>
              <span className="sr-only">Opciones de {plant.displayName}</span>
            </MenuButton>
          )
        }
        renderName={(name: ReactNode) => (
          <Link
            to={detailPath}
            state={publicPath === undefined ? FROM_INVENTORY : undefined}
            className="orki-card__link"
          >
            {name}
          </Link>
        )}
      />
      {preview !== null && (
        <Suspense fallback={null}>
          <PlantPreviewModal
            plant={plant}
            view={preview}
            onClose={() => setPreview(null)}
          />
        </Suspense>
      )}
    </>
  )
})
