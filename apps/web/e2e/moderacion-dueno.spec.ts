import type { Page } from '@playwright/test'
import { PLANTAS, USUARIO } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'

// Lo que ve el dueño de una colección moderada (#379, parte de #376): en
// «Tu cuenta», la colección retirada (aviso con el motivo, sin interruptor) o
// el cambio de nombre pedido (aviso y formulario para volver a publicarla),
// con la lista de palabras no permitidas; y en «Mi colección» y en la ficha,
// la planta ocultada de lo público, con el motivo. Lo que hace el equipo lo
// prepara el Supabase simulado con las reglas de la base (#377).

async function sinDesplazamientoHorizontal(page: Page) {
  const anchos = await page.evaluate(() => ({
    documento: Math.round(document.documentElement.scrollWidth),
    ventana: Math.round(document.documentElement.clientWidth),
  }))
  expect(anchos.documento).toBeLessThanOrEqual(anchos.ventana)
}

const bloque = (page: Page) =>
  page.getByRole('region', { name: 'Colección pública' })
const nombre = (page: Page) =>
  bloque(page).getByRole('textbox', { name: 'Nombre público' })

for (const ancho of [360, 1440]) {
  test(
    `a ${ancho} px: la colección retirada, en lugar del interruptor`,
    { tag: ancho > 720 ? '@escritorio' : [] },
    async ({ page, supabase, revisarAccesibilidad }) => {
      supabase.publicar(USUARIO, 'Ana', 'ana-orquideas')
      supabase.retirar(USUARIO, 'El nombre suplanta a otra persona.')
      await page.setViewportSize({ width: ancho, height: 900 })
      await page.goto('/cuenta')
      await expect(
        bloque(page).getByRole('heading', {
          name: 'El equipo de orqui.app retiró tu colección pública',
        }),
      ).toBeVisible()
      await expect(
        bloque(page).getByText('Motivo: El nombre suplanta a otra persona.'),
      ).toBeVisible()
      await expect(bloque(page).getByRole('switch')).toHaveCount(0)
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`colección retirada a ${ancho} px`)
    },
  )

  test(
    `a ${ancho} px: la planta ocultada, en Mi colección y en su ficha`,
    { tag: ancho > 720 ? '@escritorio' : [] },
    async ({ page, supabase, revisarAccesibilidad }) => {
      supabase.publicar(USUARIO, 'Ana', 'ana-orquideas')
      supabase.ocultar(PLANTAS.amabilis, 'La nota tiene un teléfono.')
      await page.setViewportSize({ width: ancho, height: 900 })
      await page.goto('/coleccion')
      const tarjeta = page.getByRole('article', {
        name: 'Phalaenopsis amabilis',
      })
      await expect(tarjeta).toContainText(
        'Oculta de lo público. Motivo: La nota tiene un teléfono.',
      )
      await revisarAccesibilidad(
        `planta ocultada en Mi colección a ${ancho} px`,
      )

      await tarjeta.getByRole('link', { name: 'Phalaenopsis amabilis' }).click()
      const datos = page.getByRole('region', { name: 'Datos de la planta' })
      await expect(datos).toContainText(
        'El equipo de orqui.app ocultó esta planta de tu colección pública',
      )
      await expect(datos).toContainText('Motivo: La nota tiene un teléfono.')
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`planta ocultada en su ficha a ${ancho} px`)

      // En lo público no está.
      await page.goto('/coleccionistas/ana-orquideas')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(
        page.getByRole('link', { name: 'Phalaenopsis amabilis' }),
      ).toHaveCount(0)
    },
  )
}

test(
  'el cambio de nombre pedido: el aviso, una palabra no permitida y volver a publicarla',
  { tag: '@logica' },
  async ({ page, supabase, revisarAccesibilidad }) => {
    supabase.publicar(USUARIO, 'Ana', 'ana-orquideas')
    supabase.pedirCambio(USUARIO, 'name', 'El nombre es ofensivo.')
    await page.goto('/cuenta')
    await expect(
      bloque(page).getByRole('heading', {
        name: 'El equipo de orqui.app te pide cambiar el nombre público',
      }),
    ).toBeVisible()
    await expect(
      bloque(page).getByText('Motivo: El nombre es ofensivo.'),
    ).toBeVisible()
    await expect(nombre(page)).toHaveValue('')
    await expect(
      bloque(page).getByRole('textbox', { name: 'Dirección de tu colección' }),
    ).toHaveValue('ana-orquideas')
    await revisarAccesibilidad('cambio de nombre pedido')

    // Con una palabra de la lista, se dice en el campo y no se guarda.
    await nombre(page).fill('Club Idiota')
    await expect(
      bloque(page).getByText(
        'Ese nombre tiene una palabra que no se permite en orqui.app. Prueba con otro.',
      ),
    ).toBeVisible()
    await bloque(page)
      .getByRole('button', { name: 'Hacer pública mi colección' })
      .click()
    await expect(nombre(page)).toHaveAttribute('aria-invalid', 'true')
    expect(supabase.perfilPublicoDe(USUARIO).public_since).toBeNull()

    await nombre(page).fill('Ana de los Andes')
    await bloque(page)
      .getByRole('button', { name: 'Hacer pública mi colección' })
      .click()
    await expect(
      bloque(page).getByText('Tu colección ya es pública.'),
    ).toBeVisible()
    await expect(
      bloque(page).getByRole('heading', { name: /te pide cambiar/ }),
    ).toHaveCount(0)
    expect(supabase.perfilPublicoDe(USUARIO)).toMatchObject({
      public_name: 'Ana de los Andes',
      public_slug: 'ana-orquideas',
    })
    expect(supabase.moderacionDe(USUARIO).public_rename_field).toBeNull()
  },
)

test(
  'una dirección con una palabra no permitida no se guarda',
  { tag: '@logica' },
  async ({ page, supabase }) => {
    await page.goto('/cuenta')
    await bloque(page)
      .getByRole('switch', { name: 'Mostrar mi colección a cualquiera' })
      .click()
    await nombre(page).fill('Ana')
    await bloque(page)
      .getByRole('textbox', { name: 'Dirección de tu colección' })
      .fill('los-estupidos')
    await expect(
      bloque(page).getByText(
        'Esa dirección tiene una palabra que no se permite en orqui.app. Prueba con otra.',
      ),
    ).toBeVisible()
    await bloque(page)
      .getByRole('button', { name: 'Hacer pública mi colección' })
      .click()
    expect(supabase.perfilPublicoDe(USUARIO).public_since).toBeNull()
  },
)
