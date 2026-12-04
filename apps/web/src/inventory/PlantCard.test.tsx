import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionPlant } from '../collection/model.ts'
import type { PlantImageSource } from '../photos/read.ts'
import { PlantImagesContext } from '../photos/usePlantImage.ts'
import { expectNoAxeViolations } from '../test/axe.ts'
import { plant } from '../test/collection.ts'
import { PlantCard } from './PlantCard.tsx'

// IntersectionObserver de prueba: la prueba decide qué tarjetas entran en
// pantalla.
const observed = new Map<Element, IntersectionObserverCallback>()

class FakeIntersectionObserver {
  private readonly callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
  }
  observe(element: Element) {
    observed.set(element, this.callback)
  }
  disconnect() {
    for (const [element, callback] of observed) {
      if (callback === this.callback) observed.delete(element)
    }
  }
}

function scrollIntoView(element: Element) {
  const callback = observed.get(element)
  act(() => {
    callback?.(
      [{ isIntersecting: true, target: element } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    )
  })
}

function fakeSource() {
  const acquire = vi.fn<PlantImageSource['acquire']>((path) =>
    Promise.resolve(`blob:${path}`),
  )
  const release = vi.fn<PlantImageSource['release']>()
  const source: PlantImageSource = { acquire, release, clear: vi.fn() }
  return { source, acquire, release }
}

const withPhoto = (): CollectionPlant =>
  plant({
    displayName: 'Cattleya labiata',
    photoPath: 'user_a/11111111-1111-4111-8111-111111111111/photo-v1.webp',
    thumbnailPath: 'user_a/11111111-1111-4111-8111-111111111111/thumb-v1.webp',
  })

function renderCard(source: PlantImageSource, value: CollectionPlant) {
  return render(
    <MemoryRouter>
      <PlantImagesContext value={source}>
        <PlantCard plant={value} view="grid" headingLevel={2} />
      </PlantImagesContext>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  document.documentElement.lang = 'es'
  document.title = 'Mi colección · orqui.app'
})

afterEach(() => {
  vi.unstubAllGlobals()
  observed.clear()
})

describe('enlace al detalle', () => {
  it('el nombre es el enlace al detalle y el nombre accesible de la tarjeta', async () => {
    const { source } = fakeSource()
    const value = withPhoto()
    renderCard(source, value)
    const link = screen.getByRole('link', { name: 'Cattleya labiata' })
    expect(link).toHaveAttribute('href', `/coleccion/${value.id}`)
    expect(
      screen.getByRole('article', { name: 'Cattleya labiata' }),
    ).toContainElement(link)
    await expectNoAxeViolations()
  })
})

it('una planta ocultada de lo público lo dice con el motivo (#379)', async () => {
  const { source } = fakeSource()
  renderCard(source, {
    ...withPhoto(),
    publicHiddenReason: 'La nota tiene un teléfono.',
  })
  expect(screen.getByRole('article')).toHaveTextContent(
    'Oculta de lo público. Motivo: La nota tiene un teléfono.',
  )
  await expectNoAxeViolations()
})

it('abre las dos opciones de la tarjeta y devuelve el foco con Escape', async () => {
  const { source } = fakeSource()
  const value = { ...withPhoto(), code: 'CAT-012' }
  renderCard(source, value)
  expect(screen.getByRole('article')).not.toHaveTextContent('CAT-012')
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', {
    name: 'Opciones de Cattleya labiata',
  })
  await user.click(trigger)
  expect(
    screen.getByRole('menuitem', { name: 'Ver floración de especie' }),
  ).toBeVisible()
  await user.click(
    screen.getByRole('menuitem', { name: 'Ver detalle de especie' }),
  )
  expect(
    await screen.findByRole('dialog', { name: 'Detalle de especie' }),
  ).toHaveTextContent('CAT-012')
  expect(
    screen.getByRole('link', { name: 'Abrir ficha completa' }),
  ).toHaveAttribute('href', `/coleccion/${value.id}`)
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

describe('características de la especie (#356)', () => {
  const CHARACTERISTICS =
    'Epífita de hojas anchas; varas largas de flores blancas y duraderas.'
  const GENUS_DETAILS = 'Epífitas de hojas anchas, sin pseudobulbos.'
  const withTexts = (): CollectionPlant =>
    plant({
      displayName: 'Phalaenopsis amabilis',
      notes: 'Riego los domingos.',
      species: {
        id: 'species-amabilis',
        scientificName: 'Phalaenopsis amabilis',
        type: 'species',
        status: 'validated',
        characteristics: CHARACTERISTICS,
      },
      genus: { id: 'genus-phal', name: 'Phalaenopsis', details: GENUS_DETAILS },
    })

  it('la tarjeta muestra las de su especie antes de las notas, que quedan en una línea', async () => {
    const { source } = fakeSource()
    renderCard(source, withTexts())
    const card = screen.getByRole('article', { name: 'Phalaenopsis amabilis' })
    const characteristics = screen.getByText(CHARACTERISTICS)
    expect(card).toContainElement(characteristics)
    expect(characteristics).toHaveClass('line-clamp-2')
    expect(characteristics.nextElementSibling).toBe(
      screen.getByText('Riego los domingos.'),
    )
    expect(screen.getByText('Riego los domingos.')).toHaveClass('truncate')
    // El detalle del género no va en la tarjeta.
    expect(card).not.toHaveTextContent(GENUS_DETAILS)
    await expectNoAxeViolations()
  })

  it('sin especie enlazada, ni características ni hueco: las notas como siempre', () => {
    const { source } = fakeSource()
    renderCard(source, {
      ...withTexts(),
      species: null,
      displayNameIsScientific: false,
    })
    expect(
      screen.queryByText(/Características de la especie/),
    ).not.toBeInTheDocument()
    expect(document.querySelectorAll('.orki-card__meta')).toHaveLength(1)
    expect(screen.getByText('Riego los domingos.')).toHaveClass('line-clamp-2')
  })

  it('con especie sin texto, tampoco', () => {
    const { source } = fakeSource()
    renderCard(source, plant({ displayName: 'Phalaenopsis amabilis' }))
    expect(document.querySelector('.orki-card__meta')).toBeNull()
  })

  it('«Ver detalle de especie» muestra las características completas, sin el detalle del género', async () => {
    const { source } = fakeSource()
    renderCard(source, withTexts())
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: 'Opciones de Phalaenopsis amabilis' }),
    )
    await user.click(
      screen.getByRole('menuitem', { name: 'Ver detalle de especie' }),
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Detalle de especie',
    })
    expect(
      within(dialog).getByText('Características de la especie'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(CHARACTERISTICS).tagName).toBe('DD')
    expect(dialog).not.toHaveTextContent(GENUS_DETAILS)
    expect(dialog).not.toHaveTextContent('Sobre el género')
    await expectNoAxeViolations()
  })
})

