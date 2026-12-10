import { Fragment, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Page } from '../components/Page.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Icon } from '../components/ui/Icon.tsx'
import { collectorPath } from '../collectors/paths.ts'
import { PlantImagesContext, usePlantImage } from '../photos/usePlantImage.ts'
import { AdminSections } from './AdminSections.tsx'
import {
  collectionLabel,
  PLANTS_PAGE_SIZE,
  RENAME_FIELD_TEXT,
  type CollectorWithoutProfile,
  type ModerationCollection,
  type ModerationPlant,
  type ModerationSource,
  type RenameField,
} from './moderation.ts'
import { ModerationDialog } from './ModerationDialog.tsx'
import { ModerationLog } from './ModerationLog.tsx'
import {
  ModerationStatusBadge,
  RadioChoice,
  WithoutProfileBadge,
} from './ModerationParts.tsx'
import { LoadError, Notice, Pagination, ResultNotice } from './parts.tsx'
import { formatCount, formatDateTime } from './texts.ts'
import { useRemoteData } from './useRemoteData.ts'

// Detalle de una colección en la moderación (#378): sus datos y su estado,
// las acciones sobre la colección (retirar, liberar, pedir que cambie el
// nombre o la dirección), sus plantas para ocultarlas de lo público o
// volver a mostrarlas, y su historial. Cada acción pide un motivo y se
// confirma en un diálogo (ModerationDialog); el resultado se ve bajo el
// título o junto a la planta y se anuncia una vez (onChanged).
//
// Un id sin perfil (#386: tiene plantas, pero no fila en profiles) no tiene
// detalle de moderación: el listado no lo enlaza y, si se abre a mano, se
// dice que no tiene perfil, con sus plantas contadas y sin acciones.

const TERM = 'text-sm font-semibold text-neutral-700'
const VALUE = 'text-md text-neutral-900 [overflow-wrap:anywhere]'
const H2 = 'font-display text-xl text-neutral-900'

const OWNER_HINT = 'Lo verá el dueño de la colección en la app.'

const RENAME_OPTIONS: readonly RenameField[] = ['name', 'slug', 'both']
const RENAME_LABELS: Record<RenameField, string> = {
  name: 'El nombre público',
  slug: 'La dirección',
  both: 'Los dos',
}

type Action =
  | { kind: 'retire' | 'release' | 'rename' }
  | { kind: 'hide' | 'show'; plant: ModerationPlant }

interface Result {
  id: number
  message: string
  /** Junto a qué se ve: la colección (null) o una planta. */
  plantId: string | null
}

export function ModerationDetail({
  userId,
  plantsPage,
  onPlantsPage,
  backHref,
  source,
  revision,
  onChanged,
}: {
  userId: string
  plantsPage: number
  onPlantsPage: (page: number) => void
  backHref: string
  source: ModerationSource
  revision: number
  onChanged: (message: string) => void
}) {
  const collection = useRemoteData(
    userId,
    (signal) => source.collection(userId, signal),
    { revision },
  )
  const data = collection.status === 'success' ? collection.data : null
  const title =
    data === null
      ? 'Colección'
      : !data.hasProfile
        ? 'Coleccionista sin perfil'
        : data.name === null
          ? 'Colección sin nombre'
          : `Colección «${data.name}»`

  const before = (
    <>
      <AdminSections />
      <Link to={backHref} className="orki-link orki-pagehead__back">
        <Icon name="arrow-left" />
        Volver a los coleccionistas
      </Link>
    </>
  )

  let body: ReactNode
  if (collection.status === 'error') {
    body = (
      <LoadError
        reason={collection.reason}
        message={collection.message}
        onRetry={collection.retry}
      />
    )
  } else if (collection.status !== 'success') {
    body = (
      <p role="status" className="text-md text-neutral-700">
        Cargando la colección…
      </p>
    )
  } else if (data === null) {
    body = (
      <Notice>
        Esta colección ya no existe: su dueño eliminó la cuenta. Su historial de
        moderación se conserva en «Historial de moderación».
      </Notice>
    )
  } else if (!data.hasProfile) {
    body = <WithoutProfile collector={data} />
  } else {
    body = (
      <CollectionModeration
        collection={data}
        plantsPage={plantsPage}
        onPlantsPage={onPlantsPage}
        source={source}
        revision={revision}
        onChanged={onChanged}
      />
    )
  }

  return (
    <Page title={title} width="full" before={before}>
      {body}
    </Page>
  )
}

