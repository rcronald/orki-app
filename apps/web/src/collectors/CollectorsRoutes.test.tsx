import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CollectionProvider } from '../collection/CollectionProvider.tsx'
import { initSupabase, setSessionTokenSource } from '../lib/supabase.ts'
import { NavigationFocusProvider } from '../routes/NavigationFocusProvider.tsx'
import { expectNoAxeViolations } from '../test/axe.ts'
import { resetFakeClerk, setFakeClerk } from '../test/clerk-mock.tsx'
import { plant } from '../test/collection.ts'
import {
  fakeCollectionSource,
  type FakeCollectionSource,
} from '../test/collection-source.ts'
import { CONFIG } from '../test/public-catalog.ts'
import CollectorsRoutes from './CollectorsRoutes.tsx'

// Colecciones públicas (#373): listado, colección y ficha en lectura, con sus
// estados (cargando, vacío, no encontrada, sin conexión), sin ningún control
// de edición y, para el dueño, solo el enlace a «Mi colección». Las cuatro
// funciones y las fotos se piden siempre sin el token de la sesión.

vi.mock('@clerk/react', () => import('../test/clerk-mock.tsx'))

const PLANT_A = '00000003-0000-4000-8000-000000000001'
const PLANT_B = '00000003-0000-4000-8000-000000000002'
const ENTRY = '00000004-0000-4000-8000-000000000001'

interface Call {
  path: string
  body: Record<string, unknown>
  authorization: string | null
}

function plantRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    code: 'PHA-001',
    display_name: 'Phalaenopsis amabilis',
    entered_name: 'Phalaenopsis amabilis',
    species_id: 'species-amabilis',
    scientific_name: 'Phalaenopsis amabilis',
    genus_id: 'genus-phalaenopsis',
    genus_name: 'Phalaenopsis',
    type: 'species',
    validation: 'validated',
    acquired_on: '2026-03-14',
    origin: 'Vivero Los Andes',
    location: 'Ventana de la sala',
    nickname: 'La blanca',
    notes: 'Florece en invierno.\nRiego los lunes.',
    flower_color: 'white',
    flower_secondary_color: null,
    flower_lip_color: 'yellow',
    flower_pattern: null,
    flower_color_detail: null,
    created_at: '2026-03-14T12:00:00+00:00',
    updated_at: '2026-03-14T12:00:00+00:00',
    ...overrides,
  }
}

/** Respuestas de las funciones públicas, que cada prueba puede cambiar. */
let responses: Record<string, unknown>
let calls: Call[]
let online = true
let source: FakeCollectionSource

function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input))
  const headers = new Headers(init?.headers)
  const body =
    typeof init?.body === 'string'
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {}
  calls.push({
    path: url.pathname,
    body,
    authorization: headers.get('Authorization'),
  })
  if (!online) return Promise.reject(new TypeError('Failed to fetch'))
  if (url.pathname.startsWith('/storage/v1/object/')) {
    return Promise.resolve(
      new Response(new Blob(['foto'], { type: 'image/webp' }), { status: 200 }),
    )
  }
  const name = url.pathname.replace('/rest/v1/rpc/', '')
  return Promise.resolve(
    new Response(JSON.stringify(responses[name] ?? []), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  )
}

