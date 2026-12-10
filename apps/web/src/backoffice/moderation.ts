import {
  CatalogAdminError,
  loadClient,
  toAdminError,
  type NumberedPage,
} from '../lib/catalogAdmin.ts'
import { catalogWriteMessage } from '../lib/catalogWrites.ts'
import type { Database } from '../lib/database.ts'
import {
  createPlantImageSource,
  type PlantImageSource,
} from '../photos/read.ts'

// Moderación de las colecciones públicas en el backoffice (#378, parte de
// #376). Llama a las funciones de administrador de la migración
// 20261204100000_moderacion_de_colecciones_publicas.sql (ver
// supabase/README.md, «Moderación de las colecciones públicas») y, para el
// listado de todos los coleccionistas (#386, parte de #384), a
// list_moderation_collectors() de 20261210100000_listado_de_coleccionistas.sql.
//
// - Lecturas: fallan con CatalogAdminError, como las del catálogo (sin
//   conexión, sesión, permiso o fallo), y aceptan un AbortSignal.
// - Escrituras: devuelven true si cambiaron algo y false si ya estaba así (la
//   base devuelve null: dos administradores a la vez, un doble clic). Fallan
//   con ModerationError, que lleva el mensaje en español a partir del motivo
//   que la base pone en `details`.

type Functions = Database['public']['Functions']
type CollectionRow = Functions['list_moderation_collections']['Returns'][number]
type CollectorRow = Functions['list_moderation_collectors']['Returns'][number]
type PlantRow = Functions['list_moderation_plants']['Returns'][number]
type LogRow = Functions['list_moderation_log']['Returns'][number]

export const MODERATION_STATUSES = [
  'public',
  'retired',
  'rename_required',
  'private',
] as const
export type ModerationStatus = (typeof MODERATION_STATUSES)[number]

export type RenameField = 'name' | 'slug' | 'both'

// Textos -------------------------------------------------------------------------

export const MODERATION_STATUS_LABEL: Record<ModerationStatus, string> = {
  public: 'Pública',
  retired: 'Retirada',
  rename_required: 'Cambio pedido',
  private: 'Privada',
}

/** Lo que el administrador pidió cambiar, para una frase. */
export const RENAME_FIELD_TEXT: Record<RenameField, string> = {
  name: 'el nombre público',
  slug: 'la dirección',
  both: 'el nombre público y la dirección',
}

/** El nombre de una colección para un título o una frase. */
export function collectionLabel(name: string | null): string {
  return name === null ? 'Colección sin nombre' : `«${name}»`
}

/** Tope del motivo en la base (private.clean_moderation_reason). */
export const MAX_REASON_LENGTH = 500

/** Filas por página: las de la base por defecto. */
export const COLLECTIONS_PAGE_SIZE = 20
export const PLANTS_PAGE_SIZE = 48

export interface ModerationCollection {
  userId: string
  name: string | null
  slug: string | null
  since: string | null
  status: ModerationStatus
  activePlantCount: number
  hiddenPlantCount: number
  blockedAt: string | null
  blockedReason: string | null
  renameField: RenameField | null
  renameReason: string | null
  renameRequestedAt: string | null
  nameNotAllowed: boolean
  slugNotAllowed: boolean
}

/**
 * Quien tiene plantas pero no fila en profiles (#384): sin nombre, dirección
 * ni estado, y sin acciones de moderación (retirar, liberar y pedir un cambio
 * escriben en profiles).
 */
export interface CollectorWithoutProfile {
  userId: string
  activePlantCount: number
  hiddenPlantCount: number
}

/** Una fila del listado de coleccionistas: con perfil o sin él. */
export type ModerationCollector =
  | ({ hasProfile: true } & ModerationCollection)
  | ({ hasProfile: false } & CollectorWithoutProfile)

export interface ModerationPlant {
  id: string
  code: string | null
  displayName: string
  genusName: string | null
  status: PlantRow['status']
  nickname: string | null
  notes: string | null
  location: string | null
  origin: string | null
  thumbnailPath: string | null
  photoCount: number
  logEntryCount: number
  hiddenAt: string | null
  hiddenReason: string | null
}

