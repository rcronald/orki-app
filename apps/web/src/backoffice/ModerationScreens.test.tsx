import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlantImageSource } from '../photos/read.ts'
import { expectNoAxeViolations } from '../test/axe.ts'
import { BlockedWords } from './BlockedWords.tsx'
import {
  ModerationError,
  type ModerationCollection,
  type ModerationCollector,
  type ModerationLogEntry,
  type ModerationPlant,
  type ModerationSource,
} from './moderation.ts'
import { CollectionsScreen } from './ModerationPage.tsx'

// Pantallas de la moderación (#378) con una fuente simulada, sin red: el
// listado de coleccionistas (todos desde #386: sin nombre público, sin
// perfil, la columna «Perfil público»), el detalle con sus acciones (motivo obligatorio, confirmación,
// resultado, «ya estaba así» y errores en el diálogo sin perder lo escrito),
// el historial con «Cargar más» y la lista de palabras. Con axe.

const USER = 'user_ana'

const COLLECTION: ModerationCollection = {
  userId: USER,
  name: 'Ana',
  slug: 'ana',
  since: '2026-12-01T15:00:00Z',
  status: 'public',
  activePlantCount: 1,
  hiddenPlantCount: 0,
  blockedAt: null,
  blockedReason: null,
  renameField: null,
  renameReason: null,
  renameRequestedAt: null,
  nameNotAllowed: false,
  slugNotAllowed: true,
}

const COLLECTOR: ModerationCollector = { hasProfile: true, ...COLLECTION }

/** Con perfil, sin nombre público ni dirección: nunca activó su colección. */
const PRIVATE_COLLECTOR: ModerationCollector = {
  ...COLLECTOR,
  userId: 'user_bea',
  name: null,
  slug: null,
  since: null,
  status: 'private',
  activePlantCount: 4,
  slugNotAllowed: false,
}

/** Con plantas, sin fila en profiles. */
const WITHOUT_PROFILE: ModerationCollector = {
  hasProfile: false,
  userId: 'user_sin_perfil',
  activePlantCount: 2,
  hiddenPlantCount: 1,
}

const PLANT: ModerationPlant = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'PHA-001',
  displayName: 'Phalaenopsis amabilis',
  genusName: 'Phalaenopsis',
  status: 'active',
  nickname: 'La blanca',
  notes: 'Comprada en la feria.',
  location: 'Ventana',
  origin: 'Vivero',
  thumbnailPath: null,
  photoCount: 0,
  logEntryCount: 2,
  hiddenAt: null,
  hiddenReason: null,
}

function logEntry(id: number): ModerationLogEntry {
  return {
    id,
    createdAt: '2026-12-04T10:00:00Z',
    actor: 'user_2NxbVd1QeR5ZkT9mFh3LpA7sW8c',
    action: 'hide_plant',
    userId: USER,
    collectionName: 'Ana',
    collectionSlug: 'ana',
    plantCode: 'PHA-001',
    word: null,
    reason: `Motivo ${id}`,
    renameField: null,
  }
}

const images: PlantImageSource = {
  acquire: () => Promise.reject(new Error('sin fotos')),
  release: () => {},
} as unknown as PlantImageSource

function fakeSource(overrides: Partial<ModerationSource> = {}) {
  return {
    listCollectors: vi.fn<ModerationSource['listCollectors']>(() =>
      Promise.resolve({ rows: [COLLECTOR], total: 1, page: 1 }),
    ),
    collection: vi.fn<ModerationSource['collection']>(() =>
      Promise.resolve(COLLECTOR),
    ),
    listPlants: vi.fn<ModerationSource['listPlants']>(() =>
      Promise.resolve({ rows: [PLANT], total: 1, page: 1 }),
    ),
    listLog: vi.fn<ModerationSource['listLog']>(() =>
      Promise.resolve({ entries: [], hasMore: false }),
    ),
    listWords: vi.fn<ModerationSource['listWords']>(() =>
      Promise.resolve([
        {
          word: 'idiota',
          wholeWord: true,
          createdAt: '2026-12-04T10:00:00Z',
          createdBy: null,
        },
      ]),
    ),
    retire: vi.fn<ModerationSource['retire']>(() => Promise.resolve(true)),
    release: vi.fn<ModerationSource['release']>(() => Promise.resolve(true)),
    requireRename: vi.fn<ModerationSource['requireRename']>(() =>
      Promise.resolve(true),
    ),
    hidePlant: vi.fn<ModerationSource['hidePlant']>(() =>
      Promise.resolve(true),
    ),
    releasePlant: vi.fn<ModerationSource['releasePlant']>(() =>
      Promise.resolve(true),
    ),
    addWord: vi.fn<ModerationSource['addWord']>(() => Promise.resolve(true)),
    removeWord: vi.fn<ModerationSource['removeWord']>(() =>
      Promise.resolve(true),
    ),
    images: () => images,
    ...overrides,
  } satisfies ModerationSource
}

