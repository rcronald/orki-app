import type { Page } from '@playwright/test'
import { ADMIN, OTRO_USUARIO, PLANTAS } from './soporte/datos.ts'
import { expect, test } from './soporte/fixtures.ts'

// Moderación de las colecciones públicas en el backoffice (#378, parte de
// #376), con el rol catalog_admin: el listado con su búsqueda y su filtro, el
// detalle de una colección, retirarla y liberarla, ocultar una planta y
// volver a mostrarla, pedir un cambio de nombre, el historial con «Cargar
// más» y la lista de palabras. Cada acción pide un motivo y llega al
// Supabase simulado con las reglas de la base (#377).

test.use({ sesion: { usuario: ADMIN, rol: 'catalog_admin' } })

async function sinDesplazamientoHorizontal(page: Page) {
  const anchos = await page.evaluate(() => ({
    documento: Math.round(document.documentElement.scrollWidth),
    ventana: Math.round(document.documentElement.clientWidth),
  }))
  expect(anchos.documento).toBeLessThanOrEqual(anchos.ventana)
}

/**
 * El resultado de una acción: se anuncia en la región de estado y se ve una
 * copia junto a la acción (con aria-hidden).
 */
async function resultado(page: Page, texto: string) {
  await expect(page.getByRole('status').filter({ hasText: texto })).toHaveText(
    texto,
  )
  await expect(
    page.locator('p[aria-hidden="true"]').filter({ hasText: texto }),
  ).toBeVisible()
}

/** Confirma el diálogo abierto con `motivo`. */
async function confirmar(
  page: Page,
  titulo: string,
  boton: string,
  motivo: string,
) {
  const dialogo = page.getByRole('alertdialog', { name: titulo })
  await dialogo
    .getByRole('textbox', { name: 'Motivo (obligatorio)' })
    .fill(motivo)
  await dialogo.getByRole('button', { name: boton }).click()
  await expect(dialogo).toBeHidden()
}

