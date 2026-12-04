import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCollection } from '../collection/useCollection.ts'
import { Button } from '../components/ui/Button.tsx'
import { Icon } from '../components/ui/Icon.tsx'
import { QueryAnswer } from '../components/ui/QueryAnswer.tsx'
import { PATHS } from '../routes/paths.ts'
import { COLLECTORS_TEXT } from './texts.ts'
import type { PublicReadFailure } from './usePublicRead.ts'

// Estados de las páginas públicas (#373), como los del catálogo
// (catalog/CatalogStates.tsx): cargando, error con «Reintentar» (distinto sin
// conexión) y «no encontrada» con la vuelta. Cada uno es su propia región
// role="status".

export function CollectorsLoading({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-md text-neutral-700">
      {children}
    </p>
  )
}

export function CollectorsError({
  reason,
  onRetry,
}: {
  reason: PublicReadFailure
  onRetry: () => void
}) {
  const offline = reason === 'offline'
  return (
    <QueryAnswer
      tone="notice"
      icon={offline ? 'cloud-off' : 'triangle-alert'}
      title={
        offline ? COLLECTORS_TEXT.offlineTitle : COLLECTORS_TEXT.failedTitle
      }
      action={
        <Button
          variant="secondary"
          className="orki-answer__action"
          onClick={onRetry}
        >
          {COLLECTORS_TEXT.retry}
        </Button>
      }
    >
      <p className="orki-answer__text">
        {offline ? COLLECTORS_TEXT.offlineText : COLLECTORS_TEXT.failedText}
      </p>
    </QueryAnswer>
  )
}

/** Enlace de volver, para la cabecera. */
export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="orki-link orki-pagehead__back">
      <Icon name="arrow-left" />
      {children}
    </Link>
  )
}

/** Una colección o una planta que no existe o ya no es pública. */
export function CollectorsNotFound({
  text,
  to,
  action,
}: {
  text: string
  to: string
  action: string
}) {
  return (
    <div role="status" className="flex flex-col items-start gap-space-4">
      <p className="text-md text-neutral-900">{text}</p>
      <Link to={to} className="orki-btn orki-btn--primary">
        <Icon name="arrow-left" />
        {action}
      </Link>
    </div>
  )
}

/**
 * Para el dueño (#370): la página no tiene ningún control de edición, ni
 * para él; solo un enlace a «Mi colección» (o a la planta en ella). Es el
 * dueño si con su sesión tiene en su colección alguna de las plantas que se
 * ven (`plantIds`): las funciones públicas no dicen de quién es la colección,
 * y la colección de la app ya está cargada, sin otra consulta ni Clerk en
 * este chunk.
 */
export function OwnerNotice({
  plantIds,
  to = PATHS.collection,
  link = COLLECTORS_TEXT.ownerLink,
}: {
  plantIds: readonly string[]
  to?: string
  link?: string
}) {
  const { userId, plants } = useCollection()
  const own =
    userId !== null &&
    plants !== null &&
    plants.some((plant) => plantIds.includes(plant.id))
  if (!own) return null
  return (
    <p className="text-md text-neutral-900">
      {COLLECTORS_TEXT.owner}{' '}
      <Link to={to} className="orki-link">
        {link}
      </Link>
      .
    </p>
  )
}
