import type { Page } from '@playwright/test'
import { ESPECIES, PLANTAS, USUARIO } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'

// Bloque «Color de la flor» del registro y la edición (#363): la cuadrícula
// del color principal (radios ocultos dentro de su tarjeta), los detalles
// opcionales (tres listas y un texto) y «Así se verá». Todo dentro de «Más
// detalles», cerrada en el registro vacío. Bicolor ya no se ofrece, pero una
// planta que lo tiene lo ve elegido y lo conserva.

const principal = (page: Page) =>
  page.getByRole('radiogroup', { name: 'Color principal' })
const resumen = (page: Page) =>
  page.locator('p').filter({ hasText: 'Así se verá:' })
const masDetalles = (page: Page) =>
  page.getByRole('button', { name: /^Más detalles/ })
const opcionales = (page: Page) =>
  page.getByRole('button', { name: 'Detalles opcionales' })

/**
 * Elige un color de la cuadrícula pulsando su tarjeta (el radio va oculto,
 * como en el diálogo de la bitácora). El clic lleva la tarjeta a la vista.
 */
async function elegirColor(page: Page, nombre: string) {
  await principal(page).getByText(nombre, { exact: true }).click()
  await expect(
    principal(page).getByRole('radio', { name: nombre }),
  ).toBeChecked()
}

/** Sin desplazamiento horizontal (medidas redondeadas). */
async function sinDesplazamientoHorizontal(page: Page) {
  const { ancho, visible } = await page.evaluate(() => ({
    ancho: Math.round(document.documentElement.scrollWidth),
    visible: Math.round(document.documentElement.clientWidth),
  }))
  expect(ancho).toBeLessThanOrEqual(visible)
}

test('registrar una orquídea con el color de la flor y sus detalles', async ({
  page,
  supabase,
  revisarAccesibilidad,
}, testInfo) => {
  await page.goto('/coleccion/nueva')
  await page.getByRole('combobox', { name: 'Nombre' }).fill('Cattleya max')
  await page.getByRole('option', { name: /^Cattleya maxima/ }).click()
  await expect(page.getByText('Coincidencia en el catálogo')).toBeVisible()

  await masDetalles(page).click()
  await expect(masDetalles(page)).toHaveAttribute('aria-expanded', 'true')
  // «Sin definir» y los once colores; sin bicolor.
  await expect(principal(page).getByRole('radio')).toHaveCount(12)
  await expect(
    principal(page).getByRole('radio', { name: 'Sin definir' }),
  ).toBeChecked()
  await expect(
    principal(page).getByRole('radio', { name: 'Bicolor' }),
  ).toHaveCount(0)
  // Sin ningún valor no hay resumen; los detalles, cerrados.
  await expect(resumen(page)).toHaveCount(0)
  await expect(opcionales(page)).toHaveAttribute('aria-expanded', 'false')

  if (testInfo.project.name === 'celular') {
    // En el celular, dos columnas: «Sin definir» y «Blanco» en una fila,
    // «Crema» en la siguiente.
    const caja = async (nombre: string) => {
      const box = await principal(page)
        .locator('label')
        .filter({ hasText: nombre })
        .boundingBox()
      return { x: Math.round(box?.x ?? -1), y: Math.round(box?.y ?? -1) }
    }
    const [sinDefinir, blanco, crema] = await Promise.all([
      caja('Sin definir'),
      caja('Blanco'),
      caja('Crema'),
    ])
    expect(blanco.y).toBe(sinDefinir.y)
    expect(crema.y).toBeGreaterThan(sinDefinir.y)
    expect(crema.x).toBe(sinDefinir.x)
  }

  await elegirColor(page, 'Amarillo')
  await expect(resumen(page)).toHaveText('Así se verá: Amarillo')

  await opcionales(page).click()
  await expect(opcionales(page)).toHaveAttribute('aria-expanded', 'true')
  await page
    .getByRole('combobox', { name: 'Color secundario' })
    .selectOption({ label: 'Naranja' })
  await page
    .getByRole('combobox', { name: 'Color del labelo' })
    .selectOption({ label: 'Púrpura' })
  await page
    .getByRole('combobox', { name: 'Patrón' })
    .selectOption({ label: 'Manchado' })
  await page
    .getByRole('textbox', { name: 'Detalle de color' })
    .fill('  Manchas   marrón rojizas ')
  await expect(resumen(page)).toHaveText(
    'Así se verá: Amarillo con naranja, labelo púrpura, manchado. Manchas marrón rojizas',
  )
  await sinDesplazamientoHorizontal(page)
  await revisarAccesibilidad('registro con el color de la flor')

  await page.getByRole('button', { name: 'Registrar orquídea' }).click()
  await expect(page).toHaveURL(/\/coleccion$/)
  const nueva = supabase
    .plantasDe(USUARIO)
    .find(
      (p) =>
        p.species_id === ESPECIES.cattleyaMaxima && p.flower_color === 'yellow',
    )
  expect(nueva).toMatchObject({
    flower_color: 'yellow',
    flower_secondary_color: 'orange',
    flower_lip_color: 'purple',
    flower_pattern: 'spotted',
    flower_color_detail: 'Manchas marrón rojizas',
  })
})