for (const ancho of [360, 1440]) {
  test(
    `a ${ancho} px: buscar, retirar, liberar y ocultar una planta`,
    { tag: ancho > 720 ? '@escritorio' : [] },
    async ({ page, supabase, revisarAccesibilidad }) => {
      supabase.publicar(OTRO_USUARIO, 'Ana Orquídeas', 'ana-orquideas')
      await page.setViewportSize({ width: ancho, height: 900 })

      // Desde el menú de la cuenta y las secciones de la administración.
      await page.goto('/administracion/catalogo')
      await page
        .getByRole('navigation', { name: 'Administración' })
        .getByRole('link', { name: 'Colecciones públicas' })
        .click()
      await expect(
        page.getByRole('heading', { name: 'Colecciones públicas', level: 1 }),
      ).toBeVisible()
      await expect(page.getByText('1 colección. Página 1 de 1.')).toBeVisible()
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`moderación: listado a ${ancho} px`)

      await page
        .getByRole('searchbox', { name: 'Buscar colecciones' })
        .fill('orquideas')
      await expect(page).toHaveURL(/q=orquideas/)
      await page.getByRole('link', { name: 'Ana Orquídeas' }).click()
      await expect(
        page.getByRole('heading', {
          name: 'Colección «Ana Orquídeas»',
          level: 1,
        }),
      ).toBeVisible()
      const plantas = page.getByRole('list', { name: 'Plantas' })
      await expect(plantas.getByRole('listitem')).toHaveCount(2)
      await sinDesplazamientoHorizontal(page)
      await revisarAccesibilidad(`moderación: detalle a ${ancho} px`)

      // Retirar: sin motivo no se puede.
      await page.getByRole('button', { name: 'Retirar la colección' }).click()
      const retirar = page.getByRole('alertdialog', {
        name: 'Retirar la colección «Ana Orquídeas»',
      })
      await retirar
        .getByRole('button', { name: 'Retirar la colección' })
        .click()
      await expect(retirar.getByText('Escribe el motivo.')).toBeVisible()
      await revisarAccesibilidad(`moderación: retirar a ${ancho} px`)
      await confirmar(
        page,
        'Retirar la colección «Ana Orquídeas»',
        'Retirar la colección',
        'El nombre suplanta a otra persona.',
      )
      await resultado(
        page,
        'Se retiró la colección «Ana Orquídeas»: ya no se ve en público y su dueño no puede volver a activarla.',
      )
      expect(supabase.perfilPublicoDe(OTRO_USUARIO).public_since).toBeNull()
      expect(supabase.moderacionDe(OTRO_USUARIO)).toMatchObject({
        public_blocked_reason: 'El nombre suplanta a otra persona.',
      })
      await expect(
        page.getByRole('definition').filter({ hasText: /Motivo: El nombre/ }),
      ).toBeVisible()

      // Liberar.
      await page.getByRole('button', { name: 'Liberar la colección' }).click()
      await confirmar(
        page,
        'Liberar la colección «Ana Orquídeas»',
        'Liberar la colección',
        'Revisado con el dueño.',
      )
      await resultado(
        page,
        'Se liberó la colección «Ana Orquídeas»: su dueño puede volver a activarla.',
      )
      expect(supabase.moderacionDe(OTRO_USUARIO).public_blocked_at).toBeNull()

      // Ocultar una planta y volver a mostrarla.
      const planta = plantas.getByRole('listitem').first()
      await planta
        .getByRole('button', { name: /^Ocultar de lo público/ })
        .click()
      await confirmar(
        page,
        'Ocultar «vanda sansai blue» (VAN-002) de lo público',
        'Ocultar la planta',
        'La nota tiene datos personales.',
      )
      await expect(
        planta.getByText(
          /Oculta de lo público desde .*\. Motivo: La nota tiene datos personales\./,
        ),
      ).toBeVisible()
      expect(
        supabase.datos.plantas.find((p) => p.id === PLANTAS.propuestaAjena2)
          ?.public_hidden_reason,
      ).toBe('La nota tiene datos personales.')
      await planta.getByRole('button', { name: /^Volver a mostrar/ }).click()
      await confirmar(
        page,
        'Volver a mostrar «vanda sansai blue» (VAN-002)',
        'Volver a mostrar',
        'Ya la corrigió.',
      )
      await expect(planta.getByText(/Oculta de lo público/)).toBeHidden()

      // El historial de la colección, de lo más reciente a lo más antiguo.
      const historial = page.getByRole('list', {
        name: 'Acciones de moderación',
      })
      await expect(historial.getByRole('listitem')).toHaveCount(4)
      await expect(historial.getByRole('listitem').first()).toContainText(
        'Planta vuelta a mostrar',
      )

      // Volver conserva la búsqueda.
      await page.getByRole('link', { name: 'Volver a las colecciones' }).click()
      await expect(
        page.getByRole('searchbox', { name: 'Buscar colecciones' }),
      ).toHaveValue('orquideas')
    },
  )
}

