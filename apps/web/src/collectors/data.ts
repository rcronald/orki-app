import { isFlowerPattern } from '../collection/labels.ts'
import {
  photoCountOf,
  textOf,
  type CollectionPlant,
} from '../collection/model.ts'
import {
  CatalogSearchError,
  loadClient,
  throwIfAborted,
} from '../lib/catalogSearch.ts'
import { isBrowserOffline } from '../lib/connection.ts'
import type {
  FlowerColor,
  PlantLogEntryType,
  PlantType,
  PlantValidation,
} from '../lib/database.ts'
import { getPublicSupabase } from '../lib/supabase.ts'
import { LOG_ENTRY_TYPES, type LogEntry } from '../log/model.ts'
import type { StoredPlantPhoto } from '../photos/photo-rows.ts'

// Lectura de las colecciones públicas (#373, parte de #370): las cuatro
// funciones de solo lectura de la migración 20261203100000 (#371), con el
// cliente público (getPublicSupabase, sin token, con o sin sesión). Como el
// catálogo público (lib/publicCatalog.ts):
//
// - Devuelven el modelo de la app: las plantas como CollectionPlant, para
//   pintarlas con las mismas tarjetas y la misma ficha que «Mi colección».
// - Aceptan un AbortSignal y fallan con CatalogSearchError: cancelada, sin
//   conexión o fallo del servidor o de la red.
// - Una dirección o una planta que no existe y una de una colección privada
//   dan lo mismo: null.
// - Los tipos generados dan por no nulos campos que sí pueden llegar null
//   (el nombre científico, la especie, el apodo, las notas, los colores, las
//   rutas de las fotos, la miniatura de muestra y los textos del catálogo):
//   aquí todos se tratan como opcionales.

/** Coleccionistas por página (la base admite hasta 100). */
export const COLLECTORS_PAGE_SIZE = 24
/** Plantas por página de una colección (la base admite hasta 100). */
export const COLLECTION_PAGE_SIZE = 48

/** Un coleccionista del listado. */
export interface PublicCollector {
  name: string
  slug: string
  plantCount: number
  /** Miniatura de una de sus plantas, o null si ninguna tiene foto. */
  sampleThumbnailPath: string | null
}

/** Una página del listado de coleccionistas. */
export interface PublicCollectorsPage {
  collectors: PublicCollector[]
  total: number
  /** La página devuelta (la última si se pidió una mayor), desde 1. */
  page: number
  pageCount: number
}

/** Una página de la colección de un coleccionista. */
export interface PublicCollectionPage {
  collector: { name: string; slug: string; plantCount: number }
  plants: CollectionPlant[]
  page: number
  pageCount: number
}

/** La ficha de una planta de una colección pública. */
export interface PublicPlant {
  collector: { name: string; slug: string }
  plant: CollectionPlant
  photos: StoredPlantPhoto[]
  /** Los 100 registros más recientes, del más reciente al más antiguo. */
  logEntries: LogEntry[]
  /** Registros en total (puede ser mayor que logEntries.length). */
  logEntryCount: number
}

export interface PublicCollectorsOptions {
  signal?: AbortSignal
}

// Errores ----------------------------------------------------------------------

function toError(
  error: unknown,
  status: number,
  signal: AbortSignal | undefined,
): CatalogSearchError {
  if (signal?.aborted)
    return new CatalogSearchError('aborted', { cause: error })
  if (status === 0 && isBrowserOffline()) {
    return new CatalogSearchError('offline', { cause: error })
  }
  return new CatalogSearchError('failed', { cause: error })
}

type RpcResult<T> = PromiseLike<{
  data: T | null
  error: unknown
  status: number
}>

async function run<T>(
  request: RpcResult<T> & {
    abortSignal: (signal: AbortSignal) => RpcResult<T>
  },
  signal: AbortSignal | undefined,
): Promise<T | null> {
  const { data, error, status } = await (signal
    ? request.abortSignal(signal)
    : request)
  if (error) throw toError(error, status, signal)
  throwIfAborted(signal)
  return data
}

function client(signal: AbortSignal | undefined) {
  return loadClient(signal, getPublicSupabase)
}

// Filas ------------------------------------------------------------------------

