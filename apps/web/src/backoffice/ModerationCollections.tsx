import { useId } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import { collectorPath } from '../collectors/paths.ts'
import type { NumberedPage } from '../lib/catalogAdmin.ts'
import {
  COLLECTIONS_PAGE_SIZE,
  MODERATION_STATUS_LABEL,
  MODERATION_STATUSES,
  type CollectorWithoutProfile,
  type ModerationCollection,
  type ModerationCollector,
  type ModerationSource,
  type ModerationStatus,
} from './moderation.ts'
import type { ModerationListState } from './moderation-url.ts'
import {
  ModerationStatusBadge,
  WithoutProfileBadge,
} from './ModerationParts.tsx'
import {
  LoadError,
  Notice,
  Pagination,
  SearchField,
  SelectField,
} from './parts.tsx'
import { formatCount, formatDateTime, pageText } from './texts.ts'
import { useDebouncedValue, useRemoteData } from './useRemoteData.ts'

// Listado de los coleccionistas en la moderación (#378; todos desde #386,
// parte de #384): cada perfil, con su colección pública o privada, y cada
// dueño de plantas sin perfil, por id de Clerk, con búsqueda por nombre,
// dirección o id exacto, filtro por estado y paginación. El nombre (o el id,
// si no tiene nombre público) abre el detalle; la dirección de una colección
// pública, su página (en otra pestaña). Quien no tiene perfil lleva la marca
// «Sin perfil», sin estado ni enlace al detalle: no hay nada que moderar.

const ALL = 'todas'
type StatusOption = ModerationStatus | typeof ALL
const STATUS_OPTIONS: readonly StatusOption[] = [ALL, ...MODERATION_STATUSES]
const STATUS_OPTION_LABEL: Record<StatusOption, string> = {
  [ALL]: 'Todos',
  ...MODERATION_STATUS_LABEL,
}

const TH =
  'border-b-2 border-secondary px-space-3 py-space-2 text-left text-sm font-semibold whitespace-nowrap text-neutral-900'
const TD = 'border-b border-neutral-50 px-space-3 py-space-2 align-middle'
export const TABLE_LINK =
  'flex min-h-[44px] items-center font-semibold text-secondary underline [overflow-wrap:anywhere]'

function collectorCountText(count: number): string {
  return `${formatCount(count)} ${count === 1 ? 'coleccionista' : 'coleccionistas'}`
}

