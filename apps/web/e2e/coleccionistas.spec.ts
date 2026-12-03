import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { PLANTAS, USUARIO } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'
import type { SupabaseSimulado } from './soporte/supabase-simulado.ts'

// Colecciones públicas (#373, parte de #370): un visitante sin sesión recorre
// el listado de coleccionistas, una colección y la ficha de una planta (con
// sus fotos y su bitácora), sin ningún control de edición; las funciones y
// las fotos llegan al Supabase simulado sin token. Una colección privada (o
// que deja de ser pública) responde «no encontrada», también para su dueño,
// que en la suya solo tiene el enlace a «Mi colección».

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FOTO = readFileSync(
  path.join(RAIZ, 'src/photos/fixtures/sin-metadatos.webp'),
)

const PLANTA = PLANTAS.amabilis
const CARPETA = `${USUARIO}/${PLANTA}`

/** La colección de USUARIO, pública como «Ana López», con fotos y bitácora. */
function coleccionPublica(supabase: SupabaseSimulado) {
  supabase.publicar(USUARIO, 'Ana López', 'ana')
  for (let n = 1; n <= 2; n += 1) {
    const foto = `${CARPETA}/photo-${String(n)}.webp`
    const miniatura = `${CARPETA}/thumb-${String(n)}.webp`
    supabase.archivos.set(foto, { tipo: 'image/webp', bytes: FOTO })
    supabase.archivos.set(miniatura, { tipo: 'image/webp', bytes: FOTO })
    supabase.fotos.push({
      id: `cccccccc-0000-4000-8000-00000000000${String(n)}`,
      plant_id: PLANTA,
      user_id: USUARIO,
      photo_path: foto,
      thumbnail_path: miniatura,
      in_bloom: n === 1,
      taken_at: n === 1 ? '2026-11-02' : null,
      note: n === 1 ? 'Primera flor del año' : null,
      position: n - 1,
      created_at: '2026-11-20T12:00:00.000Z',
    })
  }
  const planta = supabase.datos.plantas.find((p) => p.id === PLANTA)
  if (planta) {
    planta.notes = 'Florece en invierno.'
    planta.photo_path = `${CARPETA}/photo-1.webp`
    planta.thumbnail_path = `${CARPETA}/thumb-1.webp`
  }
  supabase.registros.push({
    id: 'dddddddd-0000-4000-8000-000000000001',
    plant_id: PLANTA,
    user_id: USUARIO,
    type: 'watering',
    title: 'Riego con agua de lluvia',
    description: 'Sin abono esta vez.',
    photo_path: null,
    thumbnail_path: null,
    in_bloom: null,
    idempotency_key: null,
    created_at: '2026-11-25T12:00:00.123456+00:00',
  })
}

async function sinDesplazamientoHorizontal(page: Page) {
  const anchos = await page.evaluate(() => ({
    documento: Math.round(document.documentElement.scrollWidth),
    ventana: Math.round(document.documentElement.clientWidth),
  }))
  expect(anchos.documento).toBeLessThanOrEqual(anchos.ventana)
}

/** Ningún control de edición en la página. */
async function sinControlesDeEdicion(page: Page) {
  const main = page.getByRole('main')
  for (const nombre of [
    /editar/i,
    /eliminar/i,
    /añadir/i,
    /ordenar/i,
    /gestionar/i,
    /dar de baja/i,
    /opciones de/i,
  ]) {
    await expect(main.getByRole('button', { name: nombre })).toHaveCount(0)
    await expect(main.getByRole('link', { name: nombre })).toHaveCount(0)
  }
}

