import { MODERATION_PATHS } from './admin-paths.ts'
import { MODERATION_STATUSES, type ModerationStatus } from './moderation.ts'

// Estado del listado de la moderación en la URL (#378), para que recargar o
// compartir el enlace muestre lo mismo: ?q= (búsqueda), ?estado=, ?pagina= y,
// con ?coleccion=<id del dueño>, su detalle (?ppagina= para sus plantas). Un
// valor que no se reconoce se ignora.

export interface ModerationListState {
  query: string
  status: ModerationStatus | null
  page: number
  collection: string | null
  plantsPage: number
}

/** Los ids de usuario de Clerk: user_ y letras, cifras o guiones bajos. */
const USER_ID = /^user_\w{1,60}$/

function pageParam(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

export function parseModerationState(
  params: URLSearchParams,
): ModerationListState {
  const collection = params.get('coleccion')
  return {
    query: params.get('q') ?? '',
    status: MODERATION_STATUSES.find((s) => s === params.get('estado')) ?? null,
    page: pageParam(params.get('pagina')),
    collection: collection && USER_ID.test(collection) ? collection : null,
    plantsPage: pageParam(params.get('ppagina')),
  }
}

export function moderationSearchParams(
  state: ModerationListState,
): URLSearchParams {
  const params = new URLSearchParams()
  if (state.query !== '') params.set('q', state.query)
  if (state.status) params.set('estado', state.status)
  if (state.page > 1) params.set('pagina', String(state.page))
  if (state.collection) {
    params.set('coleccion', state.collection)
    if (state.plantsPage > 1) params.set('ppagina', String(state.plantsPage))
  }
  return params
}

/** Dirección de un estado del listado, para los enlaces. */
export function moderationHref(state: ModerationListState): string {
  const search = moderationSearchParams(state).toString()
  return search === ''
    ? MODERATION_PATHS.collections
    : `${MODERATION_PATHS.collections}?${search}`
}
