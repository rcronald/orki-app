import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../test/axe.ts'
import {
  PublicCollectionError,
  type PublicProfile,
} from './public-collection.ts'
import {
  memoryPublicCollection,
  type MemoryPublicCollection,
} from './public-collection-memory.ts'
import { PublicCollectionPanel } from './PublicCollectionPanel.tsx'

const USER = 'user_prueba'

const PUBLIC: PublicProfile = {
  name: 'Ana López',
  slug: 'ana-lopez',
  since: '2026-12-01T15:00:00.000Z',
}

beforeEach(() => {
  document.documentElement.lang = 'es'
  document.title = 'Tu cuenta · orqui.app'
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})

function renderPanel(store: MemoryPublicCollection = memoryPublicCollection()) {
  render(
    <MemoryRouter>
      <main>
        <PublicCollectionPanel
          userId={USER}
          services={store}
          checkDelayMs={0}
        />
      </main>
    </MemoryRouter>,
  )
  return store
}

const toggle = () =>
  screen.findByRole('switch', { name: 'Mostrar mi colección a cualquiera' })
const nameField = () => screen.getByRole('textbox', { name: 'Nombre público' })
const slugField = () =>
  screen.getByRole('textbox', { name: 'Dirección de tu colección' })

describe('PublicCollectionPanel', () => {
  it('privada: el interruptor apagado y lo dice; al encenderlo explica qué se verá y sugiere la dirección', async () => {
    const user = userEvent.setup()
    renderPanel()
    const control = await toggle()
    expect(control).not.toBeChecked()
    expect(control).toHaveAccessibleDescription(
      'Tu colección es privada: solo la ves tú.',
    )
    expect(screen.queryByRole('textbox')).toBeNull()

    await user.click(control)
    expect(control).toBeChecked()
    const disclosure = screen.getByRole('heading', {
      name: 'Qué podrá ver cualquiera, sin cuenta',
    }).parentElement
    expect(disclosure).toHaveTextContent(
      'todas sus fotos (con su fecha, su nota y si estaba en flor), notas, ubicación, origen y bitácora',
    )
    expect(disclosure).toHaveTextContent('No se muestran tu correo')

    await user.type(nameField(), 'Ana María López')
    expect(slugField()).toHaveValue('ana-maria-lopez')
    await waitFor(() =>
      expect(slugField()).toHaveAccessibleDescription(
        /La dirección está libre\. Tu enlace: orqui\.app\/coleccionistas\/ana-maria-lopez/,
      ),
    )
    await expectNoAxeViolations()
  })

  it('activa la colección: el enlace a su página, «Copiar enlace» y el interruptor encendido', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const store = renderPanel()
    await user.click(await toggle())
    await user.type(nameField(), 'Ana López')
    await user.click(
      screen.getByRole('button', { name: 'Hacer pública mi colección' }),
    )

    expect(
      await screen.findByText('Tu colección ya es pública.'),
    ).toHaveAttribute('role', 'status')
    expect(store.profile).toEqual({
      name: 'Ana López',
      slug: 'ana-lopez',
      since: '2026-12-03T15:00:00.000Z',
    })
    expect(await toggle()).toBeChecked()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Ver mi colección pública' }),
    ).toHaveAttribute('href', '/coleccionistas/ana-lopez')
    expect(
      screen.getByText('http://localhost:3000/coleccionistas/ana-lopez'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copiar enlace' }))
    expect(writeText).toHaveBeenCalledWith(
      'http://localhost:3000/coleccionistas/ana-lopez',
    )
    expect(await screen.findByText('Enlace copiado.')).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('una dirección ocupada o reservada se avisa antes de guardar y no se envía', async () => {
    const user = userEvent.setup()
    const store = renderPanel(memoryPublicCollection({ taken: ['ana'] }))
    await user.click(await toggle())
    await user.type(nameField(), 'Ana')
    expect(slugField()).toHaveValue('ana')
    expect(
      await screen.findByText(
        'Esa dirección ya la usa otra persona. Prueba con otra.',
      ),
    ).toBeInTheDocument()
    expect(slugField()).toHaveAttribute('aria-invalid', 'true')
    await user.click(
      screen.getByRole('button', { name: 'Hacer pública mi colección' }),
    )
    expect(store.calls).not.toContain('save')

    await user.clear(slugField())
    await user.type(slugField(), 'admin')
    expect(
      await screen.findByText('Esa dirección está reservada. Prueba con otra.'),
    ).toBeInTheDocument()

    await user.clear(slugField())
    await user.type(slugField(), 'Mi Colección')
    expect(screen.getByText(/^Esa dirección no vale/)).toBeInTheDocument()
  })

  it('si otra persona se la queda justo antes, lo dice en el campo y no pierde lo escrito', async () => {
    const user = userEvent.setup()
    const store = renderPanel()
    await user.click(await toggle())
    await user.type(nameField(), 'Ana López')
    await waitFor(() =>
      expect(slugField()).toHaveAccessibleDescription(/libre/),
    )
    store.taken.add('ana-lopez')
    await user.click(
      screen.getByRole('button', { name: 'Hacer pública mi colección' }),
    )
    expect(
      await screen.findByText(
        'Esa dirección ya la usa otra persona. Prueba con otra.',
      ),
    ).toBeInTheDocument()
    expect(nameField()).toHaveValue('Ana López')
    expect(slugField()).toHaveValue('ana-lopez')
    expect(store.profile.since).toBeNull()
  })

  it('sin conexión al guardar: lo explica y conserva lo escrito', async () => {
    const user = userEvent.setup()
    const store = renderPanel()
    await user.click(await toggle())
    await user.type(nameField(), 'Ana López')
    store.failNext('save', new PublicCollectionError('offline'))
    await user.click(
      screen.getByRole('button', { name: 'Hacer pública mi colección' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sin conexión: no se guardó nada. Lo que escribiste sigue aquí.',
    )
    expect(nameField()).toHaveValue('Ana López')
    expect(await toggle()).toBeChecked()
  })

  it('un nombre que no vale se marca al enviar', async () => {
    const user = userEvent.setup()
    const store = renderPanel()
    await user.click(await toggle())
    await user.type(nameField(), '!')
    await user.click(
      screen.getByRole('button', { name: 'Hacer pública mi colección' }),
    )
    expect(nameField()).toHaveAccessibleDescription(
      /Escribe un nombre de 2 a 40 caracteres/,
    )
    expect(store.calls).not.toContain('save')
  })

  it('cancelar apaga el interruptor sin guardar nada', async () => {
    const user = userEvent.setup()
    const store = renderPanel()
    const control = await toggle()
    await user.click(control)
    await user.type(nameField(), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(control).not.toBeChecked()
    expect(control).toHaveFocus()
    expect(store.calls).not.toContain('save')
  })

  it('con la colección pública, cambia el nombre y avisa si cambia la dirección', async () => {
    const user = userEvent.setup()
    const store = renderPanel(memoryPublicCollection({ profile: PUBLIC }))
    expect(await toggle()).toBeChecked()
    expect(
      screen.getByText(
        /Tu colección es pública desde el 1 de diciembre de 2026/,
      ),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Cambiar nombre o dirección' }),
    )
    expect(nameField()).toHaveValue('Ana López')
    expect(slugField()).toHaveValue('ana-lopez')
    await waitFor(() =>
      expect(slugField()).toHaveAccessibleDescription(/Es tu dirección/),
    )

    // Cambiar el nombre no cambia una dirección ya elegida.
    await user.clear(nameField())
    await user.type(nameField(), 'Ana L.')
    expect(slugField()).toHaveValue('ana-lopez')
    await user.clear(slugField())
    await user.type(slugField(), 'ana-l')
    expect(slugField()).toHaveAccessibleDescription(
      /el enlace anterior dejará de funcionar/,
    )
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
    expect(store.profile).toEqual({
      name: 'Ana L.',
      slug: 'ana-l',
      since: PUBLIC.since,
    })
    expect(
      screen.getByRole('link', { name: 'Ver mi colección pública' }),
    ).toHaveAttribute('href', '/coleccionistas/ana-l')
  })

  it('desactivar pide confirmación, explica que los enlaces dejan de funcionar y conserva nombre y dirección', async () => {
    const user = userEvent.setup()
    const store = renderPanel(memoryPublicCollection({ profile: PUBLIC }))
    const control = await toggle()

    await user.click(control)
    let dialog = screen.getByRole('dialog', {
      name: '¿Dejar de mostrar tu colección?',
    })
    expect(dialog).toHaveAccessibleDescription(
      /Los enlaces a ella y a sus plantas dejarán de funcionar/,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(control).toBeChecked()
    expect(control).toHaveFocus()
    expect(store.calls).not.toContain('unpublish')

    await user.click(control)
    dialog = screen.getByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Dejar de mostrarla' }),
    )
    expect(
      await screen.findByText('Tu colección vuelve a ser privada.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(control).not.toBeChecked()
    expect(store.profile).toEqual({ ...PUBLIC, since: null })

    // Volver a activarla trae el nombre y la dirección de antes.
    await user.click(control)
    expect(nameField()).toHaveValue('Ana López')
    expect(slugField()).toHaveValue('ana-lopez')
  })

  it('si desactivar falla, lo dice dentro de la confirmación y sigue pública', async () => {
    const user = userEvent.setup()
    const store = renderPanel(memoryPublicCollection({ profile: PUBLIC }))
    store.failNext('unpublish', new PublicCollectionError('failed'))
    await user.click(await toggle())
    const dialog = screen.getByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Dejar de mostrarla' }),
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Hubo un fallo al guardar',
    )
    expect(store.profile.since).toBe(PUBLIC.since)
  })

  it('si no se puede leer, lo dice y se puede reintentar', async () => {
    const user = userEvent.setup()
    const store = memoryPublicCollection()
    store.failNext('load', new PublicCollectionError('failed'))
    renderPanel(store)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo cargar si tu colección es pública.',
    )
    await user.click(
      screen.getByRole('button', { name: 'Volver a intentarlo' }),
    )
    expect(await toggle()).not.toBeChecked()
  })

  it('sin conexión no lee nada y lo explica', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const store = renderPanel()
    expect(
      screen.getByText(
        'Sin conexión: para ver o cambiar tu colección pública hace falta conexión.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(store.calls).toEqual([])
    await expectNoAxeViolations()
  })

  describe('moderación (#379)', () => {
    it('retirada: el aviso con el motivo en lugar del interruptor', async () => {
      renderPanel(
        memoryPublicCollection({
          profile: {
            ...PUBLIC,
            since: null,
            retiredReason: 'El nombre suplanta a otra persona.',
          },
        }),
      )
      expect(
        await screen.findByRole('heading', {
          name: 'El equipo de orqui.app retiró tu colección pública',
        }),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Motivo: El nombre suplanta a otra persona.'),
      ).toBeInTheDocument()
      expect(screen.queryByRole('switch')).toBeNull()
      expect(screen.queryByRole('textbox')).toBeNull()
      expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute(
        'href',
        '/privacidad',
      )
      await expectNoAxeViolations()
    })

    it('cambio pedido: el aviso y el formulario abierto; al publicar, se va', async () => {
      const user = userEvent.setup()
      const store = renderPanel(
        memoryPublicCollection({
          profile: {
            name: null,
            slug: 'ana-lopez',
            since: null,
            renameRequest: { field: 'name', reason: 'Nombre ofensivo.' },
          },
        }),
      )
      expect(
        await screen.findByRole('heading', {
          name: 'El equipo de orqui.app te pide cambiar el nombre público',
        }),
      ).toBeInTheDocument()
      expect(screen.getByText('Motivo: Nombre ofensivo.')).toBeInTheDocument()
      expect(nameField()).toHaveValue('')
      expect(slugField()).toHaveValue('ana-lopez')
      await expectNoAxeViolations()

      await user.type(nameField(), 'Ana')
      await user.click(
        screen.getByRole('button', { name: 'Hacer pública mi colección' }),
      )
      expect(
        await screen.findByText('Tu colección ya es pública.'),
      ).toBeInTheDocument()
      expect(store.profile.renameRequest).toBeUndefined()
      expect(
        screen.queryByRole('heading', { name: /te pide cambiar/ }),
      ).toBeNull()
    })

    it('un nombre o una dirección con una palabra no permitida, mientras se escribe', async () => {
      const user = userEvent.setup()
      const store = renderPanel(
        memoryPublicCollection({ blockedWords: ['tonto'] }),
      )
      await user.click(await toggle())
      await user.type(nameField(), 'Los Tontos')
      await waitFor(() =>
        expect(nameField()).toHaveAccessibleDescription(
          expect.stringContaining(
            'Ese nombre tiene una palabra que no se permite en orqui.app. Prueba con otro.',
          ) as string,
        ),
      )
      await waitFor(() =>
        expect(slugField()).toHaveAccessibleDescription(
          expect.stringContaining(
            'Esa dirección tiene una palabra que no se permite en orqui.app. Prueba con otra.',
          ) as string,
        ),
      )
      await user.click(
        screen.getByRole('button', { name: 'Hacer pública mi colección' }),
      )
      expect(store.calls).not.toContain('save')
      expect(nameField()).toHaveValue('Los Tontos')
      await expectNoAxeViolations()
    })

    it('si la base lo rechaza al guardar, lo dice en el campo sin perder lo escrito', async () => {
      const user = userEvent.setup()
      const store = memoryPublicCollection()
      store.failNext('save', new PublicCollectionError('slug-not-allowed'))
      renderPanel(store)
      await user.click(await toggle())
      await user.type(nameField(), 'Ana')
      await user.click(
        screen.getByRole('button', { name: 'Hacer pública mi colección' }),
      )
      await waitFor(() =>
        expect(slugField()).toHaveAccessibleDescription(
          expect.stringContaining('Esa dirección tiene una palabra') as string,
        ),
      )
      expect(slugField()).toHaveValue('ana')
    })

    it('si el equipo la retira mientras se escribe, al guardar muestra el aviso', async () => {
      const user = userEvent.setup()
      const store = renderPanel()
      await user.click(await toggle())
      await user.type(nameField(), 'Ana')
      store.profile = { ...store.profile, retiredReason: 'Fotos ajenas.' }
      await user.click(
        screen.getByRole('button', { name: 'Hacer pública mi colección' }),
      )
      expect(
        await screen.findByText('Motivo: Fotos ajenas.'),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(
        'El equipo de orqui.app acaba de retirar tu colección: no se puede hacer pública.',
      )
      expect(screen.queryByRole('switch')).toBeNull()
    })
  })
})
