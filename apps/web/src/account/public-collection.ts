import { offlineOr } from '../lib/connection.ts'
import { ensureProfile } from '../lib/profile.ts'
import {
  getSupabase,
  sessionTokenFailure,
  type OrkiSupabaseClient,
} from '../lib/supabase.ts'

// Colección pública desde «Tu cuenta» (#372, parte de #370).
//
// La base (migración 20261203100000_colecciones_publicas.sql, #371) guarda en
// la fila propia de profiles el nombre público, la dirección y desde cuándo
// la colección es pública (null = privada). No hay función de escritura: se
// activa con un update de las tres columnas (public_since con cualquier valor
// no nulo: la base pone la fecha) y se desactiva poniendo public_since a null.
// Al desactivar se conservan el nombre y la dirección, así que volver a
// activarla es un clic. Las reglas viven en la base y llegan como errores:
// - 23505 en profiles_public_slug_key: la dirección ya es de otra persona;
// - 23514 en profiles_public_slug_format, profiles_public_slug_not_reserved o
//   profiles_public_name_valid: formato, palabra reservada o nombre.
// check_collection_slug() dice antes de guardar si una dirección está libre,
// sin decir de quién es; lo que manda es la restricción al guardar.
//
// Moderación (#379, migración 20261204100000_moderacion_de_colecciones_publicas.sql):
// - el equipo puede retirar la colección (public_blocked_at y su motivo): no
//   se puede activar (23514 en profiles_public_not_blocked);
// - o pedir que cambie el nombre, la dirección o los dos (public_rename_*):
//   la deja privada y borra lo pedido; el aviso se va al volver a activarla;
// - un nombre o una dirección con una palabra de la lista no se guarda
//   (23514 en profiles_public_name_allowed o profiles_public_slug_allowed);
//   check_public_name() y check_collection_slug() lo dicen antes.
// El dueño lee esas columnas de su fila y no puede escribirlas.

/** Lo que guarda el perfil de la colección pública. */
export interface PublicProfile {
  name: string | null
  slug: string | null
  /** Desde cuándo es pública (ISO 8601); null si es privada. */
  since: string | null
  /** El motivo si el equipo la retiró (no se puede activar); si no, null. */
  retiredReason?: string | null
  /** Lo que el equipo pidió cambiar y por qué; si nada, null. */
  renameRequest?: { field: RenameField; reason: string } | null
}

/** Lo que el equipo puede pedir que cambie. */
export type RenameField = 'name' | 'slug' | 'both'

export const PRIVATE_PROFILE: PublicProfile = {
  name: null,
  slug: null,
  since: null,
}

/** Respuesta de check_collection_slug(). */
export type SlugAvailability =
  'available' | 'own' | 'taken' | 'reserved' | 'not_allowed' | 'invalid'

/**
 * Por qué no se pudo leer o guardar:
 * - offline y session-ended: sin conexión o sin sesión;
 * - slug-taken, slug-reserved, slug-invalid y name-invalid: lo rechazó la base;
 * - name-not-allowed y slug-not-allowed: tienen una palabra de la lista;
 * - retired: el equipo retiró la colección y no se puede activar;
 * - failed: cualquier otro fallo.
 */
export type PublicCollectionFailure =
  | 'offline'
  | 'session-ended'
  | 'slug-taken'
  | 'slug-reserved'
  | 'slug-invalid'
  | 'name-invalid'
  | 'name-not-allowed'
  | 'slug-not-allowed'
  | 'retired'
  | 'failed'

export class PublicCollectionError extends Error {
  readonly reason: PublicCollectionFailure

  constructor(reason: PublicCollectionFailure, options?: { cause?: unknown }) {
    super(`Colección pública: ${reason}`, options)
    this.name = 'PublicCollectionError'
    this.reason = reason
  }
}

/** El motivo de un error cualquiera; lo desconocido cuenta como failed. */
export function publicCollectionFailureOf(
  error: unknown,
): PublicCollectionFailure {
  return error instanceof PublicCollectionError ? error.reason : 'failed'
}

