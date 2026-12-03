import type { Page } from '@playwright/test'
import { OTRO_USUARIO, USUARIO } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'

// Colección pública desde «Tu cuenta» (#372, parte de #370): activar con un
// nombre y una dirección (con la dirección ocupada antes), cambiar el nombre,
// desactivar con su confirmación y que todo sobreviva a recargar. Lo que se
// guarda llega al Supabase simulado con las reglas de la base (#371): la
// dirección única, la fecha que pone la base y que al desactivar se
// conservan el nombre y la dirección.

async function sinDesplazamientoHorizontal(page: Page) {
  const anchos = await page.evaluate(() => ({
    documento: Math.round(document.documentElement.scrollWidth),
    ventana: Math.round(document.documentElement.clientWidth),
  }))
  expect(anchos.documento).toBeLessThanOrEqual(anchos.ventana)
}

const bloque = (page: Page) =>
  page.getByRole('region', { name: 'Colección pública' })
const interruptor = (page: Page) =>
  bloque(page).getByRole('switch', {
    name: 'Mostrar mi colección a cualquiera',
  })
const nombre = (page: Page) =>
  bloque(page).getByRole('textbox', { name: 'Nombre público' })
const direccion = (page: Page) =>
  bloque(page).getByRole('textbox', { name: 'Dirección de tu colección' })

for (const ancho of [360, 1440]) {
  test(
    `a ${ancho} px: activar, dirección ocupada, cambiar el nombre, desactivar y recargar`,
    { tag: ancho > 720 ? '@escritorio' : [] },
    async ({ page, supabase, revisarAccesibilidad }) => {
      // «ana» ya es de otra persona.
      supabase.publicar(OTRO_USUARIO, 'Ana', 'ana')
      await page.setViewportSize({ width: ancho, height: 900 })
      await page.goto('/cuenta')
      await expect(interruptor(page)).not.toBeChecked()
      await expect(
        bloque(page).getByText('Tu colección es privada: solo la ves tú.'),
      ).toBeVisible()

      // Activar: primero lo que se verá; la dirección sale del nombre.
      await interruptor(page).click()
      await expect(interruptor(page)).toBeChecked()
      await expect(
        bloque(page).getByRole('heading', {
          name: 'Qué podrá ver cualquiera, sin cuenta',
        }),
      ).toBeVisible()
      await nombre(page).fill('Ana')
      await expect(direccion(page)).toHaveValue('ana')
      await expect(
        bloque(page).getByText(
          'Esa dirección ya la usa otra persona. Prueba con otra.',
        ),
      ).toBeVisible()
      await direccion(page).fill('ana-orquideas')
      await expect(
        bloque(page).getByText('La dirección está libre.', { exact: false }),
      ).toBeVisible()
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`activar la colección pública a ${ancho} px`)
      await bloque(page)
        .getByRole('button', { name: 'Hacer pública mi colección' })
        .click()
      await expect(
        bloque(page).getByText('Tu colección ya es pública.'),
      ).toBeVisible()
      expect(supabase.perfilPublicoDe(USUARIO)).toMatchObject({
        public_name: 'Ana',
        public_slug: 'ana-orquideas',
      })
      expect(supabase.perfilPublicoDe(USUARIO).public_since).not.toBeNull()

      // Sobrevive a recargar: el enlace a su página.
      await page.reload()
      await expect(interruptor(page)).toBeChecked()
      await expect(
        bloque(page).getByRole('link', { name: 'Ver mi colección pública' }),
      ).toHaveAttribute('href', '/coleccionistas/ana-orquideas')
      await expect(
        bloque(page).getByText(/\/coleccionistas\/ana-orquideas$/),
      ).toBeVisible()
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`colección pública activa a ${ancho} px`)

      // Cambiar el nombre: la dirección no cambia.
      await bloque(page)
        .getByRole('button', { name: 'Cambiar nombre o dirección' })
        .click()
      await nombre(page).fill('Ana de los Andes')
      await expect(direccion(page)).toHaveValue('ana-orquideas')
      await bloque(page)
        .getByRole('button', { name: 'Guardar cambios' })
        .click()
      await expect(bloque(page).getByText('Cambios guardados.')).toBeVisible()
      await page.reload()
      await bloque(page)
        .getByRole('button', { name: 'Cambiar nombre o dirección' })
        .click()
      await expect(nombre(page)).toHaveValue('Ana de los Andes')
      await bloque(page).getByRole('button', { name: 'Cancelar' }).click()

      // Desactivar: con su confirmación.
      await interruptor(page).click()
      const dialogo = page.getByRole('dialog', {
        name: '¿Dejar de mostrar tu colección?',
      })
      await expect(dialogo).toContainText(
        'Los enlaces a ella y a sus plantas dejarán de funcionar',
      )
      await dialogo.getByRole('button', { name: 'Dejar de mostrarla' }).click()
      await expect(dialogo).toBeHidden()
      await expect(
        bloque(page).getByText('Tu colección vuelve a ser privada.'),
      ).toBeVisible()
      await expect(interruptor(page)).not.toBeChecked()
      expect(supabase.perfilPublicoDe(USUARIO)).toEqual({
        public_name: 'Ana de los Andes',
        public_slug: 'ana-orquideas',
        public_since: null,
      })

      await page.reload()
      await expect(interruptor(page)).not.toBeChecked()
      await expect(
        bloque(page).getByText('Tu colección es privada: solo la ves tú.'),
      ).toBeVisible()
    },
  )
}

test(
  'una dirección reservada o que no vale se explica y no se guarda',
  { tag: '@logica' },
  async ({ page, supabase }) => {
    await page.goto('/cuenta')
    await interruptor(page).click()
    await nombre(page).fill('Coleccionistas')
    await expect(direccion(page)).toHaveValue('coleccionistas')
    await expect(
      bloque(page).getByText('Esa dirección está reservada. Prueba con otra.'),
    ).toBeVisible()
    await direccion(page).fill('Mis Orquídeas')
    await expect(bloque(page).getByText(/^Esa dirección no vale/)).toBeVisible()
    await bloque(page)
      .getByRole('button', { name: 'Hacer pública mi colección' })
      .click()
    await expect(direccion(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(nombre(page)).toHaveValue('Coleccionistas')
    expect(supabase.perfilPublicoDe(USUARIO).public_since).toBeNull()
  },
)