/** Los datos de una planta que comparten la colección y la ficha. */
interface PlantRow {
  id: string
  code: string | null
  display_name: string | null
  entered_name: string
  species_id: string | null
  scientific_name: string | null
  genus_id: string
  genus_name: string
  type: PlantType
  validation: PlantValidation
  acquired_on: string
  origin: string | null
  location: string | null
  nickname: string | null
  notes: string | null
  flower_color: FlowerColor | null
  flower_secondary_color: FlowerColor | null
  flower_lip_color: FlowerColor | null
  flower_pattern: string | null
  flower_color_detail: string | null
  created_at: string
  updated_at: string
}

/** Lo que cambia entre la tarjeta y la ficha. */
interface PlantExtras {
  photoPath: string | null
  thumbnailPath: string | null
  photoInBloom: boolean
  photoCount: number
  characteristics: string | null
  genusDetails: string | null
}

function toPlant(row: PlantRow, extras: PlantExtras): CollectionPlant {
  const scientificName = textOf(row.scientific_name)
  const species =
    row.species_id !== null && scientificName !== null
      ? {
          id: row.species_id,
          scientificName,
          // Con especie, la planta tiene su tipo (lo pone la base).
          type:
            row.type === 'hybrid' ? ('hybrid' as const) : ('species' as const),
          // Solo se enlazan especies del catálogo; el estado no se muestra.
          status: 'validated' as const,
          characteristics: extras.characteristics,
        }
      : null
  return {
    id: row.id,
    displayName: species?.scientificName ?? row.entered_name,
    displayNameIsScientific: species !== null,
    enteredName: row.entered_name,
    species,
    genus: {
      id: row.genus_id,
      name: row.genus_name,
      details: extras.genusDetails,
    },
    type: row.type,
    validation: row.validation,
    // Solo se publican las activas.
    status: 'active',
    acquiredOn: row.acquired_on,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    origin: textOf(row.origin),
    location: textOf(row.location),
    nickname: textOf(row.nickname),
    flowerColor: row.flower_color ?? null,
    flowerSecondaryColor: row.flower_secondary_color ?? null,
    flowerLipColor: row.flower_lip_color ?? null,
    flowerPattern: isFlowerPattern(row.flower_pattern)
      ? row.flower_pattern
      : null,
    flowerColorDetail: textOf(row.flower_color_detail),
    photoInBloom: extras.photoInBloom,
    photoPath: extras.photoPath,
    thumbnailPath: extras.thumbnailPath,
    photoCount: extras.photoCount,
    code: textOf(row.code),
    notes: textOf(row.notes),
  }
}

/** Páginas de un total con su tamaño; al menos 1. */
function pageCountOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size))
}

// Listado ----------------------------------------------------------------------

/**
 * Una página del listado de coleccionistas (list_public_collectors), en orden
 * alfabético. Sin ninguno, una página vacía.
 */
export async function listPublicCollectors(
  page: number,
  { signal }: PublicCollectorsOptions = {},
): Promise<PublicCollectorsPage> {
  const supabase = await client(signal)
  const rows = await run(
    supabase.rpc('list_public_collectors', {
      page_size: COLLECTORS_PAGE_SIZE,
      page_number: page,
    }),
    signal,
  )
  const list = rows ?? []
  const first = list.at(0)
  const total = first?.total_count ?? 0
  return {
    collectors: list.map((row) => ({
      name: row.display_name,
      slug: row.slug,
      plantCount: row.plant_count,
      sampleThumbnailPath: textOf(row.sample_thumbnail_path),
    })),
    total,
    page: first?.current_page ?? 1,
    pageCount: pageCountOf(total, COLLECTORS_PAGE_SIZE),
  }
}

// Colección --------------------------------------------------------------------

/**
 * La cabecera y una página de las plantas de una colección pública
 * (get_public_collector y list_public_collection, a la vez). null si la
 * dirección no existe o la colección es privada.
 */