export interface ModerationLogEntry {
  id: number
  createdAt: string
  actor: string
  action: string
  userId: string | null
  collectionName: string | null
  collectionSlug: string | null
  plantCode: string | null
  word: string | null
  reason: string
  /** Lo que se pidió cambiar (require_rename). */
  renameField: RenameField | null
}

export interface ModerationLogPage {
  entries: ModerationLogEntry[]
  hasMore: boolean
}

export interface BlockedWord {
  word: string
  wholeWord: boolean
  createdAt: string
  /** null: viene de la lista inicial (una migración). */
  createdBy: string | null
}

export interface ModerationSource {
  /** Todos los coleccionistas, por id de Clerk (#384). */
  listCollectors(options: {
    query: string
    status: ModerationStatus | null
    page: number
    signal?: AbortSignal
  }): Promise<NumberedPage<ModerationCollector>>
  /**
   * Un coleccionista por su id: su colección si tiene perfil, la fila sin
   * perfil si solo tiene plantas, o null si no hay nada (eliminó la cuenta).
   */
  collection(
    userId: string,
    signal?: AbortSignal,
  ): Promise<ModerationCollector | null>
  listPlants(
    userId: string,
    page: number,
    signal?: AbortSignal,
  ): Promise<NumberedPage<ModerationPlant>>
  /** El registro (todo o el de una colección), por páginas de clave. */
  listLog(options: {
    userId?: string
    before?: number
    signal?: AbortSignal
  }): Promise<ModerationLogPage>
  listWords(signal?: AbortSignal): Promise<BlockedWord[]>
  retire(userId: string, reason: string): Promise<boolean>
  release(userId: string, reason: string): Promise<boolean>
  requireRename(
    userId: string,
    field: RenameField,
    reason: string,
  ): Promise<boolean>
  hidePlant(plantId: string, reason: string): Promise<boolean>
  releasePlant(plantId: string, reason: string): Promise<boolean>
  addWord(word: string, wholeWord: boolean, reason: string): Promise<boolean>
  removeWord(word: string, reason: string): Promise<boolean>
  /** Fotos de las plantas: con la sesión y sin guardarlas en Cache Storage. */
  images(): PlantImageSource
}

// Errores -------------------------------------------------------------------------

const REASON_MESSAGE: Record<string, string> = {
  reason_required: 'Escribe el motivo.',
  reason_too_long: `El motivo pasa de ${MAX_REASON_LENGTH} caracteres: acórtalo.`,
  invalid_rename_field:
    'Elige qué hay que cambiar: el nombre, la dirección o los dos.',
  invalid_word:
    'La palabra tiene que quedar de 3 a 40 letras, sin contar espacios, cifras ni signos.',
  whole_word_required:
    'Elige si cuenta solo como palabra completa o en cualquier parte.',
  duplicate_word: 'Esa palabra ya está en la lista.',
  collection_not_found:
    'Esta colección ya no existe: su dueño pudo eliminar la cuenta. No se cambió nada.',
  plant_not_found:
    'Esta planta ya no existe: su dueño pudo borrarla. No se cambió nada.',
  word_not_found: 'Esa palabra ya no está en la lista. No se cambió nada.',
}

export class ModerationError extends Error {
  /** El motivo de la base (reason_required...) o el de la conexión. */
  readonly reason: string

  constructor(reason: string, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'ModerationError'
    this.reason = reason
  }
}

/** El mensaje de un error de escritura cualquiera. */
export function moderationErrorMessage(error: unknown): string {
  return error instanceof ModerationError
    ? error.message
    : catalogWriteMessage('failed')
}

function fromDatabase(error: unknown, status: number): ModerationError {
  const details = (error as { details?: unknown } | null)?.details
  if (typeof details === 'string' && details.startsWith('{')) {
    try {
      const reason = String(
        (JSON.parse(details) as { reason?: unknown }).reason,
      )
      const message = REASON_MESSAGE[reason]
      if (message) return new ModerationError(reason, message, { cause: error })
    } catch {
      // Un detalle que no es JSON: cuenta como fallo.
    }
  }
  const reason = toAdminError(error, status, undefined).reason
  const problem = reason === 'aborted' ? 'failed' : reason
  return new ModerationError(problem, catalogWriteMessage(problem), {
    cause: error,
  })
}

