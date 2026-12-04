import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CollectionLoadError } from '../collection/source.ts'
import { DETAIL_TEXT, GALLERY_TEXT, NOTES_TEXT } from '../detail/texts.ts'
import { LOAD_ERROR_TEXT } from '../inventory/texts.ts'
import { LOG_TEXT } from '../log/texts.ts'
import { expectNoAxeViolations } from '../test/axe.ts'
import { resetFakeClerk, setFakeClerk } from '../test/clerk-mock.tsx'
import { CATTLEYA, plant } from '../test/collection.ts'
import { fakeCollectionSource } from '../test/collection-source.ts'
import { fakeImageSource, renderPlantRoutes } from '../test/plant-routes.tsx'

vi.mock('@clerk/react', () => import('../test/clerk-mock.tsx'))

const AMABILIS = plant({
  id: '6f1c2a4e-8b3d-4e5f-9a7b-0c1d2e3f4a5b',
  enteredName: 'phalaenopsis amabilis',
  nickname: 'La blanca',
  origin: 'Vivero Los Andes',
  location: 'Ventana de la sala',
  flowerColor: 'white',
  photoInBloom: true,
  acquiredOn: '2026-11-01',
  photoPath: 'user_prueba/6f1c2a4e/photo-v1.webp',
  thumbnailPath: 'user_prueba/6f1c2a4e/thumb-v1.webp',
  createdAt: '2026-11-02T10:00:00+00:00',
  code: 'PHA-012',
  notes: 'Llegó sin flor.\nRiego cada 5 días.',
})

const PENDING = plant({
  id: '7a2b3c4d-0000-4000-8000-000000000002',
  displayName: 'La naranja del mercado',
  displayNameIsScientific: false,
  enteredName: 'La naranja del mercado',
  species: null,
  genus: CATTLEYA,
  type: 'unknown',
  validation: 'pending',
  createdAt: '2026-11-01T10:00:00+00:00',
})

const location = () => screen.getByTestId('location').textContent
const heading = () => screen.getByRole('heading', { level: 1 })

/** El valor de un dato del detalle por su etiqueta. */
function datum(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' })
  const value = term.nextElementSibling
  if (!(value instanceof HTMLElement)) throw new Error(`Sin valor: ${label}`)
  return value
}

