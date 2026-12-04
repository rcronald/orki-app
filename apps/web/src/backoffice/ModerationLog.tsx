import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import {
  catalogAdminFailure,
  CATALOG_ADMIN_ERROR_TEXT,
} from '../lib/catalogAdmin.ts'
import { MODERATION_PATHS } from './admin-paths.ts'
import {
  RENAME_FIELD_TEXT,
  type ModerationLogEntry,
  type ModerationLogPage,
  type ModerationSource,
} from './moderation.ts'
import { LoadError } from './parts.tsx'
import { actorText, formatDateTime } from './texts.ts'
import { useRemoteData, type RemoteFailure } from './useRemoteData.ts'

// Historial de moderación (#378): todo el registro o el de una colección, del
// más reciente al más antiguo, con «Cargar más» por clave como el historial
// de una especie (SpeciesHistory): la primera página se vuelve a leer al
// subir `revision` y lo añadido se descarta; al cargar más, el foco va a la
// primera entrada nueva.

const ACTION_LABEL: Partial<Record<string, string>> = {
  retire_collection: 'Colección retirada',
  release_collection: 'Colección liberada',
  require_rename: 'Cambio pedido',
  hide_plant: 'Planta ocultada de lo público',
  release_plant: 'Planta vuelta a mostrar',
  add_blocked_word: 'Palabra añadida a la lista',
  remove_blocked_word: 'Palabra quitada de la lista',
}

interface MoreState {
  base: ModerationLogPage
  entries: ModerationLogEntry[]
  hasMore: boolean
  status: 'idle' | 'loading' | 'error'
  reason?: RemoteFailure
  added?: number
}

export function ModerationLog({
  source,
  userId,
  revision,
}: {
  source: ModerationSource
  /** Solo el de esta colección; sin él, todo el registro. */
  userId?: string
  revision: number
}) {
  const prefix = useId()
  const first = useRemoteData(
    userId ?? '',
    (signal) => source.listLog({ userId, signal }),
    { revision },
  )
  const [more, setMore] = useState<MoreState | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const focusEntry = useRef<number | null>(null)

  useEffect(() => () => controllerRef.current?.abort(), [])
  useEffect(() => {
    if (focusEntry.current === null) return
    document.getElementById(`${prefix}-${focusEntry.current}`)?.focus()
    focusEntry.current = null
  })

  const page = first.status === 'success' ? first.data : null
  const extra = page !== null && more?.base === page ? more : null
  const entries = page ? [...page.entries, ...(extra?.entries ?? [])] : []
  const hasMore = extra ? extra.hasMore : (page?.hasMore ?? false)

  const loadMore = () => {
    const last = entries.at(-1)
    if (page === null || last === undefined || extra?.status === 'loading')
      return
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    const loaded = extra?.entries ?? []
    setMore({ base: page, entries: loaded, hasMore: true, status: 'loading' })
    source.listLog({ userId, before: last.id, signal: controller.signal }).then(
      (next) => {
        if (controller.signal.aborted) return
        setMore({
          base: page,
          entries: [...loaded, ...next.entries],
          hasMore: next.hasMore,
          status: 'idle',
          added: next.entries.length,
        })
        const firstNew = next.entries[0]
        if (firstNew) focusEntry.current = firstNew.id
      },
      (error: unknown) => {
        const reason = catalogAdminFailure(error)
        if (controller.signal.aborted || reason === 'aborted') return
        setMore({
          base: page,
          entries: loaded,
          hasMore: true,
          status: 'error',
          reason,
        })
      },
    )
  }

  let body: ReactNode
  if (first.status === 'error') {
    body = (
      <LoadError
        compact
        reason={first.reason}
        message={first.message}
        onRetry={first.retry}
      />
    )
  } else if (page === null) {
    body = (
      <p role="status" className="text-md text-neutral-700">
        Cargando el historial…
      </p>
    )
  } else if (entries.length === 0) {
    body = (
      <p className="text-md text-neutral-700">
        Todavía no hay acciones de moderación.
      </p>
    )
  } else {
    body = (
      <>
        <ol
          aria-label="Acciones de moderación"
          aria-busy={first.status === 'success' && first.refreshing}
          className="flex flex-col gap-space-2"
        >
          {entries.map((entry) => (
            <LogItem
              key={entry.id}
              id={`${prefix}-${entry.id}`}
              entry={entry}
              linkCollection={userId === undefined}
            />
          ))}
        </ol>
        {extra?.status === 'error' && extra.reason && (
          <p role="alert" className="text-sm text-neutral-900">
            No se pudieron cargar más acciones.{' '}
            {CATALOG_ADMIN_ERROR_TEXT[extra.reason]}
          </p>
        )}
        {hasMore && (
          <div>
            <Button
              onClick={loadMore}
              aria-disabled={extra?.status === 'loading' ? true : undefined}
            >
              {extra?.status === 'loading'
                ? 'Cargando…'
                : extra?.status === 'error'
                  ? 'Reintentar'
                  : 'Cargar más'}{' '}
              <span className="sr-only">acciones del historial</span>
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-space-3">
      {body}
      <p role="status" className="sr-only">
        {extra?.status === 'loading'
          ? 'Cargando más acciones…'
          : extra?.added !== undefined
            ? `Se cargaron ${extra.added} acciones más.`
            : ''}
      </p>
    </div>
  )
}

function LogItem({
  id,
  entry,
  linkCollection,
}: {
  id: string
  entry: ModerationLogEntry
  linkCollection: boolean
}) {
  const collection =
    entry.collectionName !== null
      ? `«${entry.collectionName}»`
      : entry.collectionSlug !== null
        ? `/${entry.collectionSlug}`
        : entry.userId !== null
          ? 'una colección sin nombre'
          : null
  const target: ReactNode[] = []
  if (entry.word !== null) target.push(`Palabra: ${entry.word}`)
  if (collection !== null) {
    target.push(
      linkCollection && entry.userId !== null ? (
        <Link
          key="coleccion"
          to={`${MODERATION_PATHS.collections}?coleccion=${encodeURIComponent(entry.userId)}`}
          className="orki-link inline-flex min-h-[44px] items-center"
        >
          Colección {collection}
        </Link>
      ) : (
        `Colección ${collection}`
      ),
    )
  }
  if (entry.plantCode !== null) target.push(`Planta ${entry.plantCode}`)
  if (entry.renameField !== null) {
    target.push(`Hay que cambiar ${RENAME_FIELD_TEXT[entry.renameField]}`)
  }

  return (
    <li
      id={id}
      tabIndex={-1}
      className="flex flex-col gap-space-1 rounded-md bg-neutral-50 p-space-3"
    >
      <p className="text-md font-semibold text-neutral-900">
        {ACTION_LABEL[entry.action] ?? entry.action}
      </p>
      <p className="text-sm text-neutral-700 [overflow-wrap:anywhere]">
        <time dateTime={entry.createdAt}>
          {formatDateTime(entry.createdAt)}
        </time>{' '}
        · por <span title={entry.actor}>{actorText(entry.actor)}</span>
      </p>
      {target.length > 0 && (
        <p className="text-sm text-neutral-900 [overflow-wrap:anywhere]">
          {target.map((part, index) => (
            <span key={index}>
              {index > 0 && ' · '}
              {part}
            </span>
          ))}
        </p>
      )}
      <p className="text-sm text-neutral-900 [overflow-wrap:anywhere]">
        Motivo: {entry.reason}
      </p>
    </li>
  )
}
