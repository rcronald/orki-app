import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CatalogAdminError } from '../lib/catalogAdmin.ts'
import { initSupabase, setSessionTokenSource } from '../lib/supabase.ts'
import {
  moderationErrorMessage,
  ModerationError,
  supabaseModerationSource as source,
} from './moderation.ts'
import {
  moderationHref,
  moderationSearchParams,
  parseModerationState,
} from './moderation-url.ts'

// Capa de datos de la moderación (#378) con la API simulada (fetch): qué envía
// a cada función de la base, cómo convierte las filas, el null de «ya estaba
// así» y cómo traduce los rechazos. Y el estado del listado en la URL.

const CONFIG = {
  supabaseUrl: 'https://ejemplo.supabase.co',
  supabasePublishableKey: 'sb_publishable_clave_de_prueba',
  appEnv: 'dev',
  clerkPublishableKey: 'pk_test_clave_de_prueba',
} as const

const USER = 'user_2NxbVd1QeR5ZkT9mFh3LpA7sW8c'
const PLANT = '11111111-1111-4111-8111-111111111111'

function jsonResponse(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function rejection(status: number, code: string, reason: string) {
  return jsonResponse(
    {
      code,
      message: 'mensaje de la base',
      details: JSON.stringify({ reason }),
      hint: null,
    },
    status,
  )
}

const fetchMock = vi.fn<typeof fetch>()

function lastRequest() {
  const [input, init] = fetchMock.mock.calls.at(-1) ?? []
  return {
    path: new URL(
      input instanceof Request ? input.url : String(input),
    ).pathname.replace('/rest/v1/', ''),
    body:
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as unknown)
        : undefined,
  }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  setSessionTokenSource(null)
  initSupabase(CONFIG)
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const COLLECTION_ROW = {
  user_id: USER,
  has_profile: true,
  public_name: 'Ana',
  public_slug: 'ana',
  public_since: '2026-12-01T15:00:00+00:00',
  status: 'retired',
  active_plant_count: 3,
  hidden_plant_count: 1,
  blocked_at: '2026-12-04T10:00:00+00:00',
  blocked_reason: 'Suplanta a otra persona.',
  rename_field: null,
  rename_reason: null,
  rename_requested_at: null,
  name_not_allowed: false,
  slug_not_allowed: true,
  total_count: 41,
  current_page: 3,
}

/** Quien tiene plantas pero no fila en profiles (#384). */
const WITHOUT_PROFILE_ROW = {
  user_id: 'user_sin_perfil',
  has_profile: false,
  public_name: null,
  public_slug: null,
  public_since: null,
  status: null,
  active_plant_count: 2,
  hidden_plant_count: 0,
  blocked_at: null,
  blocked_reason: null,
  rename_field: null,
  rename_reason: null,
  rename_requested_at: null,
  name_not_allowed: false,
  slug_not_allowed: false,
  total_count: 41,
  current_page: 3,
}

describe('lecturas', () => {
  it('el listado: búsqueda, filtro y página, con el total', async () => {
    fetchMock.mockImplementation(() => jsonResponse([COLLECTION_ROW]))
    const page = await source.listCollectors({
      query: '  ana ',
      status: 'retired',
      page: 3,
    })
    expect(lastRequest()).toEqual({
      path: 'rpc/list_moderation_collectors',
      body: {
        page_size: 20,
        page_number: 3,
        search_text: 'ana',
        status_filter: 'retired',
      },
    })
    expect(page).toEqual({
      total: 41,
      page: 3,
      rows: [
        {
          hasProfile: true,
          userId: USER,
          name: 'Ana',
          slug: 'ana',
          since: '2026-12-01T15:00:00+00:00',
          status: 'retired',
          activePlantCount: 3,
          hiddenPlantCount: 1,
          blockedAt: '2026-12-04T10:00:00+00:00',
          blockedReason: 'Suplanta a otra persona.',
          renameField: null,
          renameReason: null,
          renameRequestedAt: null,
          nameNotAllowed: false,
          slugNotAllowed: true,
        },
      ],
    })
  })

  it('sin texto ni filtro no los envía; sin filas, total 0', async () => {
    fetchMock.mockImplementation(() => jsonResponse([]))
    const page = await source.listCollectors({
      query: ' ',
      status: null,
      page: 1,
    })
    expect(lastRequest().body).toEqual({ page_size: 20, page_number: 1 })
    expect(page).toEqual({ rows: [], total: 0, page: 1 })
  })

  it('quien no tiene perfil: sin estado ni datos del perfil, con sus plantas', async () => {
    fetchMock.mockImplementation(() =>
      jsonResponse([COLLECTION_ROW, WITHOUT_PROFILE_ROW]),
    )
    const page = await source.listCollectors({
      query: '',
      status: null,
      page: 3,
    })
    expect(page.rows[1]).toEqual({
      hasProfile: false,
      userId: 'user_sin_perfil',
      activePlantCount: 2,
      hiddenPlantCount: 0,
    })
  })

  it('una colección por su dueño, o null si ya no existe', async () => {
    fetchMock.mockImplementation(() =>
      jsonResponse([
        Object.fromEntries(
          Object.entries(COLLECTION_ROW).filter(
            ([key]) => key !== 'has_profile',
          ),
        ),
      ]),
    )
    expect(await source.collection(USER)).toMatchObject({
      hasProfile: true,
      name: 'Ana',
    })
    expect(lastRequest()).toEqual({
      path: 'rpc/list_moderation_collections',
      body: { target_user_id: USER },
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Sin fila en list_moderation_collections(): se busca el id exacto en el
    // listado completo, por si tiene plantas pero no perfil.
    fetchMock.mockReset()
    fetchMock.mockImplementation(() => jsonResponse([]))
    expect(await source.collection(USER)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(lastRequest()).toEqual({
      path: 'rpc/list_moderation_collectors',
      body: { search_text: USER, page_size: 100 },
    })
  })

  it('un id sin perfil: la fila sin perfil del listado completo', async () => {
    fetchMock
      .mockImplementationOnce(() => jsonResponse([]))
      .mockImplementationOnce(() =>
        jsonResponse([
          {
            ...COLLECTION_ROW,
            user_id: 'user_otro',
            public_name: 'user_sin_perfil',
          },
          WITHOUT_PROFILE_ROW,
        ]),
      )
    expect(await source.collection('user_sin_perfil')).toEqual({
      hasProfile: false,
      userId: 'user_sin_perfil',
      activePlantCount: 2,
      hiddenPlantCount: 0,
    })
  })

  it('el historial, por clave, con lo que se pidió cambiar', async () => {
    fetchMock.mockImplementation(() =>
      jsonResponse([
        {
          entry_id: 7,
          created_at: '2026-12-04T10:00:00+00:00',
          actor: 'user_admin',
          action: 'require_rename',
          user_id: USER,
          collection_name: 'Ana',
          collection_slug: 'ana',
          plant_id: null,
          plant_code: null,
          word: null,
          reason: 'Ofensivo.',
          details: { field: 'both', was_public: true },
          has_more: true,
        },
      ]),
    )
    const page = await source.listLog({ userId: USER, before: 9 })
    expect(lastRequest().body).toEqual({
      target_user_id: USER,
      before_entry_id: 9,
    })
    expect(page.hasMore).toBe(true)
    expect(page.entries[0]).toMatchObject({
      id: 7,
      action: 'require_rename',
      renameField: 'both',
    })
  })

  it('sin el rol en la base: forbidden', async () => {
    fetchMock.mockImplementation(() => rejection(403, '42501', 'x'))
    await expect(source.listWords()).rejects.toMatchObject({
      reason: 'forbidden',
    })
    await expect(source.listWords()).rejects.toBeInstanceOf(CatalogAdminError)
  })
})

describe('escrituras', () => {
  it('cada acción llama a su función con el motivo', async () => {
    fetchMock.mockImplementation(() => jsonResponse(12))
    await source.retire(USER, 'Motivo')
    expect(lastRequest()).toEqual({
      path: 'rpc/retire_public_collection',
      body: { target_user_id: USER, reason: 'Motivo' },
    })
    await source.release(USER, 'Motivo')
    expect(lastRequest().path).toBe('rpc/release_public_collection')
    await source.requireRename(USER, 'slug', 'Motivo')
    expect(lastRequest().body).toEqual({
      target_user_id: USER,
      rename_field: 'slug',
      reason: 'Motivo',
    })
    await source.hidePlant(PLANT, 'Motivo')
    expect(lastRequest()).toEqual({
      path: 'rpc/hide_public_plant',
      body: { target_plant_id: PLANT, reason: 'Motivo' },
    })
    await source.releasePlant(PLANT, 'Motivo')
    expect(lastRequest().path).toBe('rpc/release_public_plant')
    await source.addWord('Tarado', false, 'Motivo')
    expect(lastRequest().body).toEqual({
      new_word: 'Tarado',
      match_whole_word: false,
      reason: 'Motivo',
    })
    await source.removeWord('tarado', 'Motivo')
    expect(lastRequest().body).toEqual({
      target_word: 'tarado',
      reason: 'Motivo',
    })
  })

  it('true si cambió algo y false si ya estaba así (null)', async () => {
    fetchMock.mockImplementation(() => jsonResponse(12))
    expect(await source.retire(USER, 'Motivo')).toBe(true)
    fetchMock.mockImplementation(() => jsonResponse(null))
    expect(await source.retire(USER, 'Motivo')).toBe(false)
  })

  it.each([
    [400, '22023', 'reason_required', 'Escribe el motivo.'],
    [
      400,
      '22023',
      'reason_too_long',
      'El motivo pasa de 500 caracteres: acórtalo.',
    ],
    [409, '23505', 'duplicate_word', 'Esa palabra ya está en la lista.'],
    [
      404,
      'P0002',
      'collection_not_found',
      'Esta colección ya no existe: su dueño pudo eliminar la cuenta. No se cambió nada.',
    ],
  ])('traduce el rechazo %s %s %s', async (status, code, reason, message) => {
    fetchMock.mockImplementation(() => rejection(status, code, reason))
    const error: unknown = await source
      .retire(USER, 'Motivo')
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ModerationError)
    expect(moderationErrorMessage(error)).toBe(message)
  })

  it('sin permiso, sin conexión o un fallo cualquiera', async () => {
    fetchMock.mockImplementation(() =>
      jsonResponse({ code: '42501', message: 'no', details: null }, 403),
    )
    await expect(source.hidePlant(PLANT, 'M')).rejects.toMatchObject({
      reason: 'forbidden',
      message:
        'Tu cuenta no tiene permiso de administrador del catálogo: no se guardó nada.',
    })
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('red')))
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(source.hidePlant(PLANT, 'M')).rejects.toMatchObject({
      reason: 'offline',
    })
    expect(moderationErrorMessage(new Error('x'))).toBe(
      'No se pudo guardar. Vuelve a intentarlo en unos momentos.',
    )
  })
})

describe('estado del listado en la URL', () => {
  it('lee y escribe la búsqueda, el filtro, la página y el detalle', () => {
    const state = parseModerationState(
      new URLSearchParams(
        `q=ana&estado=retired&pagina=2&coleccion=${USER}&ppagina=3`,
      ),
    )
    expect(state).toEqual({
      query: 'ana',
      status: 'retired',
      page: 2,
      collection: USER,
      plantsPage: 3,
    })
    expect(moderationSearchParams(state).toString()).toBe(
      `q=ana&estado=retired&pagina=2&coleccion=${USER}&ppagina=3`,
    )
    expect(moderationHref({ ...state, collection: null })).toBe(
      '/administracion/colecciones?q=ana&estado=retired&pagina=2',
    )
  })

  it('ignora lo que no reconoce', () => {
    expect(
      parseModerationState(
        new URLSearchParams('estado=borrada&pagina=-1&coleccion=../x'),
      ),
    ).toEqual({
      query: '',
      status: null,
      page: 1,
      collection: null,
      plantsPage: 1,
    })
    expect(moderationHref(parseModerationState(new URLSearchParams('')))).toBe(
      '/administracion/colecciones',
    )
  })
})