// Conversión --------------------------------------------------------------------

/** Los tipos generados no saben que estas columnas pueden ser nulas. */
const orNull = <T>(value: T | null | undefined): T | null => value ?? null

function isRenameField(value: unknown): value is RenameField {
  return value === 'name' || value === 'slug' || value === 'both'
}

function toCollection(row: CollectionRow): ModerationCollection {
  return {
    userId: row.user_id,
    name: orNull(row.public_name),
    slug: orNull(row.public_slug),
    since: orNull(row.public_since),
    status: MODERATION_STATUSES.find((s) => s === row.status) ?? 'private',
    activePlantCount: Number(row.active_plant_count),
    hiddenPlantCount: Number(row.hidden_plant_count),
    blockedAt: orNull(row.blocked_at),
    blockedReason: orNull(row.blocked_reason),
    renameField: isRenameField(row.rename_field) ? row.rename_field : null,
    renameReason: orNull(row.rename_reason),
    renameRequestedAt: orNull(row.rename_requested_at),
    nameNotAllowed: row.name_not_allowed === true,
    slugNotAllowed: row.slug_not_allowed === true,
  }
}

function toCollector(row: CollectorRow): ModerationCollector {
  if (row.has_profile === false) {
    return {
      hasProfile: false,
      userId: row.user_id,
      activePlantCount: Number(row.active_plant_count),
      hiddenPlantCount: Number(row.hidden_plant_count),
    }
  }
  return { hasProfile: true, ...toCollection(row) }
}

function toPlant(row: PlantRow): ModerationPlant {
  return {
    id: row.id,
    code: orNull(row.code),
    displayName: orNull(row.display_name) ?? orNull(row.entered_name) ?? '',
    genusName: orNull(row.genus_name),
    status: row.status,
    nickname: orNull(row.nickname),
    notes: orNull(row.notes),
    location: orNull(row.location),
    origin: orNull(row.origin),
    thumbnailPath: orNull(row.thumbnail_path),
    photoCount: Number(row.photo_count),
    logEntryCount: Number(row.log_entry_count),
    hiddenAt: orNull(row.hidden_at),
    hiddenReason: orNull(row.hidden_reason),
  }
}

function toLogEntry(row: LogRow): ModerationLogEntry {
  const details = row.details as { field?: unknown } | null
  return {
    id: Number(row.entry_id),
    createdAt: row.created_at,
    actor: row.actor,
    action: row.action,
    userId: orNull(row.user_id),
    collectionName: orNull(row.collection_name),
    collectionSlug: orNull(row.collection_slug),
    plantCode: orNull(row.plant_code),
    word: orNull(row.word),
    reason: row.reason,
    renameField: isRenameField(details?.field) ? details.field : null,
  }
}

function numbered<R, T>(
  rows: (R & { total_count: number; current_page: number })[],
  convert: (row: R) => T,
  page: number,
): NumberedPage<T> {
  const first = rows[0]
  return {
    rows: rows.map(convert),
    total: first ? Number(first.total_count) : 0,
    page: first ? Number(first.current_page) : page,
  }
}

// Supabase ------------------------------------------------------------------------

interface Response<T> {
  data: T | null
  error: unknown
  status: number
}

type ReadName =
  | 'list_moderation_collections'
  | 'list_moderation_collectors'
  | 'list_moderation_plants'
  | 'list_moderation_log'
  | 'list_blocked_words'

async function read<N extends ReadName>(
  name: N,
  args: Functions[N]['Args'],
  signal: AbortSignal | undefined,
): Promise<Functions[N]['Returns']> {
  const supabase = await loadClient(signal)
  const request = supabase.rpc(name, args)
  let response: Response<Functions[N]['Returns']>
  try {
    response = (await (signal
      ? request.abortSignal(signal)
      : request)) as Response<Functions[N]['Returns']>
  } catch (error) {
    throw toAdminError(error, 0, signal)
  }
  if (response.error) {
    throw toAdminError(response.error, response.status, signal)
  }
  if (signal?.aborted) throw new CatalogAdminError('aborted')
  return response.data ?? ([] as Functions[N]['Returns'])
}

