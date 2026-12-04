import { useId } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import { collectorPath } from '../collectors/paths.ts'
import type { NumberedPage } from '../lib/catalogAdmin.ts'
import {
  COLLECTIONS_PAGE_SIZE,
  MODERATION_STATUS_LABEL,
  MODERATION_STATUSES,
  type ModerationCollection,
  type ModerationSource,
  type ModerationStatus,
} from './moderation.ts'
import type { ModerationListState } from './moderation-url.ts'
import { ModerationStatusBadge } from './ModerationParts.tsx'
import {
  LoadError,
  Notice,
  Pagination,
  SearchField,
  SelectField,
} from './parts.tsx'
import { formatCount, formatDateTime, pageText } from './texts.ts'
import { useDebouncedValue, useRemoteData } from './useRemoteData.ts'

// Listado de las colecciones públicas para moderar (#378): las públicas, las
// retiradas, las que tienen un cambio pendiente y las que tienen plantas
// ocultadas, con búsqueda por nombre, dirección o id del dueño, filtro por
// estado y paginación. El nombre abre el detalle; la dirección de una
// colección pública, su página (en otra pestaña).

const ALL = 'todas'
type StatusOption = ModerationStatus | typeof ALL
const STATUS_OPTIONS: readonly StatusOption[] = [ALL, ...MODERATION_STATUSES]
const STATUS_OPTION_LABEL: Record<StatusOption, string> = {
  [ALL]: 'Todas',
  ...MODERATION_STATUS_LABEL,
}

const TH =
  'border-b-2 border-secondary px-space-3 py-space-2 text-left text-sm font-semibold whitespace-nowrap text-neutral-900'
const TD = 'border-b border-neutral-50 px-space-3 py-space-2 align-middle'
export const TABLE_LINK =
  'flex min-h-[44px] items-center font-semibold text-secondary underline [overflow-wrap:anywhere]'

function collectionCountText(count: number): string {
  return `${formatCount(count)} ${count === 1 ? 'colección' : 'colecciones'}`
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
  const list = useRemoteData<NumberedPage<ModerationCollection>>(
    JSON.stringify({ q: query, estado: state.status, pagina: state.page }),
    (signal) =>
      source.listCollections({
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
    ? 'Cargando colecciones…'
    : data === null
      ? ''
      : data.total === 0
        ? 'Ninguna colección coincide.'
        : `${collectionCountText(data.total)}. ${pageText(data.page, Math.max(pageCount, 1))}.`

  return (
    <div className="flex flex-col gap-space-4">
      <p className="max-w-prose text-md text-neutral-700">
        Las colecciones públicas, las retiradas, las que tienen un cambio de
        nombre o dirección pendiente y las que tienen alguna planta oculta. Cada
        acción pide un motivo, que ve su dueño en la app, y queda en el
        historial.
      </p>
      <div className="flex flex-wrap items-end gap-space-4">
        <div className="min-w-[0] flex-1 basis-[280px]">
          <SearchField
            label="Buscar colecciones"
            placeholder="Nombre, dirección o id del dueño"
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
            ? 'Ninguna colección coincide con la búsqueda.'
            : 'Todavía no hay colecciones públicas ni moderadas.'}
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
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <caption id={`${id}-tabla`} className="sr-only">
              Colecciones para moderar
            </caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Colección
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
                      {Array.from({ length: 4 }, (_, cell) => (
                        <td key={cell} className={`${TD} h-[41px]`}>
                          <span className="block h-space-4 w-3/4 rounded-sm bg-neutral-50 motion-safe:animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                : data.rows.map((row) => (
                    <CollectionRow
                      key={row.userId}
                      row={row}
                      href={hrefFor({
                        ...state,
                        collection: row.userId,
                        plantsPage: 1,
                      })}
                    />
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {data !== null && data.total > COLLECTIONS_PAGE_SIZE && (
        <Pagination
          label="Páginas de colecciones"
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
          {row.name ?? 'Sin nombre'}
        </Link>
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
      <td className={TD}>
        <ModerationStatusBadge status={row.status} />
      </td>
      <td className={`${TD} text-right tabular-nums`}>
        {formatCount(row.activePlantCount)}
        {row.hiddenPlantCount > 0 && (
          <span className="block text-neutral-700">
            {formatCount(row.hiddenPlantCount)}{' '}
            {row.hiddenPlantCount === 1 ? 'oculta' : 'ocultas'}
          </span>
        )}
      </td>
      <td className={TD}>
        {row.since === null ? '—' : formatDateTime(row.since)}
      </td>
    </tr>
  )
}