/** Lo que se guarda: el nombre y la dirección, y si queda pública. */
export interface PublicProfileChange {
  name: string
  slug: string
  /** true: pública (si ya lo era, conserva su fecha); false: privada. */
  public: boolean
}

/** Lo que hace la sección en la base; las pruebas pasan los suyos. */
export interface PublicCollectionServices {
  load(userId: string): Promise<PublicProfile>
  save(userId: string, change: PublicProfileChange): Promise<PublicProfile>
  /** Solo la desactiva: conserva el nombre y la dirección. */
  unpublish(userId: string): Promise<PublicProfile>
  check(slug: string, signal?: AbortSignal): Promise<SlugAvailability>
  /** Si el nombre tiene una palabra de la lista (check_public_name). */
  checkName(name: string, signal?: AbortSignal): Promise<boolean>
}

// Dirección -------------------------------------------------------------------

/** Longitudes de la base (collection_slug_problem y profiles_public_name_valid). */
export const SLUG_MIN_LENGTH = 3
export const SLUG_MAX_LENGTH = 30
export const NAME_MIN_LENGTH = 2
export const NAME_MAX_LENGTH = 40

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Como la guarda la base: sin espacios alrededor y en minúsculas. */
export function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase()
}

/** Si la dirección tiene la forma que acepta la base (sin mirar reservadas). */
export function isSlugWellFormed(slug: string): boolean {
  const normalized = normalizeSlug(slug)
  return (
    normalized.length >= SLUG_MIN_LENGTH &&
    normalized.length <= SLUG_MAX_LENGTH &&
    SLUG_PATTERN.test(normalized)
  )
}

/**
 * Dirección sugerida a partir del nombre: sin tildes, en minúsculas, con
 * guiones entre palabras y como mucho 30 caracteres. «Ana María López» →
 * «ana-maria-lopez». Puede salir corta o vacía (un nombre de un solo signo):
 * la comprobación lo dice.
 */
export function suggestSlug(name: string): string {
  const full = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (full.length <= SLUG_MAX_LENGTH) return full
  // Más larga: sin la palabra que quedaría cortada, si hay otras antes.
  const cut = full.slice(0, SLUG_MAX_LENGTH)
  const lastBreak = cut.lastIndexOf('-')
  return full[SLUG_MAX_LENGTH] === '-' || lastBreak <= 0
    ? cut.replace(/-+$/, '')
    : cut.slice(0, lastBreak)
}

/** El nombre como lo guarda la base: sin espacios sobrantes. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** Si el nombre cumple la longitud y tiene alguna letra o número. */
export function isNameValid(name: string): boolean {
  const normalized = normalizeName(name)
  const length = [...normalized].length
  return (
    length >= NAME_MIN_LENGTH &&
    length <= NAME_MAX_LENGTH &&
    /[\p{L}\p{N}]/u.test(normalized)
  )
}

// Supabase ---------------------------------------------------------------------

const COLUMNS =
  'public_name, public_slug, public_since, public_blocked_reason, public_rename_field, public_rename_reason'

interface ProfileRow {
  public_name: string | null
  public_slug: string | null
  public_since: string | null
  public_blocked_reason?: string | null
  public_rename_field?: string | null
  public_rename_reason?: string | null
}

function toPublicProfile(row: ProfileRow | null): PublicProfile {
  if (row === null) return PRIVATE_PROFILE
  return {
    name: row.public_name,
    slug: row.public_slug,
    since: row.public_since,
    retiredReason: row.public_blocked_reason ?? null,
    renameRequest:
      row.public_rename_field === 'name' ||
      row.public_rename_field === 'slug' ||
      row.public_rename_field === 'both'
        ? {
            field: row.public_rename_field,
            reason: row.public_rename_reason ?? '',
          }
        : null,
  }
}

const CONSTRAINT_REASON: Record<string, PublicCollectionFailure> = {
  profiles_public_slug_key: 'slug-taken',
  profiles_public_slug_format: 'slug-invalid',
  profiles_public_slug_not_reserved: 'slug-reserved',
  profiles_public_name_valid: 'name-invalid',
  profiles_public_name_allowed: 'name-not-allowed',
  profiles_public_slug_allowed: 'slug-not-allowed',
  profiles_public_not_blocked: 'retired',
}

