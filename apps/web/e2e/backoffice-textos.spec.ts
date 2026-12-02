import type { Page } from '@playwright/test'
import { ADMIN } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'

// Detalle del género y características de la especie en el backoffice (#355,
// parte de #353): se escriben con su contador, un texto de más de 240
// caracteres se explica junto al campo sin enviar nada, y se guardan, se
// muestran y se borran. Corre en escritorio y en el perfil de celular.

test.use({ sesion: { usuario: ADMIN, rol: 'catalog_admin' } })

async function abrir(page: Page, busqueda = '') {
  await page.goto(`/administracion/catalogo${busqueda}`)
  await expect(
    page
      .getByRole('table', {
        name: /Especies del catálogo|Géneros del catálogo/,
      })
      .getByRole('rowheader')
      .first(),
  ).toBeVisible()
}

/** El resultado se anuncia una sola vez en la región de estado. */
async function anunciado(page: Page, texto: string) {
  await expect(page.getByRole('status').filter({ hasText: texto })).toHaveCount(
    1,
  )
}

test('género: escribe el detalle con su contador, lo guarda y lo borra', async ({
  page,
  revisarAccesibilidad,
}) => {
  await abrir(page, '?pestana=generos')
  await page.getByRole('button', { name: 'Editar el género Vanda' }).click()
  const panel = page.getByRole('region', { name: 'Género Vanda' })
  const detalle = panel.getByRole('textbox', { name: 'Detalle' })
  await expect(detalle).toHaveValue('')
  await expect(detalle).toHaveAccessibleDescription(/0 de 240 caracteres$/)

  await detalle.fill('Epífitas de raíces aéreas gruesas.')
  await expect(detalle).toHaveAccessibleDescription(/34 de 240 caracteres$/)
  await revisarAccesibilidad('backoffice: detalle del género')
  await panel.getByRole('button', { name: 'Guardar el género' }).click()
  await anunciado(page, 'Se guardó el detalle de «Vanda».')
  // El panel vuelve a leer el género: el texto guardado sigue en el campo.
  await expect(panel.getByRole('textbox', { name: 'Detalle' })).toHaveValue(
    'Epífitas de raíces aéreas gruesas.',
  )

  await panel.getByRole('textbox', { name: 'Detalle' }).fill('')
  await panel.getByRole('button', { name: 'Guardar el género' }).click()
  await anunciado(page, 'Se quitó el detalle de «Vanda».')
  await expect(panel.getByRole('textbox', { name: 'Detalle' })).toHaveValue('')
})

test('especie: las características tienen tope de 240 y se ven en el detalle', async ({
  page,
}) => {
  await abrir(page)
  await page.getByRole('link', { name: 'Vanda coerulea' }).click()
  const panel = page.getByRole('region', { name: 'Detalle de Vanda coerulea' })
  await expect(panel.getByText('Sin características')).toBeVisible()
  await panel.getByRole('button', { name: 'Editar la especie' }).click()
  const campo = panel.getByRole('textbox', { name: 'Características' })

  // Más de 240 caracteres: el error junto al campo, con el foco, sin enviar.
  await campo.fill('a'.repeat(241))
  await expect(campo).toHaveAccessibleDescription(/241 de 240 caracteres$/)
  await panel.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(campo).toHaveAttribute('aria-invalid', 'true')
  await expect(campo).toHaveAccessibleDescription(
    /^Las características pueden tener hasta 240 caracteres; ahora tienen 241\./,
  )
  await expect(campo).toBeFocused()

  const texto = 'Flores de azul lavanda con un dibujo de red más oscuro.'
  await campo.fill(texto)
  await panel.getByRole('button', { name: 'Guardar cambios' }).click()
  await anunciado(page, 'Se guardaron las características de «Vanda coerulea».')
  await expect(panel.getByText(texto)).toBeVisible()
})