describe('número de fotos', () => {
  it('con más de una foto, «3 fotos» describe la tarjeta sin cambiar su nombre', async () => {
    const { source } = fakeSource()
    renderCard(source, { ...withPhoto(), photoCount: 3 })
    const card = screen.getByRole('article', {
      name: 'Cattleya labiata',
      description: '3 fotos',
    })
    expect(card.querySelector('.orki-count')).toHaveTextContent('3')
    expect(
      screen.getByRole('link', { name: 'Cattleya labiata' }),
    ).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('con una sola foto, sin indicador', () => {
    const { source } = fakeSource()
    renderCard(source, { ...withPhoto(), photoCount: 1 })
    expect(document.querySelector('.orki-count')).toBeNull()
  })
})

describe('miniatura de la tarjeta', () => {
  it('no pide nada hasta que la tarjeta está cerca de la pantalla', async () => {
    const { source, acquire } = fakeSource()
    renderCard(source, withPhoto())
    expect(acquire).not.toHaveBeenCalled()
    expect(
      screen.getByRole('img', { name: 'Foto de Cattleya labiata: cargando' }),
    ).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('pide solo la miniatura, nunca la foto grande', async () => {
    const { source, acquire } = fakeSource()
    const value = withPhoto()
    renderCard(source, value)
    scrollIntoView(screen.getByRole('article'))

    const image = await screen.findByRole('img', {
      name: 'Foto de Cattleya labiata',
    })
    expect(image).toHaveAttribute('src', `blob:${value.thumbnailPath}`)
    expect(acquire).toHaveBeenCalledTimes(1)
    expect(acquire).toHaveBeenCalledWith(
      value.thumbnailPath,
      'thumbnail',
      expect.anything(),
    )
    expect(acquire).not.toHaveBeenCalledWith(
      value.photoPath,
      expect.anything(),
      expect.anything(),
    )
    await expectNoAxeViolations()
  })

  it('una planta sin foto sigue con el marcador y no pide nada', () => {
    const { source, acquire } = fakeSource()
    renderCard(source, plant())
    scrollIntoView(screen.getByRole('article'))
    expect(screen.getByRole('img', { name: 'Sin foto' })).toBeInTheDocument()
    expect(acquire).not.toHaveBeenCalled()
  })

  it('si falla, marcador neutro; reintenta al volver la conexión', async () => {
    const { source, acquire } = fakeSource()
    acquire.mockRejectedValueOnce(new Error('sin red'))
    renderCard(source, withPhoto())
    scrollIntoView(screen.getByRole('article'))

    expect(
      await screen.findByRole('img', {
        name: 'Foto de Cattleya labiata: no se pudo cargar',
      }),
    ).toHaveAttribute('src', expect.stringContaining('svg'))

    // El aviso de conexión se repite hasta que llega la miniatura: la tarjeta
    // empieza a escucharlo en un efecto posterior al pintado del error, y un
    // único aviso lanzado justo antes se perdería (pasó en el CI, con la suite
    // entera en paralelo). Tras el primer reintento deja de escuchar, así que
    // los avisos de más no piden nada.
    await waitFor(
      () => {
        act(() => {
          window.dispatchEvent(new Event('online'))
        })
        expect(
          screen.getByRole('img', { name: 'Foto de Cattleya labiata' }),
        ).toBeInTheDocument()
      },
      { timeout: 10_000 },
    )
    expect(acquire).toHaveBeenCalledTimes(2)
  }, 15_000)

  it('suelta la miniatura al desmontar', async () => {
    const { source, release } = fakeSource()
    const value = withPhoto()
    const { unmount } = renderCard(source, value)
    scrollIntoView(screen.getByRole('article'))
    await screen.findByRole('img', { name: 'Foto de Cattleya labiata' })
    unmount()
    expect(release).toHaveBeenCalledWith(value.thumbnailPath)
  })
})

// El color de la flor en la tarjeta (#364): la muestra y el nombre del color
// principal; los detalles no se ven aquí (están en la ficha).
describe('color de la flor (#364)', () => {
  /** La muestra de la línea del color, o null. */
  const swatchOf = (line: HTMLElement): HTMLElement | null =>
    line.querySelector('span[aria-hidden="true"]')

  it('la muestra y el nombre del principal; el lector oye «Color de la flor: Amarillo»', async () => {
    const { source } = fakeSource()
    renderCard(
      source,
      plant({
        flowerColor: 'yellow',
        flowerSecondaryColor: 'orange',
        flowerPattern: 'spotted',
      }),
    )
    const line = screen.getByText('Amarillo')
    expect(line).toHaveTextContent(/^Color de la flor: Amarillo$/)
    expect(swatchOf(line)).toHaveStyle({ background: '#f2c230' })
    // Los detalles no van en la tarjeta.
    expect(screen.getByRole('article')).not.toHaveTextContent(
      /naranja|manchado/i,
    )
    await expectNoAxeViolations()
  })

  it('blanco y crema llevan borde; bicolor, su muestra partida', () => {
    const { source } = fakeSource()
    renderCard(source, plant({ flowerColor: 'white', displayName: 'A' }))
    renderCard(source, plant({ flowerColor: 'bicolor', displayName: 'B' }))
    expect(swatchOf(screen.getByText('Blanco'))?.style.border).toContain(
      'solid',
    )
    expect(swatchOf(screen.getByText('Bicolor'))?.style.background).toContain(
      'linear-gradient',
    )
  })

  it('con detalles pero sin color principal, la tarjeta no muestra color', () => {
    const { source } = fakeSource()
    renderCard(
      source,
      plant({
        flowerColor: null,
        flowerLipColor: 'purple',
        flowerColorDetail: 'Manchas',
      }),
    )
    expect(screen.queryByText(/Color de la flor/)).toBeNull()
    expect(screen.getByRole('article')).not.toHaveTextContent(/Púrpura|Manchas/)
  })
})
