import {
  isNameValid,
  isSlugWellFormed,
  normalizeName,
  normalizeSlug,
  PRIVATE_PROFILE,
  PublicCollectionError,
  type PublicCollectionServices,
  type PublicProfile,
  type SlugAvailability,
} from './public-collection.ts'

// La colección pública en memoria, con las reglas de la base que importan a
// la pantalla (#372): formato y reservadas de la dirección, nombre válido,
// dirección única (23505 → slug-taken) y la fecha que pone la base al
// activar. Para las pruebas unitarias; las de extremo a extremo usan el
// Supabase simulado (e2e/soporte/supabase-simulado.ts).

/** Unas cuantas de las reservadas de la base (collection_slug_problem). */
const RESERVED = new Set(['admin', 'coleccionistas', 'cuenta', 'orqui'])

type Operation = 'load' | 'save' | 'unpublish'

export interface MemoryPublicCollection extends PublicCollectionServices {
  /** Lo guardado de la persona. */
  profile: PublicProfile
  /** Direcciones de otras personas. */
  readonly taken: Set<string>
  /** Llamadas hechas, en orden: «load», «save», «unpublish», «check:<dir>». */
  readonly calls: string[]
  /** Hace fallar la próxima llamada a esa operación con ese error. */
  failNext(operation: Operation, error: Error): void
}

export function memoryPublicCollection({
  profile = PRIVATE_PROFILE,
  taken = [],
  now = '2026-12-03T15:00:00.000Z',
}: {
  profile?: PublicProfile
  taken?: string[]
  now?: string
} = {}): MemoryPublicCollection {
  const failures = new Map<Operation, Error>()

  /** El error preparado para la operación (una sola vez), o el de la regla. */
  function failure(operation: Operation): Error | undefined {
    const error = failures.get(operation)
    failures.delete(operation)
    return error
  }

  /** Lo que rechazaría la base al guardar, o undefined. */
  function rejection(name: string, slug: string): Error | undefined {
    if (!isNameValid(name)) return new PublicCollectionError('name-invalid')
    if (!isSlugWellFormed(slug)) {
      return new PublicCollectionError('slug-invalid')
    }
    if (RESERVED.has(slug)) return new PublicCollectionError('slug-reserved')
    if (store.taken.has(slug)) return new PublicCollectionError('slug-taken')
    return undefined
  }

  const store: MemoryPublicCollection = {
    profile,
    taken: new Set(taken),
    calls: [],
    failNext(operation, error) {
      failures.set(operation, error)
    },
    load() {
      store.calls.push('load')
      const error = failure('load')
      if (error) return Promise.reject(error)
      return Promise.resolve(store.profile)
    },
    save(_userId, change) {
      store.calls.push('save')
      const slug = normalizeSlug(change.slug)
      const error = failure('save') ?? rejection(change.name, slug)
      if (error) return Promise.reject(error)
      store.profile = {
        name: normalizeName(change.name),
        slug,
        since: change.public ? (store.profile.since ?? now) : null,
      }
      return Promise.resolve(store.profile)
    },
    unpublish() {
      store.calls.push('unpublish')
      const error = failure('unpublish')
      if (error) return Promise.reject(error)
      store.profile = { ...store.profile, since: null }
      return Promise.resolve(store.profile)
    },
    check(slug) {
      const normalized = normalizeSlug(slug)
      store.calls.push(`check:${normalized}`)
      let result: SlugAvailability
      if (!isSlugWellFormed(normalized)) result = 'invalid'
      else if (RESERVED.has(normalized)) result = 'reserved'
      else if (store.taken.has(normalized)) result = 'taken'
      else if (store.profile.slug === normalized) result = 'own'
      else result = 'available'
      return Promise.resolve(result)
    },
  }
  return store
}