function WithoutProfile({ collector }: { collector: CollectorWithoutProfile }) {
  return (
    <div className="flex flex-col gap-space-4">
      <Notice icon="sprout">
        Este coleccionista tiene plantas, pero no tiene perfil: la app lo crea
        al entrar y lo vuelve a intentar si falla. Sin perfil no tiene colección
        pública ni estado, así que no hay acciones de moderación.
      </Notice>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-space-3 gap-y-space-2">
        <dt className={TERM}>Estado</dt>
        <dd className={VALUE}>
          <WithoutProfileBadge />
        </dd>
        <dt className={TERM}>Plantas</dt>
        <dd className={VALUE}>
          {formatCount(collector.activePlantCount)}{' '}
          {collector.activePlantCount === 1 ? 'activa' : 'activas'},{' '}
          {formatCount(collector.hiddenPlantCount)}{' '}
          {collector.hiddenPlantCount === 1 ? 'oculta' : 'ocultas'}
        </dd>
        <dt className={TERM}>Id de Clerk</dt>
        <dd className={VALUE}>{collector.userId}</dd>
      </dl>
    </div>
  )
}

function CollectionModeration({
  collection,
  plantsPage,
  onPlantsPage,
  source,
  revision,
  onChanged,
}: {
  collection: ModerationCollection
  plantsPage: number
  onPlantsPage: (page: number) => void
  source: ModerationSource
  revision: number
  onChanged: (message: string) => void
}) {
  const id = useId()
  const [action, setAction] = useState<Action | null>(null)
  const [renameField, setRenameField] = useState<RenameField | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const { userId, name, slug, status } = collection
  const label = collectionLabel(name)

  const finish = (message: string, plantId: string | null = null) => {
    setAction(null)
    setResult({ id: Date.now(), message, plantId })
    onChanged(message)
  }

  const plants = useRemoteData(
    `${userId}:${plantsPage}`,
    (signal) => source.listPlants(userId, plantsPage, signal),
    { revision },
  )
  const plantData = plants.status === 'success' ? plants.data : null
  const plantPageCount = plantData
    ? Math.ceil(plantData.total / PLANTS_PAGE_SIZE)
    : 0

  let dialog: ReactNode = null
  if (action?.kind === 'retire') {
    dialog = (
      <ModerationDialog
        title={`Retirar la colección ${label}`}
        description={
          <p>
            Deja de verse en público de inmediato (sus páginas y sus fotos) y su
            dueño no puede volver a activarla hasta que la liberes. Verá el
            motivo en su cuenta.
          </p>
        }
        confirmLabel="Retirar la colección"
        busyLabel="Retirando…"
        danger
        reasonHint={OWNER_HINT}
        run={async (reason) => {
          const changed = await source.retire(userId, reason)
          finish(
            changed
              ? `Se retiró la colección ${label}: ya no se ve en público y su dueño no puede volver a activarla.`
              : `La colección ${label} ya estaba retirada: no se cambió nada.`,
          )
        }}
        onCancel={() => setAction(null)}
      />
    )
  } else if (action?.kind === 'release') {
    dialog = (
      <ModerationDialog
        title={`Liberar la colección ${label}`}
        description={
          <p>
            Su dueño podrá volver a hacerla pública desde su cuenta. Hasta
            entonces sigue privada.
          </p>
        }
        confirmLabel="Liberar la colección"
        busyLabel="Liberando…"
        reasonHint="Queda en el historial de moderación."
        run={async (reason) => {
          const changed = await source.release(userId, reason)
          finish(
            changed
              ? `Se liberó la colección ${label}: su dueño puede volver a activarla.`
              : `La colección ${label} ya no estaba retirada: no se cambió nada.`,
          )
        }}
        onCancel={() => setAction(null)}
      />
    )
  } else if (action?.kind === 'rename') {
    dialog = (
      <ModerationDialog
        title={`Pedir un cambio a ${label}`}
        description={
          <p>
            La colección deja de ser pública, lo que elijas se borra (la
            dirección queda libre) y su dueño ve el aviso con el motivo hasta
            que la vuelva a activar con otro. No la bloquea: para revisar el
            nombre nuevo antes, retírala además.
          </p>
        }
        confirmLabel="Pedir el cambio"
        busyLabel="Guardando…"
        danger
        reasonHint={OWNER_HINT}
        validate={() =>
          renameField === null
            ? 'Elige qué tiene que cambiar: el nombre, la dirección o los dos.'
            : null
        }
        run={async (reason) => {
          if (renameField === null) return
          await source.requireRename(userId, renameField, reason)
          finish(
            `Se pidió a ${label} que cambie ${RENAME_FIELD_TEXT[renameField]}: ya no es pública hasta que su dueño la active con otro.`,
          )
        }}
        onCancel={() => setAction(null)}
      >
        <RadioChoice
          name={`${id}-cambio`}
          legend="¿Qué tiene que cambiar?"
          options={RENAME_OPTIONS}
          labels={RENAME_LABELS}
          value={renameField}
          onChange={setRenameField}
        />
      </ModerationDialog>
    )
  } else if (action?.kind === 'hide' || action?.kind === 'show') {
    const { plant } = action
    const plantLabel = `«${plant.displayName}»${plant.code ? ` (${plant.code})` : ''}`
    dialog =
      action.kind === 'hide' ? (
        <ModerationDialog
          title={`Ocultar ${plantLabel} de lo público`}
          description={
            <p>
              Deja de verse en la colección pública, su ficha responde «no
              encontrada» y sus fotos dejan de leerse; el resto de la colección
              sigue visible. Su dueño la sigue viendo con el motivo y no puede
              volver a mostrarla.
            </p>
          }
          confirmLabel="Ocultar la planta"
          busyLabel="Ocultando…"
          danger
          reasonHint={OWNER_HINT}
          run={async (reason) => {
            const changed = await source.hidePlant(plant.id, reason)
            finish(
              changed
                ? `Se ocultó ${plantLabel} de lo público.`
                : `${plantLabel} ya estaba oculta: no se cambió nada.`,
              plant.id,
            )
          }}
          onCancel={() => setAction(null)}
        />
      ) : (
        <ModerationDialog
          title={`Volver a mostrar ${plantLabel}`}
          description={
            <p>
              Vuelve a verse en la colección pública, si la colección es
              pública, y su dueño deja de ver el aviso.
            </p>
          }
          confirmLabel="Volver a mostrar"
          busyLabel="Guardando…"
          reasonHint="Queda en el historial de moderación."
          run={async (reason) => {
            const changed = await source.releasePlant(plant.id, reason)
            finish(
              changed
                ? `${plantLabel} se vuelve a mostrar en lo público.`
                : `${plantLabel} ya no estaba oculta: no se cambió nada.`,
              plant.id,
            )
          }}
          onCancel={() => setAction(null)}
        />
      )
  }

  return (
    <div className="flex flex-col gap-space-5">
      {result !== null && result.plantId === null && (
        <ResultNotice key={result.id} message={result.message} />
      )}
      <section
        aria-labelledby={`${id}-datos`}
        className="flex flex-col gap-space-3"
      >
        <h2 id={`${id}-datos`} className={H2}>
          Datos y estado
        </h2>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-space-3 gap-y-space-2">
          <dt className={TERM}>Estado</dt>
          <dd className={VALUE}>
            <ModerationStatusBadge status={status} />
          </dd>
          <dt className={TERM}>Nombre público</dt>
          <dd className={VALUE}>
            {name ?? 'Sin nombre'}
            {collection.nameNotAllowed && ' (con una palabra no permitida)'}
          </dd>
          <dt className={TERM}>Dirección</dt>
          <dd className={VALUE}>
            {slug === null ? (
              'Sin dirección'
            ) : status === 'public' ? (
              <a
                href={collectorPath(slug)}
                target="_blank"
                rel="noopener noreferrer"
                className="orki-link inline-flex min-h-[44px] items-center"
              >
                /{slug}{' '}
                <span className="sr-only">
                  (página pública, en otra pestaña)
                </span>
              </a>
            ) : (
              `/${slug}`
            )}
            {collection.slugNotAllowed && ' (con una palabra no permitida)'}
          </dd>
          <dt className={TERM}>Pública desde</dt>
          <dd className={VALUE}>
            {collection.since === null ? '—' : formatDateTime(collection.since)}
          </dd>
          <dt className={TERM}>Plantas</dt>
          <dd className={VALUE}>
            {formatCount(collection.activePlantCount)}{' '}
            {collection.activePlantCount === 1 ? 'visible' : 'visibles'},{' '}
            {formatCount(collection.hiddenPlantCount)}{' '}
            {collection.hiddenPlantCount === 1 ? 'oculta' : 'ocultas'}
          </dd>
          {collection.blockedAt !== null && (
            <>
              <dt className={TERM}>Retirada</dt>
              <dd className={VALUE}>
                {formatDateTime(collection.blockedAt)}. Motivo:{' '}
                {collection.blockedReason}
              </dd>
            </>
          )}
          {collection.renameField !== null && (
            <>
              <dt className={TERM}>Cambio pedido</dt>
              <dd className={VALUE}>
                {RENAME_FIELD_TEXT[collection.renameField]}
                {collection.renameRequestedAt &&
                  `, ${formatDateTime(collection.renameRequestedAt)}`}
                . Motivo: {collection.renameReason}
              </dd>
            </>
          )}
          <dt className={TERM}>Id del dueño</dt>
          <dd className={VALUE}>{userId}</dd>
        </dl>
        <div className="flex flex-wrap gap-space-3">
          {status === 'retired' ? (
            <Button
              aria-haspopup="dialog"
              onClick={() => setAction({ kind: 'release' })}
            >
              Liberar la colección
            </Button>
          ) : (
            <Button
              variant="danger-outline"
              aria-haspopup="dialog"
              onClick={() => setAction({ kind: 'retire' })}
            >
              Retirar la colección
            </Button>
          )}
          <Button
            variant="danger-outline"
            aria-haspopup="dialog"
            onClick={() => {
              setRenameField(null)
              setAction({ kind: 'rename' })
            }}
          >
            Pedir cambio de nombre o dirección
          </Button>
        </div>
      </section>

      <section
        aria-labelledby={`${id}-plantas`}
        className="flex flex-col gap-space-3"
      >
        <h2 id={`${id}-plantas`} className={H2}>
          Plantas
        </h2>
        <p className="max-w-prose text-sm text-neutral-700">
          Las activas y las ocultas, de la más reciente a la más antigua. Las
          fotos de una colección privada solo se ven si la planta está oculta.
        </p>
        {plants.status === 'error' ? (
          <LoadError
            compact
            reason={plants.reason}
            message={plants.message}
            onRetry={plants.retry}
          />
        ) : plantData === null ? (
          <p role="status" className="text-md text-neutral-700">
            Cargando las plantas…
          </p>
        ) : plantData.rows.length === 0 ? (
          <p className="text-md text-neutral-700">No tiene plantas activas.</p>
        ) : (
          <PlantImagesContext value={source.images()}>
            <ul
              aria-labelledby={`${id}-plantas`}
              className="grid gap-space-3 md:grid-cols-2"
            >
              {plantData.rows.map((plant) => (
                <PlantItem
                  key={plant.id}
                  plant={plant}
                  notice={
                    result?.plantId === plant.id ? (
                      <ResultNotice key={result.id} message={result.message} />
                    ) : null
                  }
                  onAction={(kind) => setAction({ kind, plant })}
                />
              ))}
            </ul>
          </PlantImagesContext>
        )}
        {plantData !== null && plantData.total > PLANTS_PAGE_SIZE && (
          <Pagination
            label="Páginas de plantas"
            page={plantData.page}
            pageCount={plantPageCount}
            hasPrevious={plantData.page > 1}
            hasNext={plantData.page < plantPageCount}
            onFirst={() => onPlantsPage(1)}
            onPrevious={() => onPlantsPage(plantData.page - 1)}
            onNext={() => onPlantsPage(plantData.page + 1)}
            onLast={() => onPlantsPage(plantPageCount)}
          />
        )}
      </section>

      <section
        aria-labelledby={`${id}-historial`}
        className="flex flex-col gap-space-3"
      >
        <h2 id={`${id}-historial`} className={H2}>
          Historial de la colección
        </h2>
        <ModerationLog source={source} userId={userId} revision={revision} />
      </section>
      {dialog}
    </div>
  )
}