beforeEach(() => {
  document.documentElement.lang = 'es'
  document.title = 'orqui.app'
  resetFakeClerk()
  calls = []
  online = true
  responses = {
    list_public_collectors: [
      {
        display_name: 'Ana López',
        slug: 'ana',
        plant_count: 2,
        sample_thumbnail_path: `user_a/${PLANT_A}/thumb-1.webp`,
        total_count: 2,
        current_page: 1,
      },
      {
        display_name: 'Bruno',
        slug: 'bruno',
        plant_count: 1,
        sample_thumbnail_path: null,
        total_count: 2,
        current_page: 1,
      },
    ],
    get_public_collector: [
      { display_name: 'Ana López', slug: 'ana', plant_count: 2 },
    ],
    list_public_collection: [
      {
        ...plantRow(PLANT_A),
        photo_path: `user_a/${PLANT_A}/photo-1.webp`,
        thumbnail_path: `user_a/${PLANT_A}/thumb-1.webp`,
        main_photo_in_bloom: true,
        photo_count: 2,
        total_count: 2,
        current_page: 1,
      },
      {
        ...plantRow(PLANT_B, {
          code: 'ONC-001',
          display_name: 'Oncidium Sharry Baby',
          entered_name: 'Oncidium Sharry Baby',
          species_id: null,
          scientific_name: null,
          validation: 'pending',
          nickname: null,
        }),
        photo_path: null,
        thumbnail_path: null,
        main_photo_in_bloom: null,
        photo_count: 0,
        total_count: 2,
        current_page: 1,
      },
    ],
    get_public_plant: [
      {
        ...plantRow(PLANT_A),
        species_characteristics: 'Epífita de hojas anchas.',
        genus_details: null,
        photos: [
          {
            photo_path: `user_a/${PLANT_A}/photo-1.webp`,
            thumbnail_path: `user_a/${PLANT_A}/thumb-1.webp`,
            in_bloom: true,
            taken_at: '2026-11-02',
            note: 'Primera flor',
            position: 0,
          },
          {
            photo_path: `user_a/${PLANT_A}/photo-2.webp`,
            thumbnail_path: `user_a/${PLANT_A}/thumb-2.webp`,
            in_bloom: false,
            taken_at: null,
            note: null,
            position: 1,
          },
        ],
        log_entries: [
          {
            id: ENTRY,
            type: 'watering',
            title: 'Riego con agua de lluvia',
            description: 'Sin abono.',
            photo_path: null,
            thumbnail_path: null,
            in_bloom: true,
            created_at: '2026-11-20T12:00:00.123456+00:00',
          },
        ],
        log_entry_count: 1,
        collector_name: 'Ana López',
        collector_slug: 'ana',
      },
    ],
  }
  vi.stubGlobal('fetch', fakeFetch)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/foto')
  URL.revokeObjectURL = vi.fn()
  initSupabase(CONFIG)
  setSessionTokenSource(null)
  source = fakeCollectionSource()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  setSessionTokenSource(null)
})

function LocationProbe() {
  const location = useLocation()
  return (
    <div data-testid="location">{`${location.pathname}${location.search}`}</div>
  )
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <NavigationFocusProvider>
        <CollectionProvider source={source} thumbnailSync={null}>
          <main>
            <Routes>
              <Route path="/coleccionistas/*" element={<CollectorsRoutes />} />
              <Route path="/coleccion" element={<p>Inventario</p>} />
              <Route path="/coleccion/:id" element={<p>Detalle propio</p>} />
              <Route path="/cuenta" element={<p>Cuenta</p>} />
            </Routes>
          </main>
          <LocationProbe />
        </CollectionProvider>
      </NavigationFocusProvider>
    </MemoryRouter>,
  )
}

/** Ninguna petición lleva el token de una sesión. */
function expectAnonymous() {
  expect(calls.length).toBeGreaterThan(0)
  for (const call of calls) {
    expect(call.authorization).toBe(`Bearer ${CONFIG.supabasePublishableKey}`)
  }
}

/** Ningún control de edición en la página. */
function expectNoEditing() {
  for (const name of [
    /editar/i,
    /eliminar/i,
    /añadir/i,
    /ordenar/i,
    /gestionar/i,
    /dar de baja/i,
    /opciones de/i,
  ]) {
    expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('link', { name })).toBeNull()
  }
}