function renderScreen(source: ModerationSource, entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <main>
        <Routes>
          <Route
            path="/administracion/colecciones"
            element={<CollectionsScreen source={source} />}
          />
        </Routes>
      </main>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  document.documentElement.lang = 'es'
  document.title = 'Moderación · orqui.app'
})

describe('listado', () => {
  it('muestra a los coleccionistas con su estado y enlaza al detalle', async () => {
    const source = fakeSource()
    renderScreen(source, '/administracion/colecciones?estado=public')
    expect(
      await screen.findByRole('heading', { name: 'Coleccionistas', level: 1 }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText('1 coleccionista. Página 1 de 1.'),
    ).toBeInTheDocument()
    expect(source.listCollectors).toHaveBeenCalledWith(
      expect.objectContaining({ query: '', status: 'public', page: 1 }),
    )
    expect(
      screen.getByRole('link', { name: 'Coleccionistas', current: 'page' }),
    ).toHaveAttribute('href', '/administracion/colecciones')
    const table = screen.getByRole('table', { name: 'Coleccionistas' })
    expect(within(table).getByRole('link', { name: 'Ana' })).toHaveAttribute(
      'href',
      `/administracion/colecciones?estado=public&coleccion=${USER}`,
    )
    expect(
      within(table).getByRole('link', {
        name: '/ana (página pública, en otra pestaña)',
      }),
    ).toHaveAttribute('href', '/coleccionistas/ana')
    expect(table).toHaveTextContent(
      'Con una palabra no permitida en la dirección.',
    )
    await expectNoAxeViolations()
  })

  it('todos: sin nombre público con su id, sin perfil con su marca y la columna «Perfil público»', async () => {
    const source = fakeSource({
      listCollectors: vi.fn(() =>
        Promise.resolve({
          rows: [COLLECTOR, PRIVATE_COLLECTOR, WITHOUT_PROFILE],
          total: 43,
          page: 1,
        }),
      ),
    })
    renderScreen(source, '/administracion/colecciones')
    expect(
      await screen.findByText('43 coleccionistas. Página 1 de 3.'),
    ).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Coleccionistas' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Coleccionista',
      'Perfil público',
      'Estado',
      'Plantas',
      'Pública desde',
    ])
    const [, ana, bea, sinPerfil] = within(table).getAllByRole('row')
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)

    // Pública: «Sí» en palabra, no solo con color.
    expect(cells(ana)).toEqual(['Sí', 'Pública', '1', expect.any(String)])

    // Sin nombre público: su id de Clerk, que abre el detalle.
    expect(within(bea).getByRole('link', { name: 'user_bea' })).toHaveAttribute(
      'href',
      '/administracion/colecciones?coleccion=user_bea',
    )
    expect(bea).toHaveTextContent('Sin nombre público')
    expect(cells(bea)).toEqual(['No', 'Privada', '4', '—'])

    // Sin perfil: su id sin enlace, la marca en lugar del estado.
    expect(within(sinPerfil).getByRole('rowheader')).toHaveTextContent(
      'user_sin_perfil',
    )
    expect(within(sinPerfil).queryByRole('link')).not.toBeInTheDocument()
    expect(cells(sinPerfil)).toEqual(['No', 'Sin perfil', '21 oculta', '—'])

    expect(
      screen.getByRole('navigation', { name: 'Páginas de coleccionistas' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Estado' })).toHaveDisplayValue(
      'Todos',
    )
    await expectNoAxeViolations()
  })

  it('sin resultados con filtro, lo dice', async () => {
    const source = fakeSource({
      listCollectors: vi.fn(() =>
        Promise.resolve({ rows: [], total: 0, page: 1 }),
      ),
    })
    renderScreen(source, '/administracion/colecciones?q=zzz')
    expect(
      await screen.findByText('Ningún coleccionista coincide con la búsqueda.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('searchbox', { name: 'Buscar coleccionistas' }),
    ).toHaveValue('zzz')
  })
})

describe('detalle y acciones', () => {
  const detail = `/administracion/colecciones?coleccion=${USER}`

  it('retirar: pide el motivo, confirma y muestra el resultado', async () => {
    const user = userEvent.setup()
    const source = fakeSource()
    renderScreen(source, detail)
    expect(
      await screen.findByRole('heading', { name: 'Colección «Ana»', level: 1 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Phalaenopsis amabilis')).toBeInTheDocument()
    await expectNoAxeViolations()

    await user.click(
      screen.getByRole('button', { name: 'Retirar la colección' }),
    )
    const dialog = screen.getByRole('alertdialog', {
      name: 'Retirar la colección «Ana»',
    })
    const reason = within(dialog).getByRole('textbox', {
      name: 'Motivo (obligatorio)',
    })
    expect(reason).toHaveFocus()
    await user.click(
      within(dialog).getByRole('button', { name: 'Retirar la colección' }),
    )
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(reason).toHaveAccessibleDescription(/Escribe el motivo\./)
    expect(source.retire).not.toHaveBeenCalled()
    await expectNoAxeViolations()

    await user.type(reason, '  Suplanta   a otra persona. ')
    await user.click(
      within(dialog).getByRole('button', { name: 'Retirar la colección' }),
    )
    expect(source.retire).toHaveBeenCalledWith(USER, 'Suplanta a otra persona.')
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(
      screen.getAllByText(
        'Se retiró la colección «Ana»: ya no se ve en público y su dueño no puede volver a activarla.',
      ),
    ).toHaveLength(2)
    // Se vuelve a leer la colección y el historial.
    await waitFor(() => expect(source.collection).toHaveBeenCalledTimes(2))
    expect(source.listLog).toHaveBeenCalledTimes(2)
  })

  it('«ya estaba así» no alarma, y un error queda en el diálogo con lo escrito', async () => {
    const user = userEvent.setup()
    const hidePlant = vi
      .fn<ModerationSource['hidePlant']>()
      .mockRejectedValueOnce(
        new ModerationError(
          'plant_not_found',
          'Esta planta ya no existe: su dueño pudo borrarla. No se cambió nada.',
        ),
      )
      .mockResolvedValueOnce(false)
    const source = fakeSource({ hidePlant })
    renderScreen(source, detail)
    await user.click(
      await screen.findByRole('button', {
        name: 'Ocultar de lo público «Phalaenopsis amabilis»',
      }),
    )
    const dialog = screen.getByRole('alertdialog', {
      name: 'Ocultar «Phalaenopsis amabilis» (PHA-001) de lo público',
    })
    const reason = within(dialog).getByRole('textbox', {
      name: 'Motivo (obligatorio)',
    })
    await user.type(reason, 'Datos personales.')
    await user.click(
      within(dialog).getByRole('button', { name: 'Ocultar la planta' }),
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta planta ya no existe: su dueño pudo borrarla. No se cambió nada.',
    )
    expect(reason).toHaveValue('Datos personales.')

    await user.click(
      within(dialog).getByRole('button', { name: 'Ocultar la planta' }),
    )
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(
      screen.getAllByText(
        '«Phalaenopsis amabilis» (PHA-001) ya estaba oculta: no se cambió nada.',
      ),
    ).toHaveLength(2)
  })

  it('pedir un cambio exige elegir qué cambiar', async () => {
    const user = userEvent.setup()
    const source = fakeSource()
    renderScreen(source, detail)
    await user.click(
      await screen.findByRole('button', {
        name: 'Pedir cambio de nombre o dirección',
      }),
    )
    const dialog = screen.getByRole('alertdialog', {
      name: 'Pedir un cambio a «Ana»',
    })
    expect(
      within(dialog).getByRole('radio', { name: 'El nombre público' }),
    ).toHaveFocus()
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Motivo (obligatorio)' }),
      'Ofensivo.',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Pedir el cambio' }),
    )
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Elige qué tiene que cambiar: el nombre, la dirección o los dos.',
    )
    await user.click(within(dialog).getByRole('radio', { name: 'Los dos' }))
    await user.click(
      within(dialog).getByRole('button', { name: 'Pedir el cambio' }),
    )
    expect(source.requireRename).toHaveBeenCalledWith(USER, 'both', 'Ofensivo.')
  })

  it('una colección retirada se libera; una que ya no existe lo dice', async () => {
    const user = userEvent.setup()
    const source = fakeSource({
      collection: vi.fn(() =>
        Promise.resolve({
          ...COLLECTOR,
          status: 'retired' as const,
          since: null,
          blockedAt: '2026-12-04T10:00:00Z',
          blockedReason: 'Suplanta a otra persona.',
        }),
      ),
    })
    renderScreen(source, detail)
    expect(
      await screen.findByText(/Motivo: Suplanta a otra persona\./),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retirar la colección' }),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Liberar la colección' }),
    )
    expect(
      screen.getByRole('alertdialog', { name: 'Liberar la colección «Ana»' }),
    ).toBeInTheDocument()
  })

  it('el historial carga más y lleva el foco a la primera nueva', async () => {
    const user = userEvent.setup()
    const listLog = vi
      .fn<ModerationSource['listLog']>()
      .mockResolvedValueOnce({ entries: [logEntry(3)], hasMore: true })
      .mockResolvedValueOnce({ entries: [logEntry(2)], hasMore: false })
    const source = fakeSource({ listLog })
    renderScreen(source, detail)
    const list = await screen.findByRole('list', {
      name: 'Acciones de moderación',
    })
    expect(list).toHaveTextContent('Planta ocultada de lo público')
    expect(list).toHaveTextContent('Motivo: Motivo 3')
    await user.click(
      screen.getByRole('button', {
        name: 'Cargar más acciones del historial',
      }),
    )
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')).toHaveLength(2),
    )
    expect(listLog.mock.calls[1]?.[0]).toMatchObject({
      userId: USER,
      before: 3,
    })
    expect(within(list).getAllByRole('listitem')[1]).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: /Cargar más/ }),
    ).not.toBeInTheDocument()
  })

  it('un id sin perfil: lo dice, con sus plantas y sin acciones', async () => {
    const source = fakeSource({
      collection: vi.fn(() => Promise.resolve(WITHOUT_PROFILE)),
    })
    renderScreen(
      source,
      '/administracion/colecciones?q=user&coleccion=user_sin_perfil',
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Coleccionista sin perfil',
        level: 1,
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/no tiene perfil/)).toBeInTheDocument()
    expect(screen.getByText('2 activas, 1 oculta')).toBeInTheDocument()
    expect(screen.getByText('user_sin_perfil')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(source.listPlants).not.toHaveBeenCalled()
    expect(source.listLog).not.toHaveBeenCalled()
    expect(
      screen.getByRole('link', { name: 'Volver a los coleccionistas' }),
    ).toHaveAttribute('href', '/administracion/colecciones?q=user')
    await expectNoAxeViolations()
  })

  it('una colección que ya no existe', async () => {
    const source = fakeSource({
      collection: vi.fn(() => Promise.resolve(null)),
    })
    renderScreen(source, detail)
    expect(
      await screen.findByText(/Esta colección ya no existe/),
    ).toBeInTheDocument()
  })
})

