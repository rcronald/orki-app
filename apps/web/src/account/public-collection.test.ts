import { describe, expect, it, vi } from 'vitest'
import type { OrkiSupabaseClient } from '../lib/supabase.ts'
import { SessionTokenError } from '../lib/supabase.ts'
import {
  createSupabasePublicCollectionServices,
  fromPostgrest,
  isNameValid,
  isSlugWellFormed,
  suggestSlug,
} from './public-collection.ts'

const USER = 'user_prueba'

describe('suggestSlug', () => {
  it.each([
    ['Ana María López', 'ana-maria-lopez'],
    ['  Orquídeas de   la Sierra!! ', 'orquideas-de-la-sierra'],
    ['Ñandú 2026', 'nandu-2026'],
    ['田中', ''],
    ['Un nombre muy largo que pasa del límite', 'un-nombre-muy-largo-que-pasa'],
  ])('«%s» → «%s»', (name, slug) => {
    expect(suggestSlug(name)).toBe(slug)
  })
})

describe('isSlugWellFormed', () => {
  it.each([
    ['ana', true],
    ['ana-lopez-2', true],
    [' Ana-Lopez ', true],
    ['an', false],
    ['-ana', false],
    ['ana-', false],
    ['ana--lopez', false],
    ['ana_lopez', false],
    ['año', false],
    ['a'.repeat(31), false],
  ])('«%s»: %s', (slug, valid) => {
    expect(isSlugWellFormed(slug)).toBe(valid)
  })
})

describe('isNameValid', () => {
  it.each([
    ['Ana', true],
    ['  A  b ', true],
    ['A', false],
    ['!!', false],
    ['a'.repeat(41), false],
  ])('«%s»: %s', (name, valid) => {
    expect(isNameValid(name)).toBe(valid)
  })
})

describe('fromPostgrest', () => {
  it.each([
    [
      '23505',
      'duplicate key value violates unique constraint "profiles_public_slug_key"',
      'slug-taken',
    ],
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_slug_not_reserved"',
      'slug-reserved',
    ],
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_slug_format"',
      'slug-invalid',
    ],
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_name_valid"',
      'name-invalid',
    ],
    // Moderación (#379).
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_name_allowed"',
      'name-not-allowed',
    ],
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_slug_allowed"',
      'slug-not-allowed',
    ],
    [
      '23514',
      'new row for relation "profiles" violates check constraint "profiles_public_not_blocked"',
      'retired',
    ],
    ['23514', 'violates check constraint "otra"', 'failed'],
    ['42501', 'permission denied', 'failed'],
  ])('%s %s → %s', (code, message, reason) => {
    expect(fromPostgrest({ code, message }, 400).reason).toBe(reason)
  })

  it('sin respuesta, 401 o sin token', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(fromPostgrest({ message: 'TypeError' }, 0).reason).toBe('offline')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    expect(fromPostgrest({ message: 'TypeError' }, 0).reason).toBe('failed')
    expect(fromPostgrest({ message: 'JWT expired' }, 401).reason).toBe(
      'session-ended',
    )
    expect(
      fromPostgrest(new SessionTokenError('session-ended'), 0).reason,
    ).toBe('session-ended')
  })
})

/** Doble del cliente: anota las peticiones a profiles y a la función. */
function fakeClient(response: {
  data: unknown
  error: unknown
  status: number
}) {
  const requests: unknown[] = []
  const query = {
    select: (columns: string) => {
      requests.push({ select: columns })
      return query
    },
    update: (values: unknown) => {
      requests.push({ update: values })
      return query
    },
    eq: (column: string, value: string) => {
      requests.push({ eq: [column, value] })
      return query
    },
    maybeSingle: () => Promise.resolve(response),
  }
  const client = {
    from: (table: string) => {
      requests.push({ from: table })
      return query
    },
    rpc: (name: string, args: unknown) => {
      requests.push({ rpc: [name, args] })
      const request = Promise.resolve(response)
      return Object.assign(request, { abortSignal: () => request })
    },
  } as unknown as OrkiSupabaseClient
  return { client, requests }
}