describe('listado de coleccionistas', () => {
  it('nombre, número de ejemplares y foto de muestra, con el enlace a cada colección', async () => {
    renderAt('/coleccionistas')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Coleccionistas' }),
    ).toBeInTheDocument()
    const list = await screen.findByRole('list', {
      name: 'Coleccionistas con su colección pública',
    })
    const cards = within(list).getAllByRole('article')
    expect(cards).toHaveLength(2)
    expect(
      within(cards[0]).getByRole('link', { name: 'Ana López' }),
    ).toHaveAttribute('href', '/coleccionistas/ana')
    expect(cards[0]).toHaveTextContent('2 ejemplares')
    expect(cards[1]).toHaveTextContent('1 ejemplar')
    await waitFor(() =>
      expect(
        within(cards[0]).getByRole('img', {
          name: 'Foto de una planta de Ana López',
        }),
      ).toHaveAttribute('src', 'blob:http://localhost/foto'),
    )
    expect(
      within(cards[1]).getByRole('img', { name: 'Sin foto' }),
    ).toBeVisible()
    expect(screen.getByText(/2 coleccionistas · Página 1 de 1/)).toBeVisible()
    expect(
      calls.find((call) => call.path === '/rest/v1/rpc/list_public_collectors')
        ?.body,
    ).toEqual({ page_size: 24, page_number: 1 })
    expectAnonymous()
    expectNoEditing()
    await expectNoAxeViolations()
  })

  it('sin coleccionistas: el estado vacío dice cómo mostrar la propia', async () => {
    responses.list_public_collectors = []
    renderAt('/coleccionistas')
    expect(
      await screen.findByText('Todavía nadie muestra su colección.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Ir a Tu cuenta' }),
    ).toHaveAttribute('href', '/cuenta')
    await expectNoAxeViolations()
  })

  it('paginado: «Página 2 de 2» y una página mayor que la última corrige la dirección', async () => {
    responses.list_public_collectors = [
      {
        display_name: 'Zoe',
        slug: 'zoe',
        plant_count: 1,
        sample_thumbnail_path: null,
        total_count: 25,
        current_page: 2,
      },
    ]
    renderAt('/coleccionistas?pagina=9')
    const pager = await screen.findByRole('navigation', {
      name: 'Páginas de coleccionistas',
    })
    expect(pager).toHaveTextContent('Página 2 de 2')
    expect(
      within(pager).getByRole('link', { name: /Anterior/ }),
    ).toHaveAttribute('href', '/coleccionistas')
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/coleccionistas?pagina=2',
      ),
    )
  })

  it('sin conexión: lo dice y «Reintentar» vuelve a pedirlo', async () => {
    const user = userEvent.setup()
    online = false
    renderAt('/coleccionistas')
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    online = true
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(
      await screen.findByRole('link', { name: 'Ana López' }),
    ).toBeInTheDocument()
  })
})

describe('colección de un coleccionista', () => {
  it('las tarjetas de «Mi colección», sin acciones, llevan a la ficha pública', async () => {
    renderAt('/coleccionistas/ana')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana López' }),
    ).toBeInTheDocument()
    expect(screen.getByText('2 ejemplares')).toBeInTheDocument()
    const amabilis = await screen.findByRole('link', {
      name: 'Phalaenopsis amabilis',
    })
    expect(amabilis).toHaveAttribute('href', `/coleccionistas/ana/${PLANT_A}`)
    const pending = screen.getByRole('link', { name: 'Oncidium Sharry Baby' })
    expect(pending.closest('article')).toHaveTextContent('Nombre por validar')
    expect(amabilis.closest('article')).toHaveTextContent('La blanca')
    expect(amabilis.closest('article')).toHaveTextContent('Ventana de la sala')
    expect(screen.queryByText(/Es tu colección/)).toBeNull()
    expectAnonymous()
    expectNoEditing()
    await expectNoAxeViolations()
  })

  it('si no existe o dejó de ser pública: «Colección no encontrada»', async () => {
    responses.get_public_collector = []
    responses.list_public_collection = []
    renderAt('/coleccionistas/ana')
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Colección no encontrada',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/no existe o ya no es pública/)).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('para su dueño, solo el enlace a «Mi colección»', async () => {
    setFakeClerk({ signedIn: true, userId: 'user_a' })
    setSessionTokenSource(() => Promise.resolve('token_de_sesion'))
    renderAt('/coleccionistas/ana')
    await source.respond([plant({ id: PLANT_A })])
    expect(
      await screen.findByRole('link', { name: 've a Mi colección' }),
    ).toHaveAttribute('href', '/coleccion')
    expectNoEditing()
    // Con sesión, las funciones públicas siguen yendo sin el token.
    expectAnonymous()
  })
})