test(
  'pedir un cambio de nombre y el historial con «Cargar más»',
  { tag: '@logica' },
  async ({ page, supabase }) => {
    supabase.publicar(OTRO_USUARIO, 'Ana Orquídeas', 'ana-orquideas')
    await page.goto(`/administracion/colecciones?coleccion=${OTRO_USUARIO}`)
    await page
      .getByRole('button', { name: 'Pedir cambio de nombre o dirección' })
      .click()
    const dialogo = page.getByRole('alertdialog', {
      name: 'Pedir un cambio a «Ana Orquídeas»',
    })
    await dialogo
      .getByRole('textbox', { name: 'Motivo (obligatorio)' })
      .fill('El nombre es ofensivo.')
    await dialogo.getByRole('button', { name: 'Pedir el cambio' }).click()
    await expect(
      dialogo.getByText(
        'Elige qué tiene que cambiar: el nombre, la dirección o los dos.',
      ),
    ).toBeVisible()
    await dialogo.getByRole('radio', { name: 'El nombre público' }).check()
    await dialogo.getByRole('button', { name: 'Pedir el cambio' }).click()
    await expect(dialogo).toBeHidden()
    await expect(
      page.getByRole('heading', { name: 'Colección sin nombre', level: 1 }),
    ).toBeVisible()
    expect(supabase.moderacionDe(OTRO_USUARIO)).toMatchObject({
      public_rename_field: 'name',
      public_rename_reason: 'El nombre es ofensivo.',
    })
    expect(supabase.perfilPublicoDe(OTRO_USUARIO)).toMatchObject({
      public_name: null,
      public_slug: 'ana-orquideas',
      public_since: null,
    })

    // 55 acciones: la primera página trae 50 y «Cargar más», el resto.
    for (let i = 0; i < 54; i++) {
      supabase.registroDeModeracion.push({
        ...supabase.registroDeModeracion[0],
        entry_id: supabase.registroDeModeracion.length + 1,
        reason: `Motivo ${i + 1}`,
      })
    }
    await page
      .getByRole('navigation', { name: 'Administración' })
      .getByRole('link', { name: 'Historial de moderación' })
      .click()
    const historial = page.getByRole('list', { name: 'Acciones de moderación' })
    await expect(historial.getByRole('listitem')).toHaveCount(50)
    await page.getByRole('button', { name: /^Cargar más/ }).click()
    await expect(historial.getByRole('listitem')).toHaveCount(55)
    await expect(historial.getByRole('listitem').nth(50)).toBeFocused()
    await expect(page.getByRole('button', { name: /^Cargar más/ })).toBeHidden()
  },
)

test('la lista de palabras: añadir, repetida y quitar', async ({
  page,
  supabase,
  revisarAccesibilidad,
}) => {
  await page.goto('/administracion/colecciones/palabras')
  await expect(page.getByText('2 palabras en la lista.')).toBeVisible()
  await revisarAccesibilidad('moderación: palabras')

  await page.getByRole('button', { name: 'Añadir una palabra' }).click()
  const alta = page.getByRole('alertdialog', {
    name: 'Añadir una palabra a la lista',
  })
  await alta.getByRole('textbox', { name: 'Palabra' }).fill('Idiota')
  await alta
    .getByRole('textbox', { name: 'Motivo (obligatorio)' })
    .fill('Insulto.')
  await alta.getByRole('button', { name: 'Añadir la palabra' }).click()
  await expect(alta.getByText('Esa palabra ya está en la lista.')).toBeVisible()
  await revisarAccesibilidad('moderación: añadir una palabra')
  await alta.getByRole('textbox', { name: 'Palabra' }).fill('Tarado')
  await alta.getByRole('radio', { name: /^En cualquier parte/ }).check()
  await alta.getByRole('button', { name: 'Añadir la palabra' }).click()
  await expect(alta).toBeHidden()
  await resultado(page, 'Se añadió «Tarado» a la lista (en cualquier parte).')
  expect(supabase.palabras.find((p) => p.word === 'tarado')).toMatchObject({
    whole_word: false,
    created_by: ADMIN,
  })

  await page.getByRole('searchbox', { name: 'Filtrar la lista' }).fill('est')
  await expect(page.getByText('1 de 3 palabras.')).toBeVisible()
  await page.getByRole('button', { name: 'Quitar «estupido»' }).click()
  await confirmar(
    page,
    'Quitar «estupido» de la lista',
    'Quitar la palabra',
    'Demasiado amplia.',
  )
  await resultado(page, 'Se quitó «estupido» de la lista.')
  expect(supabase.palabras.map((p) => p.word)).toEqual(['idiota', 'tarado'])
  expect(supabase.registroDeModeracion.map((r) => r.action)).toEqual([
    'add_blocked_word',
    'remove_blocked_word',
  ])
})

test.describe('sin el rol de administrador', () => {
  test.use({ sesion: { usuario: OTRO_USUARIO } })

  test('no hay moderación', { tag: '@logica' }, async ({ page }) => {
    await page.goto('/administracion/colecciones')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /no tienes acceso/i,
    )
  })
})