describe('createSupabasePublicCollectionServices', () => {
  const row = {
    public_name: 'Ana',
    public_slug: 'ana',
    public_since: '2026-12-03T15:00:00+00:00',
  }

  it('lee las columnas públicas y las de moderación del perfil propio; sin fila, privada', async () => {
    const fake = fakeClient({ data: row, error: null, status: 200 })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
    })
    expect(await services.load(USER)).toEqual({
      name: 'Ana',
      slug: 'ana',
      since: '2026-12-03T15:00:00+00:00',
      retiredReason: null,
      renameRequest: null,
    })
    expect(fake.requests).toEqual([
      { from: 'profiles' },
      {
        select:
          'public_name, public_slug, public_since, public_blocked_reason, public_rename_field, public_rename_reason',
      },
      { eq: ['id', USER] },
    ])

    const empty = fakeClient({ data: null, error: null, status: 200 })
    expect(
      await createSupabasePublicCollectionServices({
        getClient: () => Promise.resolve(empty.client),
      }).load(USER),
    ).toEqual({ name: null, slug: null, since: null })
  })

  it('lee la retirada y el cambio pedido por el equipo (#379)', async () => {
    const fake = fakeClient({
      data: {
        ...row,
        public_since: null,
        public_name: null,
        public_blocked_reason: 'Suplanta a otra persona.',
        public_rename_field: 'name',
        public_rename_reason: 'Nombre ofensivo.',
      },
      error: null,
      status: 200,
    })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
    })
    expect(await services.load(USER)).toEqual({
      name: null,
      slug: 'ana',
      since: null,
      retiredReason: 'Suplanta a otra persona.',
      renameRequest: { field: 'name', reason: 'Nombre ofensivo.' },
    })
  })

  it('publica con el nombre y la dirección limpios, tras asegurar el perfil', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-03T15:00:00Z') })
    try {
      const fake = fakeClient({ data: row, error: null, status: 200 })
      const ensure = vi.fn(() => Promise.resolve(true))
      const services = createSupabasePublicCollectionServices({
        getClient: () => Promise.resolve(fake.client),
        ensure,
      })
      await services.save(USER, {
        name: '  Ana   López ',
        slug: ' Ana-Lopez ',
        public: true,
      })
      expect(ensure).toHaveBeenCalledWith(USER)
      expect(fake.requests).toContainEqual({
        update: {
          public_name: 'Ana López',
          public_slug: 'ana-lopez',
          public_since: '2026-12-03T15:00:00.000Z',
        },
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('desactiva solo con public_since a null', async () => {
    const fake = fakeClient({
      data: { ...row, public_since: null },
      error: null,
      status: 200,
    })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
      ensure: () => Promise.resolve(true),
    })
    expect(await services.unpublish(USER)).toEqual({
      name: 'Ana',
      slug: 'ana',
      since: null,
      retiredReason: null,
      renameRequest: null,
    })
    expect(fake.requests).toContainEqual({ update: { public_since: null } })
  })

  it('traduce el rechazo de la base', async () => {
    const fake = fakeClient({
      data: null,
      error: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "profiles_public_slug_key"',
      },
      status: 409,
    })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
      ensure: () => Promise.resolve(true),
    })
    await expect(
      services.save(USER, { name: 'Ana', slug: 'ana', public: true }),
    ).rejects.toMatchObject({ reason: 'slug-taken' })
  })

  it('comprueba la dirección con check_collection_slug', async () => {
    const fake = fakeClient({ data: 'taken', error: null, status: 200 })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
    })
    expect(await services.check(' Ana ')).toBe('taken')
    expect(fake.requests).toEqual([
      { rpc: ['check_collection_slug', { candidate: 'ana' }] },
    ])
  })

  it('una dirección con una palabra no permitida (#379)', async () => {
    const fake = fakeClient({ data: 'not_allowed', error: null, status: 200 })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
    })
    expect(await services.check('x')).toBe('not_allowed')
  })

  it('comprueba el nombre con check_public_name (#379)', async () => {
    const fake = fakeClient({ data: 'not_allowed', error: null, status: 200 })
    const services = createSupabasePublicCollectionServices({
      getClient: () => Promise.resolve(fake.client),
    })
    expect(await services.checkName('  Ana   López ')).toBe(true)
    expect(fake.requests).toEqual([
      { rpc: ['check_public_name', { candidate: 'Ana López' }] },
    ])
    const allowed = fakeClient({ data: 'allowed', error: null, status: 200 })
    expect(
      await createSupabasePublicCollectionServices({
        getClient: () => Promise.resolve(allowed.client),
      }).checkName('Ana'),
    ).toBe(false)
  })
})