test('el bloque del color se usa entero con el teclado', async ({ page }) => {
  await page.goto('/coleccion/nueva')
  await masDetalles(page).click()
  const sinDefinir = principal(page).getByRole('radio', { name: 'Sin definir' })
  await sinDefinir.focus()
  await expect(sinDefinir).toBeFocused()
  // Las flechas eligen dentro del grupo.
  await page.keyboard.press('ArrowRight')
  const blanco = principal(page).getByRole('radio', { name: 'Blanco' })
  await expect(blanco).toBeChecked()
  await expect(blanco).toBeFocused()
  await expect(resumen(page)).toHaveText('Así se verá: Blanco')
  // Un tabulador sale de la cuadrícula a «Detalles opcionales».
  await page.keyboard.press('Tab')
  await expect(opcionales(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(opcionales(page)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('combobox', { name: 'Color secundario' }),
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('combobox', { name: 'Color del labelo' }),
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('combobox', { name: 'Patrón' })).toBeFocused()
  await page.keyboard.press('Tab')
  const detalle = page.getByRole('textbox', { name: 'Detalle de color' })
  await expect(detalle).toBeFocused()
  await page.keyboard.type('Borde rosado')
  await expect(resumen(page)).toHaveText('Así se verá: Blanco. Borde rosado')
})

test('editar el color: bicolor se ve elegido y se conserva; luego se cambia y se quita', async ({
  page,
  supabase,
  revisarAccesibilidad,
}) => {
  const planta = supabase.datos.plantas.find((p) => p.id === PLANTAS.amabilis)
  if (!planta) throw new Error('falta la planta de prueba')
  planta.flower_color = 'bicolor'
  planta.flower_pattern = 'striped'

  await page.goto(`/coleccion/${PLANTAS.amabilis}/editar`)
  await expect(
    page.getByRole('heading', { name: 'Editar planta', level: 1 }),
  ).toBeVisible()
  // «Más detalles» y los detalles opcionales, abiertos: hay valores.
  await expect(masDetalles(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(
    principal(page).getByRole('radio', { name: 'Bicolor' }),
  ).toBeChecked()
  await expect(opcionales(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('combobox', { name: 'Patrón' })).toHaveValue(
    'striped',
  )
  await expect(resumen(page)).toHaveText('Así se verá: Bicolor, rayado')
  await sinDesplazamientoHorizontal(page)
  await revisarAccesibilidad('edición con el color de la flor')

  // Sin tocar el color, guardar otro cambio lo conserva.
  await page.getByRole('textbox', { name: 'Apodo' }).fill('La de dos tonos')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page).toHaveURL(new RegExp(`/coleccion/${PLANTAS.amabilis}$`))
  expect(
    supabase.plantasDe(USUARIO).find((p) => p.id === PLANTAS.amabilis),
  ).toMatchObject({
    nickname: 'La de dos tonos',
    flower_color: 'bicolor',
    flower_pattern: 'striped',
  })

  // Cambiar el principal y quitar el patrón.
  await page.goto(`/coleccion/${PLANTAS.amabilis}/editar`)
  await expect(
    principal(page).getByRole('radio', { name: 'Bicolor' }),
  ).toBeChecked()
  await elegirColor(page, 'Rojo')
  await page
    .getByRole('combobox', { name: 'Patrón' })
    .selectOption({ label: 'Sin definir' })
  await expect(resumen(page)).toHaveText('Así se verá: Rojo')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page).toHaveURL(new RegExp(`/coleccion/${PLANTAS.amabilis}$`))
  expect(
    supabase.plantasDe(USUARIO).find((p) => p.id === PLANTAS.amabilis),
  ).toMatchObject({
    flower_color: 'red',
    flower_pattern: null,
  })

  // Y volver a «Sin definir».
  await page.goto(`/coleccion/${PLANTAS.amabilis}/editar`)
  await elegirColor(page, 'Sin definir')
  await expect(resumen(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page).toHaveURL(new RegExp(`/coleccion/${PLANTAS.amabilis}$`))
  expect(
    supabase.plantasDe(USUARIO).find((p) => p.id === PLANTAS.amabilis),
  ).toMatchObject({ flower_color: null })
})