type WriteName =
  | 'retire_public_collection'
  | 'release_public_collection'
  | 'require_public_rename'
  | 'hide_public_plant'
  | 'release_public_plant'
  | 'add_blocked_word'
  | 'remove_blocked_word'

async function write<N extends WriteName>(
  name: N,
  args: Functions[N]['Args'],
): Promise<boolean> {
  let response: Response<number>
  try {
    const supabase = await loadClient(undefined)
    response = (await supabase.rpc(name, args)) as Response<number>
  } catch (error) {
    throw fromDatabase(error, 0)
  }
  if (response.error) throw fromDatabase(response.error, response.status)
  return response.data !== null
}

let images: PlantImageSource | undefined

export const supabaseModerationSource: ModerationSource = {
  async listCollectors({ query, status, page, signal }) {
    const args: Functions['list_moderation_collectors']['Args'] = {
      page_size: COLLECTIONS_PAGE_SIZE,
      page_number: page,
    }
    if (query.trim() !== '') args.search_text = query.trim()
    if (status) args.status_filter = status
    const rows = await read('list_moderation_collectors', args, signal)
    return numbered(rows, toCollector, page)
  },

  async collection(userId, signal) {
    const rows = await read(
      'list_moderation_collections',
      { target_user_id: userId },
      signal,
    )
    const row = rows[0]
    if (row) return { hasProfile: true, ...toCollection(row) }
    // Sin perfil: list_moderation_collections() no lo trae. La búsqueda del
    // listado completo encuentra el id exacto (y quizá algún nombre o
    // dirección que lo contenga: se queda solo con la fila de ese id).
    const found = await read(
      'list_moderation_collectors',
      { search_text: userId, page_size: 100 },
      signal,
    )
    const collector = found.find((candidate) => candidate.user_id === userId)
    return collector ? toCollector(collector) : null
  },

  async listPlants(userId, page, signal) {
    const rows = await read(
      'list_moderation_plants',
      {
        target_user_id: userId,
        page_size: PLANTS_PAGE_SIZE,
        page_number: page,
      },
      signal,
    )
    return numbered(rows, toPlant, page)
  },

  async listLog({ userId, before, signal }) {
    const args: Functions['list_moderation_log']['Args'] = {}
    if (userId !== undefined) args.target_user_id = userId
    if (before !== undefined) args.before_entry_id = before
    const rows = await read('list_moderation_log', args, signal)
    return {
      entries: rows.map(toLogEntry),
      hasMore: rows[0]?.has_more === true,
    }
  },

  async listWords(signal) {
    const rows = await read('list_blocked_words', {}, signal)
    return rows.map((row) => ({
      word: row.word,
      wholeWord: row.whole_word,
      createdAt: row.created_at,
      createdBy: orNull(row.created_by),
    }))
  },

  retire: (userId, reason) =>
    write('retire_public_collection', { target_user_id: userId, reason }),
  release: (userId, reason) =>
    write('release_public_collection', { target_user_id: userId, reason }),
  requireRename: (userId, field, reason) =>
    write('require_public_rename', {
      target_user_id: userId,
      rename_field: field,
      reason,
    }),
  hidePlant: (plantId, reason) =>
    write('hide_public_plant', { target_plant_id: plantId, reason }),
  releasePlant: (plantId, reason) =>
    write('release_public_plant', { target_plant_id: plantId, reason }),
  addWord: (word, wholeWord, reason) =>
    write('add_blocked_word', {
      new_word: word,
      match_whole_word: wholeWord,
      reason,
    }),
  removeWord: (word, reason) =>
    write('remove_blocked_word', { target_word: word, reason }),

  // Como las fotos de las propuestas (source.ts): son de otros usuarios y el
  // administrador deja de poder leerlas al liberar lo moderado.
  images() {
    images ??= createPlantImageSource({ thumbnailCache: null })
    return images
  },
}