export function ModerationCollections({
  state,
  onStateChange,
  hrefFor,
  source,
  revision,
}: {
  state: ModerationListState
  onStateChange: (
    next: ModerationListState,
    options?: { replace?: boolean },
  ) => void
  hrefFor: (state: ModerationListState) => string
  source: ModerationSource
  revision: number
}) {
  const id = useId()
  const settledQuery = useDebouncedValue(state.query)
  const typing = settledQuery !== state.query
  const query = settledQuery.trim()
  const list = useRemoteData<NumberedPage<ModerationCollector>>(
    JSON.stringify({ q: query, estado: state.status, pagina: state.page }),
    (signal) =>
      source.listCollectors({
        query,
        status: state.status,
        page: state.page,
        signal,
      }),
    { revision },
  )
  const loading = typing || list.status === 'loading'
  const data = !typing && list.status === 'success' ? list.data : null
  const pageCount = data ? Math.ceil(data.total / COLLECTIONS_PAGE_SIZE) : 0
  const filtered = state.query.trim() !== '' || state.status !== null
  const clear = () =>
    onStateChange({ ...state, query: '', status: null, page: 1 })

  const statusText = loading
    ? 'Cargando coleccionistas…'
    : data === null
      ? ''
      : data.total === 0
        ? 'Ningún coleccionista coincide.'
        : `${collectorCountText(data.total)}. ${pageText(data.page, Math.max(pageCount, 1))}.`

  return (
    <div className="flex flex-col gap-space-4">
      <p className="max-w-prose text-md text-neutral-700">
        Todos los coleccionistas, por id de Clerk: los que tienen perfil, con su
        colección pública o privada, y los que tienen plantas pero todavía no
        tienen perfil. El nombre abre la moderación de su colección; cada acción
        pide un motivo, que ve su dueño en la app, y queda en el historial.
      </p>
      <div className="flex flex-wrap items-end gap-space-4">
        <div className="min-w-[0] flex-1 basis-[280px]">
          <SearchField
            label="Buscar coleccionistas"
            placeholder="Nombre, dirección o id exacto"
            value={state.query}
            onValueChange={(value) =>
              onStateChange(
                { ...state, query: value, page: 1 },
                { replace: true },
              )
            }
          />
        </div>
        <div className="max-w-[480px]">
          <SelectField
            id={`${id}-estado`}
            label="Estado"
            value={state.status ?? ALL}
            options={STATUS_OPTIONS}
            labels={STATUS_OPTION_LABEL}
            onChange={(value) =>
              onStateChange({
                ...state,
                status: value === ALL ? null : value,
                page: 1,
              })
            }
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-space-3">
        <p role="status" className="text-sm text-neutral-700">
          {statusText}
        </p>
        {filtered && (
          <Button icon="x" onClick={clear}>
            Limpiar búsqueda y filtro
          </Button>
        )}
      </div>

      {list.status === 'error' && !typing ? (
        <LoadError
          reason={list.reason}
          message={list.message}
          onRetry={list.retry}
        />
      ) : data !== null && data.rows.length === 0 ? (
        <Notice>
          {filtered
            ? 'Ningún coleccionista coincide con la búsqueda.'
            : 'Todavía no hay coleccionistas.'}
        </Notice>
      ) : (
        <div
          role="region"
          aria-labelledby={`${id}-tabla`}
          // La tabla se desplaza en horizontal dentro de este contenedor: es
          // enfocable para moverla con el teclado (scrollable-region-focusable).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          aria-busy={data === null}
          className="overflow-x-auto rounded-lg"
        >
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption id={`${id}-tabla`} className="sr-only">
              Coleccionistas
            </caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Coleccionista
                </th>
                <th scope="col" className={TH}>
                  Perfil público
                </th>
                <th scope="col" className={TH}>
                  Estado
                </th>
                <th scope="col" className={`${TH} text-right`}>
                  Plantas
                </th>
                <th scope="col" className={TH}>
                  Pública desde
                </th>
              </tr>
            </thead>
            <tbody>
              {data === null
                ? Array.from({ length: 5 }, (_, index) => (
                    <tr key={index} aria-hidden="true">
                      {Array.from({ length: 5 }, (_, cell) => (
                        <td key={cell} className={`${TD} h-[41px]`}>
                          <span className="block h-space-4 w-3/4 rounded-sm bg-neutral-50 motion-safe:animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                : data.rows.map((row) =>
                    row.hasProfile ? (
                      <CollectionRow
                        key={row.userId}
                        row={row}
                        href={hrefFor({
                          ...state,
                          collection: row.userId,
                          plantsPage: 1,
                        })}
                      />
                    ) : (
                      <WithoutProfileRow key={row.userId} row={row} />
                    ),
                  )}
            </tbody>
          </table>
        </div>
      )}

      {data !== null && data.total > COLLECTIONS_PAGE_SIZE && (
        <Pagination
          label="Páginas de coleccionistas"
          page={data.page}
          pageCount={pageCount}
          hasPrevious={data.page > 1}
          hasNext={data.page < pageCount}
          onFirst={() => onStateChange({ ...state, page: 1 })}
          onPrevious={() => onStateChange({ ...state, page: data.page - 1 })}
          onNext={() => onStateChange({ ...state, page: data.page + 1 })}
          onLast={() => onStateChange({ ...state, page: pageCount })}
        />
      )}
    </div>
  )
}

/** Si la colección se ve hoy en público, en palabra (no solo con color). */
function PublicProfileCell({ isPublic }: { isPublic: boolean }) {
  return (
    <td className={TD}>
      {isPublic ? <span className="font-semibold">Sí</span> : 'No'}
    </td>
  )
}

function PlantCountCell({
  active,
  hidden,
}: {
  active: number
  hidden: number
}) {
  return (
    <td className={`${TD} text-right tabular-nums`}>
      {formatCount(active)}
      {hidden > 0 && (
        <span className="block text-neutral-700">
          {formatCount(hidden)} {hidden === 1 ? 'oculta' : 'ocultas'}
        </span>
      )}
    </td>
  )
}

function CollectionRow({
  row,
  href,
}: {
  row: ModerationCollection
  href: string
}) {
  const flagged = [
    row.nameNotAllowed && 'el nombre',
    row.slugNotAllowed && 'la dirección',
  ].filter(Boolean)
  return (
    <tr>
      <th scope="row" className={`${TD} text-left font-normal`}>
        <Link to={href} className={TABLE_LINK}>
          {row.name ?? row.userId}
        </Link>
        {row.name === null && (
          <span className="block text-neutral-700">Sin nombre público</span>
        )}
        <span className="block text-neutral-700 [overflow-wrap:anywhere]">
          {row.slug === null ? (
            'Sin dirección'
          ) : row.status === 'public' ? (
            <a
              href={collectorPath(row.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className={TABLE_LINK}
            >
              /{row.slug}{' '}
              <span className="sr-only">(página pública, en otra pestaña)</span>
            </a>
          ) : (
            `/${row.slug}`
          )}
        </span>
        {flagged.length > 0 && (
          <span className="block text-neutral-900">
            Con una palabra no permitida en {flagged.join(' y ')}.
          </span>
        )}
      </th>
      <PublicProfileCell isPublic={row.status === 'public'} />
      <td className={TD}>
        <ModerationStatusBadge status={row.status} />
      </td>
      <PlantCountCell
        active={row.activePlantCount}
        hidden={row.hiddenPlantCount}
      />
      <td className={TD}>
        {row.since === null ? '—' : formatDateTime(row.since)}
      </td>
    </tr>
  )
}

/**
 * Quien tiene plantas pero no perfil: su id, sin enlace al detalle, y la
 * marca «Sin perfil» en lugar del estado.
 */
function WithoutProfileRow({ row }: { row: CollectorWithoutProfile }) {
  return (
    <tr>
      <th
        scope="row"
        className={`${TD} text-left font-semibold text-neutral-900 [overflow-wrap:anywhere]`}
      >
        {row.userId}
      </th>
      <PublicProfileCell isPublic={false} />
      <td className={TD}>
        <WithoutProfileBadge />
      </td>
      <PlantCountCell
        active={row.activePlantCount}
        hidden={row.hiddenPlantCount}
      />
      <td className={TD}>—</td>
    </tr>
  )
}