test.describe('sin sesión', () => {
  test.use({ sesion: { usuario: null } })

  for (const [nombre, ancho, alto] of [
    ['a 360 px', 360, 780],
    ['en escritorio', 1440, 900],
  ] as const) {
    test(
      `listado, colección y ficha ${nombre}`,
      { tag: ancho > 720 ? '@escritorio' : [] },
      async ({ page, supabase, revisarAccesibilidad }) => {
        coleccionPublica(supabase)
        await page.setViewportSize({ width: ancho, height: alto })
        await page.goto('/coleccionistas')
        await expect(
          page.getByRole('heading', { name: 'Coleccionistas', level: 1 }),
        ).toBeVisible()
        if (ancho > 720) {
          await expect(
            page
              .getByRole('navigation', { name: 'Secciones' })
              .getByRole('link', { name: 'Coleccionistas' }),
          ).toHaveAttribute('aria-current', 'page')
        }
        const lista = page.getByRole('list', {
          name: 'Coleccionistas con su colección pública',
        })
        // Solo Ana: las demás colecciones son privadas.
        await expect(lista.getByRole('article')).toHaveCount(1)
        await expect(lista).toContainText('5 ejemplares')
        await expect(
          lista.getByRole('img', { name: 'Foto de una planta de Ana López' }),
        ).toHaveAttribute('src', /^blob:/)
        await sinDesplazamientoHorizontal(page)
        await revisarAccesibilidad(`coleccionistas ${nombre}`)

        await lista.getByRole('link', { name: 'Ana López' }).click()
        await expect(page).toHaveURL(/\/coleccionistas\/ana$/)
        await expect(
          page.getByRole('heading', { name: 'Ana López', level: 1 }),
        ).toBeVisible()
        await expect(page.getByText('5 ejemplares')).toBeVisible()
        // La perdida no se publica.
        await expect(page.getByRole('main').getByRole('article')).toHaveCount(5)
        await expect(
          page.getByRole('link', { name: 'Cattleya trianae' }),
        ).toHaveCount(0)
        await sinControlesDeEdicion(page)
        await sinDesplazamientoHorizontal(page)
        await revisarAccesibilidad(`colección pública ${nombre}`)

        await page.getByRole('link', { name: 'Phalaenopsis amabilis' }).click()
        await expect(page).toHaveURL(
          new RegExp(`/coleccionistas/ana/${PLANTA}$`),
        )
        await expect(
          page.getByRole('heading', {
            name: 'Phalaenopsis amabilis',
            level: 1,
          }),
        ).toBeVisible()
        const datos = page.getByRole('region', { name: 'Datos de la planta' })
        await expect(datos).toContainText('Vivero Los Andes')
        await expect(datos).toContainText('Ventana de la sala')
        await expect(datos).toContainText('La blanca')
        await expect(datos).toContainText('Blanco')
        await expect(page.getByRole('region', { name: 'Notas' })).toContainText(
          'Florece en invierno.',
        )
        const fotos = page.getByRole('region', { name: 'Fotos' })
        await expect(
          fotos
            .getByRole('list', { name: 'Elegir la foto que se ve' })
            .getByRole('button'),
        ).toHaveCount(2)
        await expect(fotos).toContainText('Primera flor del año')
        await expect(fotos.getByRole('img').first()).toHaveAttribute(
          'src',
          /^blob:/,
        )
        await expect(
          page
            .getByRole('region', { name: 'Bitácora' })
            .getByRole('heading', { name: 'Riego con agua de lluvia' }),
        ).toBeVisible()
        await sinControlesDeEdicion(page)
        await sinDesplazamientoHorizontal(page)
        await revisarAccesibilidad(`ficha pública ${nombre}`)

        await page
          .getByRole('link', { name: 'Volver a la colección de Ana López' })
          .click()
        await expect(page).toHaveURL(/\/coleccionistas\/ana$/)

        expect(supabase.llamadasPublicas.length).toBeGreaterThan(0)
        expect(supabase.llamadasPublicas.every((l) => !l.conToken)).toBe(true)
      },
    )
  }

  test(
    'una colección privada no se ve: listado vacío, colección y ficha «no encontrada»',
    { tag: '@logica' },
    async ({ page, supabase }) => {
      await page.goto('/coleccionistas')
      await expect(
        page.getByText('Todavía nadie muestra su colección.'),
      ).toBeVisible()

      await page.goto('/coleccionistas/ana')
      await expect(
        page.getByRole('heading', {
          name: 'Colección no encontrada',
          level: 1,
        }),
      ).toBeVisible()

      await page.goto(`/coleccionistas/ana/${PLANTA}`)
      await expect(
        page.getByRole('heading', { name: 'Planta no encontrada', level: 1 }),
      ).toBeVisible()
      expect(supabase.llamadasPublicas.every((l) => !l.conToken)).toBe(true)
    },
  )
})

test(
  'el dueño ve la suya sin controles, con el enlace a «Mi colección»; al desactivarla, «no encontrada»',
  { tag: '@logica' },
  async ({ page, supabase }) => {
    coleccionPublica(supabase)
    await page.goto('/coleccionistas/ana')
    await expect(
      page
        .getByRole('navigation', { name: 'Principal' })
        .getByRole('link', { name: 'Coleccionistas' }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(
      page.getByRole('link', { name: 've a Mi colección' }),
    ).toHaveAttribute('href', '/coleccion')
    await sinControlesDeEdicion(page)

    await page.goto(`/coleccionistas/ana/${PLANTA}`)
    await expect(
      page.getByRole('link', { name: 'abre la planta en Mi colección' }),
    ).toHaveAttribute('href', `/coleccion/${PLANTA}`)
    await sinControlesDeEdicion(page)

    // Desde la cuenta deja de mostrarla: los enlaces dejan de funcionar.
    await page.goto('/cuenta')
    await page
      .getByRole('switch', { name: 'Mostrar mi colección a cualquiera' })
      .click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Dejar de mostrarla' })
      .click()
    await expect(
      page.getByText('Tu colección vuelve a ser privada.'),
    ).toBeVisible()

    await page.goto(`/coleccionistas/ana/${PLANTA}`)
    await expect(
      page.getByRole('heading', { name: 'Planta no encontrada', level: 1 }),
    ).toBeVisible()
    await page.goto('/coleccionistas/ana')
    await expect(
      page.getByRole('heading', { name: 'Colección no encontrada', level: 1 }),
    ).toBeVisible()
    // Y sus fotos ya no se pueden leer sin sesión.
    const estado = await page.evaluate(
      async (url) => (await fetch(url)).status,
      `https://supabase.orki.invalid/storage/v1/object/plant-photos/${CARPETA}/thumb-1.webp`,
    )
    expect(estado).not.toBe(200)
  },
)