export async function getPublicCollection(
  slug: string,
  page: number,
  { signal }: PublicCollectorsOptions = {},
): Promise<PublicCollectionPage | null> {
  const supabase = await client(signal)
  const [collectors, rows] = await Promise.all([
    run(supabase.rpc('get_public_collector', { target_slug: slug }), signal),
    run(
      supabase.rpc('list_public_collection', {
        target_slug: slug,
        page_size: COLLECTION_PAGE_SIZE,
        page_number: page,
      }),
      signal,
    ),
  ])
  const collector = collectors?.at(0)
  if (collector === undefined) return null
  const list = rows ?? []
  return {
    collector: {
      name: collector.display_name,
      slug: collector.slug,
      plantCount: collector.plant_count,
    },
    plants: list.map((row) => {
      const photoPath = textOf(row.photo_path)
      return toPlant(row, {
        photoPath,
        thumbnailPath: textOf(row.thumbnail_path),
        photoInBloom: row.main_photo_in_bloom === true,
        photoCount: photoCountOf(row.photo_count, photoPath),
        characteristics: null,
        genusDetails: null,
      })
    }),
    page: list.at(0)?.current_page ?? 1,
    pageCount: pageCountOf(collector.plant_count, COLLECTION_PAGE_SIZE),
  }
}

// Ficha ------------------------------------------------------------------------

/** Un objeto JSON, o null. */
function objectOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function isLogType(value: unknown): value is PlantLogEntryType {
  return LOG_ENTRY_TYPES.includes(value as PlantLogEntryType)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Las fotos de la ficha (jsonb), en orden; las que no traen rutas, fuera. */
function photosOf(value: unknown, plantId: string): StoredPlantPhoto[] {
  if (!Array.isArray(value)) return []
  const photos: StoredPlantPhoto[] = []
  for (const item of value) {
    const row = objectOf(item)
    const photoPath = stringOf(row?.photo_path)
    const thumbnailPath = stringOf(row?.thumbnail_path)
    if (row === null || photoPath === null || thumbnailPath === null) continue
    const position = typeof row.position === 'number' ? row.position : 0
    photos.push({
      // Las filas públicas no llevan id: la ruta es única.
      id: photoPath,
      plantId,
      photoPath,
      thumbnailPath,
      inBloom: row.in_bloom === true,
      takenAt: stringOf(row.taken_at),
      note: textOf(row.note),
      position,
      createdAt: '',
    })
  }
  return photos.sort((a, b) => a.position - b.position)
}

/** Los registros de la bitácora (jsonb); los que no se entienden, fuera. */
function logEntriesOf(value: unknown, plantId: string): LogEntry[] {
  if (!Array.isArray(value)) return []
  const entries: LogEntry[] = []
  for (const item of value) {
    const row = objectOf(item)
    const id = stringOf(row?.id)
    const title = stringOf(row?.title)
    const createdAt = stringOf(row?.created_at)
    if (
      row === null ||
      id === null ||
      title === null ||
      createdAt === null ||
      !isLogType(row.type)
    ) {
      continue
    }
    const photoPath = stringOf(row.photo_path)
    const thumbnailPath = stringOf(row.thumbnail_path)
    const withPhoto = photoPath !== null && thumbnailPath !== null
    entries.push({
      id,
      plantId,
      type: row.type,
      title,
      description: textOf(row.description),
      photoPath: withPhoto ? photoPath : null,
      thumbnailPath: withPhoto ? thumbnailPath : null,
      inBloom: typeof row.in_bloom === 'boolean' ? row.in_bloom : null,
      createdAt,
    })
  }
  return entries
}

/**
 * La ficha de una planta (get_public_plant), con todas sus fotos y su
 * bitácora. null si la colección no existe o es privada, o la planta no es
 * suya o no está activa. Un id que no es un uuid no se pide.
 */
export async function getPublicPlant(
  slug: string,
  plantId: string,
  { signal }: PublicCollectorsOptions = {},
): Promise<PublicPlant | null> {
  throwIfAborted(signal)
  // Postgres respondería con un error de tipo en lugar de «no existe».
  if (!UUID.test(plantId)) return null
  const supabase = await client(signal)
  const rows = await run(
    supabase.rpc('get_public_plant', {
      target_slug: slug,
      target_plant_id: plantId,
    }),
    signal,
  )
  const row = rows?.at(0)
  if (row === undefined) return null
  const photos = photosOf(row.photos, row.id)
  const main = photos.at(0)
  return {
    collector: { name: row.collector_name, slug: row.collector_slug },
    plant: toPlant(row, {
      photoPath: main?.photoPath ?? null,
      thumbnailPath: main?.thumbnailPath ?? null,
      photoInBloom: main?.inBloom ?? false,
      photoCount: photos.length,
      characteristics: textOf(row.species_characteristics),
      genusDetails: textOf(row.genus_details),
    }),
    photos,
    logEntries: logEntriesOf(row.log_entries, row.id),
    logEntryCount: row.log_entry_count,
  }
}