beforeEach(() => {
  document.documentElement.lang = 'es'
  resetFakeClerk()
  setFakeClerk({ signedIn: true, userId: 'user_prueba' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PlantDetailPage', () => {
  it('desde el inventario abre el detalle con todos los datos y la foto completa', async () => {
    const images = fakeImageSource()
    const user = userEvent.setup()
    await renderPlantRoutes({
      entries: ['/coleccion'],
      plants: [AMABILIS, PENDING],
      images: images.source,
    })

    // La lista solo pide miniaturas.
    await waitFor(() => expect(images.acquire).toHaveBeenCalled())
    expect(
      images.acquire.mock.calls.every(([, kind]) => kind === 'thumbnail'),
    ).toBe(true)

    await user.click(
      screen.getByRole('link', { name: 'Phalaenopsis amabilis' }),
    )
    expect(location()).toBe(`/coleccion/${AMABILIS.id}`)
    expect(heading()).toHaveTextContent('Phalaenopsis amabilis')
    expect(heading()).toHaveFocus()
    expect(document.title).toBe('Phalaenopsis amabilis · orqui.app')

    // La foto principal en grande, con su miniatura: la foto completa solo
    // se descarga al abrir el visor (#183).
    const photo = await screen.findByRole('img', {
      name: 'Foto principal de Phalaenopsis amabilis, en flor',
    })
    expect(photo).toHaveAttribute('src', `blob:${AMABILIS.thumbnailPath}`)
    expect(images.acquire).not.toHaveBeenCalledWith(
      AMABILIS.photoPath,
      'photo',
      expect.anything(),
    )
    expect(screen.getByText('En flor')).toBeVisible()

    // Bajo el nombre (#265): validación, identificador, tipo y estado.
    expect(datum(DETAIL_TEXT.validation)).toHaveTextContent('Validada')
    expect(datum(DETAIL_TEXT.code)).toHaveTextContent('PHA-012')
    expect(datum(DETAIL_TEXT.typeShort)).toHaveTextContent('Especie')
    expect(datum(DETAIL_TEXT.status)).toHaveTextContent('Activa')
    expect(
      screen.getByRole('link', { name: DETAIL_TEXT.edit }),
    ).toHaveAttribute('href', `/coleccion/${AMABILIS.id}/editar`)
    // Datos de la planta.
    expect(datum(DETAIL_TEXT.genus)).toHaveTextContent('Phalaenopsis')
    expect(datum(DETAIL_TEXT.type)).toHaveTextContent('Especie')
    expect(datum(DETAIL_TEXT.acquiredOn)).toHaveTextContent(
      '1 de noviembre de 2026',
    )
    expect(datum(DETAIL_TEXT.origin)).toHaveTextContent('Vivero Los Andes')
    expect(datum(DETAIL_TEXT.location)).toHaveTextContent('Ventana de la sala')
    expect(datum(DETAIL_TEXT.nickname)).toHaveTextContent('La blanca')
    expect(datum(DETAIL_TEXT.flowerColor)).toHaveTextContent('Blanco')
    // El nombre ingresado solo difiere en mayúsculas: no se repite.
    expect(screen.queryByText(DETAIL_TEXT.enteredName)).toBeNull()
    // La especie en el catálogo; con todos los datos, nada que completar.
    expect(
      screen.getByRole('link', { name: DETAIL_TEXT.catalog }),
    ).toHaveAttribute('href', '/catalogo/especie/species-amabilis')
    expect(
      screen.queryByRole('link', { name: DETAIL_TEXT.complete }),
    ).toBeNull()
    // Las notas, con sus saltos de línea.
    const notes = screen.getByRole('region', { name: NOTES_TEXT.title })
    expect(within(notes).getByText(/Llegó sin flor\./)).toHaveClass(
      'whitespace-pre-line',
    )
    // «Gestionar planta», plegado al final: las acciones no se ven hasta
    // abrirlo.
    const manage = screen.getByRole('button', {
      name: DETAIL_TEXT.actionsLabel,
    })
    expect(manage).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.queryByRole('region', { name: DETAIL_TEXT.actionsLabel }),
    ).toBeNull()
    await expectNoAxeViolations()
    await user.click(manage)
    const actions = screen.getByRole('region', {
      name: DETAIL_TEXT.actionsLabel,
    })
    expect(
      within(actions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([DETAIL_TEXT.retire, DETAIL_TEXT.delete])
    await expectNoAxeViolations()
  })

  it('muestra completas las características de la especie y el detalle del género (#356)', async () => {
    const characteristics =
      'Epífita de hojas anchas y carnosas; varas largas de flores blancas, planas y duraderas. Pide sombra clara, calor y humedad todo el año, y riego en cuanto se seque el sustrato.'
    const details = 'Epífitas de hojas anchas, sin pseudobulbos.'
    const withTexts = {
      ...AMABILIS,
      species: AMABILIS.species && {
        ...AMABILIS.species,
        characteristics,
      },
      genus: { ...AMABILIS.genus, details },
    }
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: [withTexts],
    })
    const data = screen.getByRole('region', { name: DETAIL_TEXT.dataLabel })
    expect(within(data).getByText(DETAIL_TEXT.characteristics)).toBeVisible()
    expect(datum(DETAIL_TEXT.characteristics)).toHaveTextContent(
      characteristics,
    )
    expect(datum(DETAIL_TEXT.genusDetails)).toHaveTextContent(details)
    // Sin recortar: el texto entero, sin clases de recorte.
    expect(datum(DETAIL_TEXT.characteristics)).not.toHaveClass('line-clamp-2')
    await expectNoAxeViolations()
  })

  it('sin textos del catálogo ni especie enlazada, ni etiqueta ni hueco', async () => {
    await renderPlantRoutes({
      entries: [`/coleccion/${PENDING.id}`],
      plants: [
        {
          ...PENDING,
          genus: { ...PENDING.genus, details: null },
        },
        AMABILIS,
      ],
    })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(DETAIL_TEXT.characteristics)).toBeNull()
    expect(screen.queryByText(DETAIL_TEXT.genusDetails)).toBeNull()
  })

  it('el color de la flor muestra el resumen completo (#364)', async () => {
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: [
        {
          ...AMABILIS,
          flowerColor: 'yellow',
          flowerSecondaryColor: 'orange',
          flowerLipColor: 'purple',
          flowerPattern: 'spotted',
          flowerColorDetail: 'Manchas marrón rojizas',
        },
      ],
    })
    await screen.findByRole('heading', { level: 1 })
    expect(datum(DETAIL_TEXT.flowerColor)).toHaveTextContent(
      'Amarillo con naranja, labelo púrpura, manchado. Manchas marrón rojizas',
    )
    await expectNoAxeViolations()
  })

  it('sin color principal, los detalles se leen igual; sin ningún valor, ni etiqueta ni hueco (#364)', async () => {
    const view = await renderPlantRoutes({
      entries: [`/coleccion/${PENDING.id}`],
      plants: [{ ...PENDING, flowerLipColor: 'purple' }],
    })
    await screen.findByRole('heading', { level: 1 })
    expect(datum(DETAIL_TEXT.flowerColor)).toHaveTextContent('Labelo púrpura')
    view.unmount()

    await renderPlantRoutes({
      entries: [`/coleccion/${PENDING.id}`],
      plants: [PENDING],
    })
    await screen.findByRole('heading', { level: 1 })
    expect(
      screen.queryByText(DETAIL_TEXT.flowerColor, { selector: 'dt' }),
    ).toBeNull()
  })

  it('sin especie enlazada, el detalle del género sí se ve', async () => {
    const details = 'Epífitas de flores vistosas y pseudobulbos marcados.'
    await renderPlantRoutes({
      entries: [`/coleccion/${PENDING.id}`],
      plants: [{ ...PENDING, genus: { ...PENDING.genus, details } }],
    })
    await screen.findByRole('heading', { level: 1 })
    expect(datum(DETAIL_TEXT.genusDetails)).toHaveTextContent(details)
    expect(screen.queryByText(DETAIL_TEXT.characteristics)).toBeNull()
  })

  it('el orden de los encabezados sigue el de la ficha (#265)', async () => {
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: [AMABILIS],
    })
    expect(
      screen
        .getAllByRole('heading')
        .map((h) => `${h.tagName} ${h.textContent}`),
    ).toEqual([
      'H1 Phalaenopsis amabilis',
      `H2 ${GALLERY_TEXT.title}`,
      `H2 ${DETAIL_TEXT.dataLabel}`,
      `H2 ${NOTES_TEXT.title}`,
      `H2 ${LOG_TEXT.title}`,
      `H2 ${DETAIL_TEXT.actionsLabel}`,
    ])
  })

  it('al volver, el inventario conserva la búsqueda, los filtros y la posición', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const user = userEvent.setup()
    await renderPlantRoutes({
      entries: ['/coleccion?q=amab&color=white'],
      plants: [AMABILIS, PENDING],
    })
    // Desplazado hasta la tarjeta.
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true })
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })

    await user.click(
      screen.getByRole('link', { name: 'Phalaenopsis amabilis' }),
    )
    await user.click(screen.getByRole('link', { name: DETAIL_TEXT.back }))

    expect(location()).toBe('/coleccion?q=amab&color=white')
    expect(screen.getByRole('searchbox')).toHaveValue('amab')
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 640))
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })

  it('se recorre con el teclado: Enter en la tarjeta abre el detalle', async () => {
    const user = userEvent.setup()
    await renderPlantRoutes({ entries: ['/coleccion'], plants: [PENDING] })

    const link = screen.getByRole('link', { name: 'La naranja del mercado' })
    link.focus()
    await user.keyboard('{Enter}')
    expect(location()).toBe(`/coleccion/${PENDING.id}`)
    expect(heading()).toHaveFocus()
    // Volver queda justo antes del título; después vienen las acciones.
    await user.tab({ shift: true })
    expect(screen.getByRole('link', { name: DETAIL_TEXT.back })).toHaveFocus()
    // Después, «Editar planta»; sin fotos, la galería («Añadir fotos»), los
    // datos, las notas, la bitácora (#267) y «Gestionar planta», en ese orden.
    await screen.findByText(LOG_TEXT.emptyTitle)
    await user.tab()
    expect(screen.getByRole('link', { name: DETAIL_TEXT.edit })).toHaveFocus()
    await user.tab()
    expect(
      screen.getByRole('link', { name: GALLERY_TEXT.addPhotos }),
    ).toHaveFocus()
    await user.tab()
    expect(
      screen.getByRole('link', { name: DETAIL_TEXT.complete }),
    ).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: NOTES_TEXT.add })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: LOG_TEXT.add })).toHaveFocus()
    await user.tab()
    expect(
      screen.getByRole('combobox', { name: LOG_TEXT.filterLabel }),
    ).toHaveFocus()
    await user.tab()
    expect(
      screen.getByRole('button', { name: DETAIL_TEXT.actionsLabel }),
    ).toHaveFocus()
  })

  it('al abrir la dirección directamente espera a la colección', async () => {
    const source = fakeCollectionSource()
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: null,
      source,
    })

    expect(screen.getByRole('status')).toHaveTextContent(DETAIL_TEXT.loading)
    expect(heading()).toHaveTextContent(DETAIL_TEXT.loadingTitle)
    const loadingHeading = heading()
    await expectNoAxeViolations()

    await source.respond([AMABILIS])
    expect(heading()).toHaveTextContent('Phalaenopsis amabilis')
    // El mismo h1: si tenía el foco, lo conserva.
    expect(heading()).toBe(loadingHeading)
    // Sin historial del inventario, volver es un enlace normal.
    expect(
      screen.getByRole('link', { name: DETAIL_TEXT.back }),
    ).toHaveAttribute('href', '/coleccion')
  })

  it('una dirección inexistente o de otra cuenta muestra "no encontrada", igual', async () => {
    const user = userEvent.setup()
    // Una planta de otra cuenta no llega en la colección (RLS): para la app
    // es lo mismo que una que no existe.
    const view = await renderPlantRoutes({
      entries: ['/coleccion/00000000-0000-4000-8000-0000000000ff'],
      plants: [AMABILIS],
    })
    expect(heading()).toHaveTextContent(DETAIL_TEXT.notFoundTitle)
    expect(screen.getByText(DETAIL_TEXT.notFound)).toBeInTheDocument()
    const first = view.container.innerHTML
    await expectNoAxeViolations()
    view.unmount()

    const other = await renderPlantRoutes({
      entries: ['/coleccion/no-es-un-id'],
      plants: [AMABILIS],
    })
    expect(other.container.innerHTML).toBe(
      first.replace(
        '/coleccion/00000000-0000-4000-8000-0000000000ff',
        '/coleccion/no-es-un-id',
      ),
    )

    await user.click(screen.getByRole('link', { name: DETAIL_TEXT.back }))
    expect(location()).toBe('/coleccion')
  })

  it('si no se pudo cargar la colección, lo dice y permite reintentar', async () => {
    const source = fakeCollectionSource()
    const user = userEvent.setup()
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: null,
      source,
    })
    await source.fail(new CollectionLoadError('offline'))
    expect(heading()).toHaveTextContent(DETAIL_TEXT.errorTitle)
    // Un solo título (#290): el de la pantalla; el aviso trae solo el motivo.
    expect(screen.getByRole('alert')).toHaveTextContent(
      LOAD_ERROR_TEXT.offline.text,
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent(
      LOAD_ERROR_TEXT.offline.title,
    )
    await expectNoAxeViolations()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await source.respond([AMABILIS])
    expect(heading()).toHaveTextContent('Phalaenopsis amabilis')
  })

  it('un nombre por validar va sin cursiva, y sin foto muestra el marcador', async () => {
    // Sin especie no hay enlace al catálogo; faltan datos: «Completar datos».
    await renderPlantRoutes({
      entries: [`/coleccion/${PENDING.id}`],
      plants: [PENDING],
    })
    expect(heading()).toHaveTextContent('La naranja del mercado')
    expect(heading().querySelector('.italic')).toBeNull()
    expect(datum(DETAIL_TEXT.validation)).toHaveTextContent(
      'Nombre por validar',
    )
    expect(datum(DETAIL_TEXT.type)).toHaveTextContent('Sin determinar')
    // Los datos opcionales que faltan no se listan.
    expect(
      screen.queryByText(DETAIL_TEXT.origin, { selector: 'dt' }),
    ).toBeNull()
    expect(screen.queryByRole('link', { name: DETAIL_TEXT.catalog })).toBeNull()
    expect(
      screen.getByRole('link', { name: DETAIL_TEXT.complete }),
    ).toHaveAttribute('href', `/coleccion/${PENDING.id}/editar`)
    expect(
      screen.getByRole('img', { name: GALLERY_TEXT.noPhoto }),
    ).toBeVisible()
    expect(screen.getByText(GALLERY_TEXT.empty)).toBeVisible()
    // Sin notas: el estado vacío y «Añadir notas».
    expect(screen.getByText(NOTES_TEXT.empty)).toBeVisible()
    // Sin foto no se dice si es en floración.
    expect(screen.queryByText(GALLERY_TEXT.inBloom)).toBeNull()
    await expectNoAxeViolations()
  })

  it('una planta no identificable lleva su etiqueta y explica que sigue en la colección', async () => {
    const unidentifiable = plant({
      displayName: 'Orquídea del abuelo',
      displayNameIsScientific: false,
      enteredName: 'Orquídea del abuelo',
      species: null,
      validation: 'unidentifiable',
    })
    await renderPlantRoutes({
      entries: [`/coleccion/${unidentifiable.id}`],
      plants: [unidentifiable],
    })
    const value = datum(DETAIL_TEXT.validation)
    expect(value).toHaveTextContent('No identificable')
    expect(value).not.toHaveTextContent('Nombre por validar')
    // La explicación, en «Datos de la planta».
    expect(
      within(
        screen.getByRole('region', { name: DETAIL_TEXT.dataLabel }),
      ).getByText(DETAIL_TEXT.unidentifiable),
    ).toBeVisible()
    expect(DETAIL_TEXT.unidentifiable).toContain('sigue en tu colección')
  })

  it('una planta ocultada de lo público por el equipo lo dice con el motivo, sin control para mostrarla (#379)', async () => {
    const hidden = plant({ publicHiddenReason: 'La nota tiene un teléfono.' })
    await renderPlantRoutes({
      entries: [`/coleccion/${hidden.id}`],
      plants: [hidden],
    })
    const data = screen.getByRole('region', { name: DETAIL_TEXT.dataLabel })
    expect(
      within(data).getByText(
        DETAIL_TEXT.hiddenFromPublic('La nota tiene un teléfono.'),
      ),
    ).toBeVisible()
    expect(
      DETAIL_TEXT.hiddenFromPublic('La nota tiene un teléfono.'),
    ).toContain('Motivo: La nota tiene un teléfono.')
    expect(screen.queryByRole('button', { name: /mostrar/i })).toBeNull()
    await expectNoAxeViolations()
  })

  it('muestra el nombre ingresado si difiere del de la especie', async () => {
    const linked = plant({ enteredName: 'Mariposa blanca' })
    await renderPlantRoutes({
      entries: [`/coleccion/${linked.id}`],
      plants: [linked],
    })
    expect(datum(DETAIL_TEXT.enteredName)).toHaveTextContent('Mariposa blanca')
    expect(heading().querySelector('.italic')).not.toBeNull()
  })
})

describe('PlantDetailPage sin conexión (#18)', () => {
  it('si la foto completa no se puede cargar, el visor muestra la miniatura guardada', async () => {
    const images = fakeImageSource()
    images.acquire.mockImplementation((path, kind) =>
      kind === 'photo'
        ? Promise.reject(new Error('sin red'))
        : Promise.resolve(`blob:${path}`),
    )
    const user = userEvent.setup()
    await renderPlantRoutes({
      entries: [`/coleccion/${AMABILIS.id}`],
      plants: [AMABILIS],
      images: images.source,
    })
    await user.click(
      await screen.findByRole('button', {
        name: 'Ver en grande: Foto principal de Phalaenopsis amabilis, en flor',
      }),
    )
    const viewer = screen.getByRole('dialog', {
      name: 'Fotos de Phalaenopsis amabilis',
    })
    const photo = await within(viewer).findByRole('img', {
      name: 'Foto principal de Phalaenopsis amabilis, en flor',
    })
    expect(photo).toHaveAttribute('src', `blob:${AMABILIS.thumbnailPath}`)
    expect(
      await within(viewer).findByText(GALLERY_TEXT.viewerThumbnailFailed),
    ).toBeVisible()
  })
})