/** Error de postgrest-js (con el estado HTTP) como PublicCollectionError. */
export function fromPostgrest(
  error: unknown,
  status: number,
): PublicCollectionError {
  const token = sessionTokenFailure(error)
  if (token !== null) {
    return new PublicCollectionError(
      token === 'failed' ? offlineOr('failed') : token,
      { cause: error },
    )
  }
  if (status === 0) {
    return new PublicCollectionError(offlineOr('failed'), { cause: error })
  }
  if (status === 401) {
    return new PublicCollectionError('session-ended', { cause: error })
  }
  const { code, message } = error as { code?: unknown; message?: unknown }
  if (code === '23505' || code === '23514') {
    const text = typeof message === 'string' ? message : ''
    const constraint = /constraint "([^"]+)"/.exec(text)?.[1] ?? ''
    const reason = CONSTRAINT_REASON[constraint]
    if (reason !== undefined) {
      return new PublicCollectionError(reason, { cause: error })
    }
  }
  return new PublicCollectionError('failed', { cause: error })
}

interface Options {
  getClient?: () => Promise<OrkiSupabaseClient>
  /** Crea el perfil si aún no existe (lib/profile.ts). */
  ensure?: (userId: string) => Promise<boolean>
}

export function createSupabasePublicCollectionServices({
  getClient = getSupabase,
  ensure = ensureProfile,
}: Options = {}): PublicCollectionServices {
  async function client(): Promise<OrkiSupabaseClient> {
    try {
      return await getClient()
    } catch (error) {
      throw new PublicCollectionError(offlineOr('failed'), { cause: error })
    }
  }

  async function update(
    userId: string,
    values: Partial<ProfileRow>,
  ): Promise<PublicProfile> {
    // El perfil lo crea la app al entrar (ProfileBootstrap); si aún no
    // estuviera, el update no cambiaría ninguna fila.
    await ensure(userId)
    const { data, error, status } = await (
      await client()
    )
      .from('profiles')
      .update(values)
      .eq('id', userId)
      .select(COLUMNS)
      .maybeSingle()
    if (error) throw fromPostgrest(error, status)
    if (data === null) throw new PublicCollectionError('failed')
    return toPublicProfile(data)
  }

  return {
    async load(userId) {
      const { data, error, status } = await (
        await client()
      )
        .from('profiles')
        .select(COLUMNS)
        .eq('id', userId)
        .maybeSingle()
      if (error) throw fromPostgrest(error, status)
      return toPublicProfile(data)
    },

    save(userId, change) {
      return update(userId, {
        public_name: normalizeName(change.name),
        public_slug: normalizeSlug(change.slug),
        // Cualquier valor no nulo la hace pública; la base pone la fecha (o
        // conserva la que tenía si ya lo era).
        public_since: change.public ? new Date().toISOString() : null,
      })
    },

    unpublish(userId) {
      return update(userId, { public_since: null })
    },

    async check(slug, signal) {
      const request = (await client()).rpc('check_collection_slug', {
        candidate: normalizeSlug(slug),
      })
      const { data, error, status } = await (signal
        ? request.abortSignal(signal)
        : request)
      if (error) throw fromPostgrest(error, status)
      return isAvailability(data) ? data : 'invalid'
    },

    async checkName(name, signal) {
      const request = (await client()).rpc('check_public_name', {
        candidate: normalizeName(name),
      })
      const { data, error, status } = await (signal
        ? request.abortSignal(signal)
        : request)
      if (error) throw fromPostgrest(error, status)
      return data === 'not_allowed'
    },
  }
}

function isAvailability(value: unknown): value is SlugAvailability {
  return (
    value === 'available' ||
    value === 'own' ||
    value === 'taken' ||
    value === 'reserved' ||
    value === 'not_allowed' ||
    value === 'invalid'
  )
}

let shared: PublicCollectionServices | undefined

/** Los de la app, con el cliente compartido. */
export function appPublicCollectionServices(): PublicCollectionServices {
  shared ??= createSupabasePublicCollectionServices()
  return shared
}
