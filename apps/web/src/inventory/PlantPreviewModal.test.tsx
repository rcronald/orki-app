import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionPlant } from '../collection/model.ts'
import type { PlantGallery } from '../detail/usePlantGallery.ts'
import type { StoredPlantPhoto } from '../photos/photo-rows.ts'
import { PlantImagesContext } from '../photos/usePlantImage.ts'
import { expectNoAxeViolations } from '../test/axe.ts'
import { plant } from '../test/collection.ts'
import { fakeImageSource } from '../test/plant-routes.tsx'
import PlantPreviewModal from './PlantPreviewModal.tsx'

// Vista previa desde la tarjeta de la colección: el detalle de la planta o
// sus fotos en floración, sin salir del inventario. La galería y la colección
// son dobles: aquí se prueba lo que el modal enseña con cada una.

const gallery = vi.hoisted(() => ({
  current: null as PlantGallery | null,
}))
vi.mock('../detail/usePlantGallery.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../detail/usePlantGallery.ts')>()),
  usePlantGallery: () => gallery.current,
}))
vi.mock('../collection/useCollection.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../collection/useCollection.ts')>()),
  useCollection: () => ({ userId: 'user_prueba' }),
}))

const ID = '6f1c2a4e-8b3d-4e5f-9a7b-0c1d2e3f4a5b'
const NAME = 'Phalaenopsis amabilis'

function photo(n: number, inBloom: boolean): StoredPlantPhoto {
  return {
    id: `foto-${String(n)}`,
    plantId: ID,
    photoPath: `user_prueba/${ID}/photo-${String(n)}.webp`,
    thumbnailPath: `user_prueba/${ID}/thumb-${String(n)}.webp`,
    inBloom,
    takenAt: null,
    note: null,
    position: n,
    createdAt: '2026-11-01T15:00:00+00:00',
  }
}

function galleryWith(
  photos: StoredPlantPhoto[],
  overrides: Partial<PlantGallery> = {},
): PlantGallery {
  return {
    photos,
    known: true,
    load: { status: 'ready' },
    reload: vi.fn(),
    replace: vi.fn(),
    ...overrides,
  }
}

function renderModal(
  view: 'detail' | 'bloom',
  overrides: Partial<CollectionPlant> = {},
) {
  const onClose = vi.fn()
  const value = plant({ id: ID, displayName: NAME, ...overrides })
  render(
    <MemoryRouter>
      <PlantImagesContext value={fakeImageSource().source}>
        <PlantPreviewModal plant={value} view={view} onClose={onClose} />
      </PlantImagesContext>
    </MemoryRouter>,
  )
  return { onClose, user: userEvent.setup() }
}

beforeEach(() => {
  gallery.current = galleryWith([])
  document.documentElement.lang = 'es'
  document.title = 'Mi colección · orqui.app'
})

describe('detalle de especie', () => {
  it('enseña el nombre, el identificador y las notas, y enlaza a la ficha completa', async () => {
    renderModal('detail', {
      code: 'PHA-001',
      notes: 'Regar poco en invierno.',
    })
    const dialog = screen.getByRole('dialog', { name: 'Detalle de especie' })
    expect(dialog).toHaveTextContent(NAME)
    expect(dialog).toHaveTextContent('PHA-001')
    expect(within(dialog).getByRole('heading', { name: 'Notas' })).toBeVisible()
    expect(within(dialog).getByText('Regar poco en invierno.')).toBeVisible()
    expect(
      within(dialog).getByRole('link', { name: 'Abrir ficha completa' }),
    ).toHaveAttribute('href', `/coleccion/${ID}`)
    // Es solo lectura: desde aquí no se edita nada.
    expect(
      within(dialog).queryByRole('link', { name: /Completar datos|Editar/ }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('region', { name: 'Fotos en floración' }),
    ).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('enseña el resumen del color de la flor (#364); sin color, nada', () => {
    renderModal('detail', {
      flowerColor: 'bicolor',
      flowerPattern: 'striped',
    })
    const dialog = screen.getByRole('dialog', { name: 'Detalle de especie' })
    const term = within(dialog).getByText('Color de la flor', {
      selector: 'dt',
    })
    expect(term.nextElementSibling).toHaveTextContent('Bicolor, rayado')
  })

  it('sin color de la flor no hay dato del color (#364)', () => {
    renderModal('detail', { flowerColor: null })
    expect(
      screen.queryByText('Color de la flor', { selector: 'dt' }),
    ).not.toBeInTheDocument()
  })

  it('sin notas no hay apartado «Notas»', () => {
    renderModal('detail', { notes: null })
    expect(
      screen.queryByRole('heading', { name: 'Notas' }),
    ).not.toBeInTheDocument()
  })

  it('«Cerrar» y «Abrir ficha completa» cierran la vista previa', async () => {
    const { onClose, user } = renderModal('detail')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('link', { name: 'Abrir ficha completa' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('floración de especie', () => {
  it('enseña solo las fotos en flor, sin el detalle ni el enlace a la ficha', async () => {
    gallery.current = galleryWith([
      photo(0, false),
      photo(1, true),
      photo(2, true),
    ])
    renderModal('bloom', { notes: 'Regar poco en invierno.' })
    const dialog = screen.getByRole('dialog', { name: 'Floración de especie' })
    expect(dialog).toHaveTextContent(NAME)
    const region = within(dialog).getByRole('region', {
      name: 'Fotos en floración',
    })
    // De las tres fotos, dos están en flor.
    expect(region).toHaveTextContent('1 de 2')
    expect(
      within(region).getByRole('button', {
        name: new RegExp(`Ver en grande: .* de ${NAME}, en flor`),
      }),
    ).toBeVisible()
    expect(
      within(dialog).queryByRole('heading', { name: 'Notas' }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('link', { name: 'Abrir ficha completa' }),
    ).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('sin fotos en flor lo dice', () => {
    gallery.current = galleryWith([photo(0, false)])
    renderModal('bloom')
    expect(
      screen.getByText('Aún no hay fotos marcadas como en floración.'),
    ).toBeVisible()
  })

  it('mientras se leen las fotos dice que está cargando', () => {
    gallery.current = galleryWith([], {
      known: false,
      load: { status: 'loading' },
    })
    renderModal('bloom')
    expect(screen.getByText('Cargando fotos…')).toBeVisible()
  })

  it('si no se pudieron leer, no afirma que no haya fotos en flor', () => {
    gallery.current = galleryWith([], {
      known: false,
      load: { status: 'error', reason: 'offline' },
    })
    renderModal('bloom')
    expect(
      screen.getByText('No se pudo comprobar si hay fotos en floración.'),
    ).toBeVisible()
    expect(
      screen.queryByText('Aún no hay fotos marcadas como en floración.'),
    ).not.toBeInTheDocument()
  })
})