describe('palabras no permitidas', () => {
  it('añadir con su modo y motivo, y el error de la base sin cerrar', async () => {
    const user = userEvent.setup()
    const addWord = vi
      .fn<ModerationSource['addWord']>()
      .mockRejectedValueOnce(
        new ModerationError(
          'duplicate_word',
          'Esa palabra ya está en la lista.',
        ),
      )
      .mockResolvedValueOnce(true)
    const source = fakeSource({ addWord })
    const onChanged = vi.fn()
    render(
      <main>
        <h1>Palabras no permitidas</h1>
        <BlockedWords source={source} revision={0} onChanged={onChanged} />
      </main>,
    )
    expect(
      await screen.findByText('1 palabras en la lista.'),
    ).toBeInTheDocument()
    await expectNoAxeViolations()
    await user.click(screen.getByRole('button', { name: 'Añadir una palabra' }))
    const dialog = screen.getByRole('alertdialog', {
      name: 'Añadir una palabra a la lista',
    })
    await user.click(
      within(dialog).getByRole('button', { name: 'Añadir la palabra' }),
    )
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Escribe la palabra.',
    )
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Palabra' }),
      'idiota',
    )
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Motivo (obligatorio)' }),
      'Insulto.',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Añadir la palabra' }),
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esa palabra ya está en la lista.',
    )
    await user.clear(within(dialog).getByRole('textbox', { name: 'Palabra' }))
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Palabra' }),
      'tarado',
    )
    await user.click(
      within(dialog).getByRole('radio', { name: /^En cualquier parte/ }),
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Añadir la palabra' }),
    )
    expect(addWord).toHaveBeenLastCalledWith('tarado', false, 'Insulto.')
    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith(
        'Se añadió «tarado» a la lista (en cualquier parte).',
      ),
    )
  })

  it('quitar, con su motivo', async () => {
    const user = userEvent.setup()
    const source = fakeSource()
    render(
      <main>
        <h1>Palabras no permitidas</h1>
        <BlockedWords source={source} revision={0} onChanged={vi.fn()} />
      </main>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'Quitar «idiota»' }),
    )
    const dialog = screen.getByRole('alertdialog', {
      name: 'Quitar «idiota» de la lista',
    })
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Motivo (obligatorio)' }),
      'Demasiado amplia.',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Quitar la palabra' }),
    )
    expect(source.removeWord).toHaveBeenCalledWith(
      'idiota',
      'Demasiado amplia.',
    )
  })
})