describe('ficha de una planta', () => {
  it('galería completa, color de la flor, datos, notas y bitácora, sin controles de edición', async () => {
    renderAt(`/coleccionistas/ana/${PLANT_A}`)
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Phalaenopsis amabilis',
      }),
    ).toBeInTheDocument()
    expect(document.title).toBe('Phalaenopsis amabilis · orqui.app')
    expect(
      screen.getByRole('link', { name: 'Volver a la colección de Ana López' }),
    ).toHaveAttribute('href', '/coleccionistas/ana')

    const data = screen.getByRole('region', { name: 'Datos de la planta' })
    expect(data).toHaveTextContent('Vivero Los Andes')
    expect(data).toHaveTextContent('Ventana de la sala')
    expect(data).toHaveTextContent('La blanca')
    expect(data).toHaveTextContent('14 de marzo de 2026')
    expect(data).toHaveTextContent(/Blanco/)
    expect(data).toHaveTextContent('Epífita de hojas anchas.')
    expect(screen.getByText('PHA-001')).toBeInTheDocument()

    const notes = screen.getByRole('region', { name: 'Notas' })
    expect(notes).toHaveTextContent('Florece en invierno.')

    const gallery = screen.getByRole('region', { name: 'Fotos' })
    const thumbs = within(gallery).getByRole('list', {
      name: 'Elegir la foto que se ve',
    })
    expect(within(thumbs).getAllByRole('button')).toHaveLength(2)
    expect(gallery).toHaveTextContent('Primera flor')

    const log = screen.getByRole('region', { name: 'Bitácora' })
    expect(
      within(log).getByRole('heading', { name: 'Riego con agua de lluvia' }),
    ).toBeInTheDocument()
    expect(log).toHaveTextContent('Sin abono.')

    expect(
      calls.find((call) => call.path === '/rest/v1/rpc/get_public_plant')?.body,
    ).toEqual({ target_slug: 'ana', target_plant_id: PLANT_A })
    await waitFor(() =>
      expect(
        calls.some((call) => call.path.startsWith('/storage/v1/object/')),
      ).toBe(true),
    )
    expectAnonymous()
    expectNoEditing()
    await expectNoAxeViolations()
  })

  it('el visor de fotos se abre y se cierra', async () => {
    const user = userEvent.setup()
    renderAt(`/coleccionistas/ana/${PLANT_A}`)
    const gallery = await screen.findByRole('region', { name: 'Fotos' })
    const main = await within(gallery).findByRole('button', {
      name: /^Ver en grande/,
    })
    await user.click(main)
    const viewer = screen.getByRole('dialog')
    expect(viewer).toHaveTextContent('Primera flor')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('si no existe o la colección dejó de ser pública: «Planta no encontrada»', async () => {
    responses.get_public_plant = []
    renderAt(`/coleccionistas/ana/${PLANT_A}`)
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Planta no encontrada',
      }),
    ).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', {
      name: 'Volver a la colección',
    })) {
      expect(link).toHaveAttribute('href', '/coleccionistas/ana')
    }
    await expectNoAxeViolations()
  })

  it('un id que no es de una planta no se pide', async () => {
    renderAt('/coleccionistas/ana/no-es-un-id')
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Planta no encontrada',
      }),
    ).toBeInTheDocument()
    expect(calls).toEqual([])
  })

  it('para su dueño, el enlace a la planta en «Mi colección»', async () => {
    setFakeClerk({ signedIn: true, userId: 'user_a' })
    setSessionTokenSource(() => Promise.resolve('token_de_sesion'))
    renderAt(`/coleccionistas/ana/${PLANT_A}`)
    await source.respond([plant({ id: PLANT_A })])
    expect(
      await screen.findByRole('link', {
        name: 'abre la planta en Mi colección',
      }),
    ).toHaveAttribute('href', `/coleccion/${PLANT_A}`)
    expectNoEditing()
  })
})
