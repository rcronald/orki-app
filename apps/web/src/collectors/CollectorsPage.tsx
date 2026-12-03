import { useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import sinFoto from '../assets/sin-foto.svg?inline'
import { readPage } from '../catalog/paths.ts'
import { Page } from '../components/Page.tsx'
import { CollectionCard } from '../components/ui/CollectionCard.tsx'
import { VIEW_CLASSES } from '../inventory/view-classes.ts'
import { Pager } from '../catalog/Pager.tsx'
import { useNearViewport, usePlantImage } from '../photos/usePlantImage.ts'
import { PATHS } from '../routes/paths.ts'
import { CollectorsError, CollectorsLoading } from './CollectorsStates.tsx'
import { listPublicCollectors, type PublicCollector } from './data.ts'
import { collectorPath, collectorsPath } from './paths.ts'
import { collectorsCountText, COLLECTORS_TEXT, specimensText } from './texts.ts'
import { usePublicRead } from './usePublicRead.ts'

/**
 * Un coleccionista: su nombre (el enlace a su colección, que cubre la
 * tarjeta), cuántos ejemplares muestra y la miniatura de una de sus plantas,
 * con la misma tarjeta que «Mi colección» (CollectionCard). La miniatura se
 * pide cuando la tarjeta está cerca de la pantalla.
 */
function CollectorCard({ collector }: { collector: PublicCollector }) {
  const ref = useRef<HTMLElement>(null)
  const near = useNearViewport(ref)
  const path = collector.sampleThumbnailPath
  const image = usePlantImage(path, 'thumbnail', near)
  const alt = COLLECTORS_TEXT.photoAlt(collector.name)
  const photo =
    path === null
      ? undefined
      : image.status === 'ready'
        ? { src: image.src, alt }
        : { src: sinFoto, alt }
  return (
    <CollectionCard
      ref={ref}
      className="h-full"
      headingLevel={2}
      scientificName={collector.name}
      nameStyle="plain"
      nickname={specimensText(collector.plantCount)}
      photo={photo}
      renderName={(name) => (
        <Link to={collectorPath(collector.slug)} className="orki-card__link">
          {name}
        </Link>
      )}
    />
  )
}

// Listado de coleccionistas (/coleccionistas, #373): los que muestran su
// colección y tienen alguna planta activa, en orden alfabético, de 24 en 24
// (?pagina=). Una página mayor que la última muestra la última y corrige la
// dirección sin añadir una entrada al historial. Sin ninguno, el estado
// vacío dice cómo mostrar la propia.
export default function CollectorsPage() {
  const [searchParams] = useSearchParams()
  const requested = readPage(searchParams)
  const navigate = useNavigate()
  const read = usePublicRead(`coleccionistas:${requested}`, (signal) =>
    listPublicCollectors(requested, { signal }),
  )
  const page = read.status === 'success' ? read.data : null

  useEffect(() => {
    if (page !== null && page.total > 0 && page.page !== requested) {
      void navigate(collectorsPath(page.page), { replace: true })
    }
  }, [page, requested, navigate])

  return (
    <Page
      title={COLLECTORS_TEXT.title}
      width="wide"
      header={{
        meta:
          page === null || page.total === 0
            ? COLLECTORS_TEXT.lead
            : `${COLLECTORS_TEXT.lead} ${collectorsCountText(page.total)} · ${COLLECTORS_TEXT.page(page.page, page.pageCount)}.`,
      }}
    >
      {read.status === 'error' ? (
        <CollectorsError reason={read.reason} onRetry={read.retry} />
      ) : page === null ? (
        <CollectorsLoading>{COLLECTORS_TEXT.loading}</CollectorsLoading>
      ) : page.total === 0 ? (
        <div className="flex flex-col items-start gap-space-3">
          <p className="text-md font-semibold text-neutral-900">
            {COLLECTORS_TEXT.emptyTitle}
          </p>
          <p className="text-md text-neutral-700">
            {COLLECTORS_TEXT.emptyText}
          </p>
          <Link to={PATHS.account} className="orki-btn orki-btn--secondary">
            {COLLECTORS_TEXT.emptyAction}
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-space-4">
          <ul
            aria-label={COLLECTORS_TEXT.listLabel}
            className={VIEW_CLASSES.grid}
          >
            {page.collectors.map((collector) => (
              <li key={collector.slug} className="min-w-[0]">
                <CollectorCard collector={collector} />
              </li>
            ))}
          </ul>
          <Pager
            page={page.page}
            pageCount={page.pageCount}
            pathFor={collectorsPath}
            label={COLLECTORS_TEXT.pagesLabel}
          />
        </div>
      )}
    </Page>
  )
}
