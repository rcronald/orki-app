import { useId, useMemo } from 'react'
import { useParams } from 'react-router'
import { Page } from '../components/Page.tsx'
import { Panel } from '../components/ui/Panel.tsx'
import { PlantGallery } from '../detail/PlantGallery.tsx'
import {
  PlantDetailView,
  PlantMeta,
  PlantName,
} from '../detail/PlantDetailView.tsx'
import type { PlantGallery as PlantGalleryData } from '../detail/usePlantGallery.ts'
import { LogEntryItem } from '../log/LogEntryItem.tsx'
import { plantDetailPath } from '../routes/paths.ts'
import {
  BackLink,
  CollectorsError,
  CollectorsLoading,
  CollectorsNotFound,
  OwnerNotice,
} from './CollectorsStates.tsx'
import { getPublicPlant, type PublicPlant } from './data.ts'
import { collectorPath } from './paths.ts'
import { COLLECTORS_TEXT } from './texts.ts'
import { usePublicRead } from './usePublicRead.ts'

const NOTHING = () => {}

/** La bitácora en lectura: los registros, sin «Añadir» ni «Eliminar». */
function PublicLog({ data }: { data: PublicPlant }) {
  const titleId = useId()
  const { logEntries, logEntryCount } = data
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-space-4 border-t border-neutral-200 pt-space-5"
    >
      <h2 id={titleId} className="orki-panel__title">
        {COLLECTORS_TEXT.log}
      </h2>
      {logEntries.length === 0 ? (
        <p className="text-md text-neutral-700">{COLLECTORS_TEXT.logEmpty}</p>
      ) : (
        <>
          <ol
            className="flex flex-col gap-space-3"
            aria-label={COLLECTORS_TEXT.logLabel}
          >
            {logEntries.map((entry) => (
              <LogEntryItem key={entry.id} entry={entry} canDelete={false} />
            ))}
          </ol>
          {logEntryCount > logEntries.length && (
            <p className="text-sm text-neutral-700">
              {COLLECTORS_TEXT.logPartial(logEntries.length, logEntryCount)}
            </p>
          )}
        </>
      )}
    </section>
  )
}

/** Las notas en lectura; sin notas, nada. */
function PublicNotes({ notes }: { notes: string | null }) {
  if (notes === null) return null
  return (
    <Panel title={COLLECTORS_TEXT.notes}>
      <p className="orki-panel__text whitespace-pre-line [overflow-wrap:anywhere]">
        {notes}
      </p>
    </Panel>
  )
}

/** La ficha con sus datos ya leídos. */
function PlantSheet({ data }: { data: PublicPlant }) {
  const { plant, photos } = data
  // Todas las fotos, ya leídas: la galería no tiene nada que recargar.
  const gallery = useMemo<PlantGalleryData>(
    () => ({
      photos,
      known: true,
      load: { status: 'ready' },
      reload: NOTHING,
      replace: NOTHING,
    }),
    [photos],
  )
  return (
    <PlantDetailView
      plant={plant}
      canEdit={false}
      notice={
        <OwnerNotice
          plantIds={[plant.id]}
          to={plantDetailPath(plant.id)}
          link={COLLECTORS_TEXT.ownerPlantLink}
        />
      }
      gallery={
        <PlantGallery
          plant={plant}
          gallery={gallery}
          readOnly={null}
          viewOnly
        />
      }
      notes={<PublicNotes notes={plant.notes} />}
      log={<PublicLog data={data} />}
    />
  )
}

// Ficha de una planta de una colección pública
// (/coleccionistas/<dirección>/<planta>, #373): la misma ficha de «Mi
// colección» (PlantDetailView) en lectura: galería completa con el visor,
// datos (color de la flor incluido), notas y bitácora, sin ningún control de
// edición, ni para el dueño (para él, solo el enlace a la planta en «Mi
// colección»). Si la planta no existe, no es de esa colección, ya no está
// activa o la colección dejó de ser pública, «Planta no encontrada».
export default function PublicPlantPage() {
  const { slug = '', plantId = '' } = useParams()
  const read = usePublicRead(`planta:${slug}:${plantId}`, (signal) =>
    getPublicPlant(slug, plantId, { signal }),
  )
  const data = read.status === 'success' ? read.data : null
  const back = (
    <BackLink to={collectorPath(data?.collector.slug ?? slug)}>
      {data
        ? COLLECTORS_TEXT.backToCollection(data.collector.name)
        : COLLECTORS_TEXT.backToAnyCollection}
    </BackLink>
  )

  if (read.status === 'success' && data === null) {
    return (
      <Page
        title={COLLECTORS_TEXT.plantNotFoundTitle}
        width="wide"
        header={{ art: false, back }}
      >
        <CollectorsNotFound
          text={COLLECTORS_TEXT.plantNotFound}
          to={collectorPath(slug)}
          action={COLLECTORS_TEXT.backToAnyCollection}
        />
      </Page>
    )
  }

  if (data === null) {
    return (
      <Page
        title={
          read.status === 'error'
            ? COLLECTORS_TEXT.failedTitle
            : COLLECTORS_TEXT.plantLoading
        }
        width="wide"
        header={{ art: false, back }}
      >
        {read.status === 'error' ? (
          <CollectorsError reason={read.reason} onRetry={read.retry} />
        ) : (
          <CollectorsLoading>{COLLECTORS_TEXT.plantLoading}</CollectorsLoading>
        )}
      </Page>
    )
  }

  return (
    <Page
      title={data.plant.displayName}
      heading={<PlantName plant={data.plant} />}
      width="wide"
      header={{ art: false, meta: <PlantMeta plant={data.plant} />, back }}
    >
      <PlantSheet data={data} />
    </Page>
  )
}
