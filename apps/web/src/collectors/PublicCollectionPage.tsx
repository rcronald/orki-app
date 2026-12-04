import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Pager } from '../catalog/Pager.tsx'
import { readPage } from '../catalog/paths.ts'
import { Page } from '../components/Page.tsx'
import { PlantCard } from '../inventory/PlantCard.tsx'
import { VIEW_CLASSES } from '../inventory/view-classes.ts'
import {
  BackLink,
  CollectorsError,
  CollectorsLoading,
  CollectorsNotFound,
  OwnerNotice,
} from './CollectorsStates.tsx'
import { getPublicCollection } from './data.ts'
import { collectorPath, collectorPlantPath, collectorsPath } from './paths.ts'
import { COLLECTORS_TEXT, specimensText } from './texts.ts'
import { usePublicRead } from './usePublicRead.ts'

// La colección de un coleccionista (/coleccionistas/<dirección>, #373): sus
// plantas activas con las mismas tarjetas de «Mi colección» (PlantCard) en
// cuadrícula, sin acciones, de 48 en 48 (?pagina=), de la más reciente a la
// más antigua. Cada tarjeta lleva a la ficha pública. Si la dirección no
// existe o la colección dejó de ser pública, «Colección no encontrada».
export default function PublicCollectionPage() {
  const { slug = '' } = useParams()
  const [searchParams] = useSearchParams()
  const requested = readPage(searchParams)
  const navigate = useNavigate()
  const read = usePublicRead(`coleccion:${slug}:${requested}`, (signal) =>
    getPublicCollection(slug, requested, { signal }),
  )
  const listHeadingRef = useRef<HTMLHeadingElement>(null)
  const data = read.status === 'success' ? read.data : null

  // La página que de verdad se muestra, en la dirección.
  useEffect(() => {
    if (data && data.plants.length > 0 && data.page !== requested) {
      void navigate(collectorPath(slug, data.page), { replace: true })
    }
  }, [data, requested, slug, navigate])

  // Al pasar de página (no al abrir), el foco al título de la lista.
  const lastShown = useRef<number | null>(null)
  useEffect(() => {
    if (!data) return
    if (lastShown.current !== null && lastShown.current !== data.page) {
      listHeadingRef.current?.focus()
    }
    lastShown.current = data.page
  }, [data])

  // Mientras llega otra página, la cabecera sigue con el coleccionista.
  const [held, setHeld] = useState(data)
  if (data !== null && data !== held) setHeld(data)
  const header = data ?? (held?.collector.slug === slug ? held : null)

  if (read.status === 'success' && data === null) {
    return (
      <Page
        title={COLLECTORS_TEXT.collectionNotFoundTitle}
        width="wide"
        header={{
          art: false,
          back: (
            <BackLink to={collectorsPath()}>{COLLECTORS_TEXT.back}</BackLink>
          ),
        }}
      >
        <CollectorsNotFound
          text={COLLECTORS_TEXT.collectionNotFound}
          to={collectorsPath()}
          action={COLLECTORS_TEXT.back}
        />
      </Page>
    )
  }

  const name = header?.collector.name ?? null
  return (
    <Page
      title={name ?? COLLECTORS_TEXT.title}
      width="wide"
      header={{
        meta:
          header === null
            ? undefined
            : header.pageCount > 1
              ? `${specimensText(header.collector.plantCount)} · ${COLLECTORS_TEXT.page(header.page, header.pageCount)}`
              : specimensText(header.collector.plantCount),
        back: <BackLink to={collectorsPath()}>{COLLECTORS_TEXT.back}</BackLink>,
      }}
    >
      {read.status === 'error' ? (
        <CollectorsError reason={read.reason} onRetry={read.retry} />
      ) : data === null ? (
        <CollectorsLoading>
          {COLLECTORS_TEXT.collectionLoading}
        </CollectorsLoading>
      ) : (
        <div className="flex flex-col gap-space-4">
          <OwnerNotice plantIds={data.plants.map((plant) => plant.id)} />
          <section
            aria-labelledby="coleccion-publica-plantas"
            className="flex flex-col gap-space-4"
          >
            <h2
              id="coleccion-publica-plantas"
              ref={listHeadingRef}
              tabIndex={-1}
              className="sr-only"
            >
              {COLLECTORS_TEXT.collectionLabel(data.collector.name)}
              {data.pageCount > 1 &&
                `, ${COLLECTORS_TEXT.page(data.page, data.pageCount).toLowerCase()}`}
            </h2>
            {data.plants.length === 0 ? (
              <p className="text-md text-neutral-700">
                {COLLECTORS_TEXT.collectionEmpty}
              </p>
            ) : (
              <ul className={VIEW_CLASSES.grid}>
                {data.plants.map((plant) => (
                  <li key={plant.id} className="min-w-[0]">
                    <PlantCard
                      plant={plant}
                      view="grid"
                      headingLevel={3}
                      publicPath={collectorPlantPath(
                        data.collector.slug,
                        plant.id,
                      )}
                    />
                  </li>
                ))}
              </ul>
            )}
            <Pager
              page={data.page}
              pageCount={data.pageCount}
              pathFor={(target) => collectorPath(data.collector.slug, target)}
              label={COLLECTORS_TEXT.collectionPagesLabel(data.collector.name)}
            />
          </section>
        </div>
      )}
    </Page>
  )
}
