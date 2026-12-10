import { Link, useLocation } from 'react-router'
import { PATHS } from '../routes/paths.ts'
import { MODERATION_PATHS } from './admin-paths.ts'

// Secciones de la administración (#378): el catálogo y la moderación de las
// colecciones públicas (el listado de coleccionistas desde #386), con su
// historial y la lista de palabras. Enlaces (no
// pestañas): cada sección es una dirección que se puede abrir en otra pestaña
// o compartir. La actual lleva aria-current="page", con el aspecto de la
// pestaña seleccionada del catálogo.

const SECTIONS = [
  { to: PATHS.catalogAdmin, label: 'Catálogo' },
  { to: MODERATION_PATHS.collections, label: 'Coleccionistas' },
  { to: MODERATION_PATHS.log, label: 'Historial de moderación' },
  { to: MODERATION_PATHS.words, label: 'Palabras no permitidas' },
] as const

export function AdminSections() {
  const { pathname } = useLocation()
  return (
    <nav aria-label="Administración">
      <ul className="flex flex-wrap gap-space-2 border-b-2 border-neutral-50">
        {SECTIONS.map(({ to, label }) => {
          const current = pathname.replace(/\/+$/, '') === to
          return (
            <li key={to} className="flex">
              <Link
                to={to}
                aria-current={current ? 'page' : undefined}
                className={`-mb-[2px] inline-flex min-h-[48px] items-center rounded-t-md border-b-2 px-space-4 text-md ${
                  current
                    ? 'border-secondary-strong font-semibold text-neutral-900'
                    : 'border-transparent text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