function PlantItem({
  plant,
  notice,
  onAction,
}: {
  plant: ModerationPlant
  notice: ReactNode
  onAction: (kind: 'hide' | 'show') => void
}) {
  const image = usePlantImage(plant.thumbnailPath, 'thumbnail')
  const hidden = plant.hiddenAt !== null
  const details: [string, string | null][] = [
    ['Apodo', plant.nickname],
    ['Ubicación', plant.location],
    ['Origen', plant.origin],
    ['Notas', plant.notes],
  ]
  return (
    <li className="flex flex-col gap-space-3 rounded-lg bg-neutral-50 p-space-4">
      <div className="flex items-start gap-space-3">
        <div className="flex size-[88px] flex-none items-center justify-center overflow-hidden rounded-md bg-neutral-0">
          {image.status === 'ready' ? (
            <img src={image.src} alt="" className="size-full object-cover" />
          ) : (
            <Icon
              name={image.status === 'error' ? 'triangle-alert' : 'image'}
              className="size-[24px] text-neutral-700"
            />
          )}
        </div>
        <div className="flex min-w-[0] flex-col gap-space-1">
          <h3 className="text-md font-semibold text-neutral-900 [overflow-wrap:anywhere]">
            {plant.displayName}
          </h3>
          <p className="text-sm text-neutral-700 [overflow-wrap:anywhere]">
            {[
              plant.code,
              plant.genusName,
              `${formatCount(plant.photoCount)} ${plant.photoCount === 1 ? 'foto' : 'fotos'}`,
              `${formatCount(plant.logEntryCount)} en la bitácora`,
              plant.status === 'active' ? null : 'ya no está en la colección',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {image.status === 'error' && (
            <p className="text-sm text-neutral-700">
              La foto no se puede ver ahora.
            </p>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-space-3 gap-y-space-1">
        {details
          .filter(([, value]) => value !== null)
          .map(([term, value]) => (
            <Fragment key={term}>
              <dt className={TERM}>{term}</dt>
              <dd className="text-sm whitespace-pre-line text-neutral-900 [overflow-wrap:anywhere]">
                {value}
              </dd>
            </Fragment>
          ))}
      </dl>
      {hidden && (
        <p className="flex items-start gap-space-2 text-sm text-neutral-900 [overflow-wrap:anywhere]">
          <Icon
            name="triangle-alert"
            className="mt-space-1 size-[16px] flex-none"
          />
          <span>
            Oculta de lo público desde {formatDateTime(plant.hiddenAt ?? '')}.
            Motivo: {plant.hiddenReason}
          </span>
        </p>
      )}
      {notice}
      <Button
        variant={hidden ? 'secondary' : 'danger-outline'}
        aria-haspopup="dialog"
        className="self-start"
        onClick={() => onAction(hidden ? 'show' : 'hide')}
      >
        {hidden ? 'Volver a mostrar' : 'Ocultar de lo público'}{' '}
        <span className="sr-only">«{plant.displayName}»</span>
      </Button>
    </li>
  )
}
