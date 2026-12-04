import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Link } from 'react-router'
import { collectorPath } from '../collectors/paths.ts'
import { useReadOnly } from '../collection/useReadOnly.ts'
import { Button } from '../components/ui/Button.tsx'
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx'
import { Icon } from '../components/ui/Icon.tsx'
import { Panel } from '../components/ui/Panel.tsx'
import { TextField } from '../components/ui/TextField.tsx'
import { PATHS } from '../routes/paths.ts'
import {
  appPublicCollectionServices,
  isNameValid,
  isSlugWellFormed,
  normalizeName,
  normalizeSlug,
  publicCollectionFailureOf,
  suggestSlug,
  type PublicCollectionFailure,
  type PublicCollectionServices,
  type PublicProfile,
  type SlugAvailability,
} from './public-collection.ts'
import { PUBLIC_TEXT } from './texts.ts'

interface PublicCollectionPanelProps {
  userId: string
  /** Lo que se hace en la base; por defecto, el de la app. */
  services?: PublicCollectionServices
  /** Espera antes de comprobar la dirección, en milisegundos. */
  checkDelayMs?: number
  /** Nivel del título del panel: 2 en la app, 3 en la muestra. */
  headingLevel?: 2 | 3
}

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; profile: PublicProfile }

type Check = { slug: string; result: SlugAvailability | 'checking' | 'error' }

/** Aviso del equipo de orqui.app (#379): título, motivo y lo demás. */
function TeamNotice({
  title,
  reason,
  children,
}: {
  title: string
  reason: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-space-1 rounded-md bg-neutral-50 p-space-3">
      <h3 className="flex items-start gap-space-2 text-md font-semibold">
        <Icon
          name="triangle-alert"
          className="mt-space-1 size-[16px] flex-none"
        />
        {title}
      </h3>
      <p className="text-md [overflow-wrap:anywhere]">
        {PUBLIC_TEXT.reason(reason)}
      </p>
      {children}
    </div>
  )
}

const SINCE = new Intl.DateTimeFormat('es', { dateStyle: 'long' })

/** «3 de diciembre de 2026», en el huso del dispositivo. */
function sinceText(since: string): string {
  const date = new Date(since)
  return Number.isNaN(date.getTime()) ? since : SINCE.format(date)
}

/** Dirección completa de la página pública, para copiarla. */
function publicUrl(slug: string): string {
  return new URL(collectorPath(slug), window.location.origin).href
}

/** Aviso de la dirección según lo que dijo la base (o el formato). */
function slugMessage(
  slug: string,
  check: Check | null,
): { error: string | null; hint: string | null } {
  if (slug.trim() === '') return { error: null, hint: null }
  if (!isSlugWellFormed(slug)) {
    return { error: PUBLIC_TEXT.slugInvalid, hint: null }
  }
  if (check === null || check.slug !== normalizeSlug(slug)) {
    return { error: null, hint: null }
  }
  switch (check.result) {
    case 'checking':
      return { error: null, hint: PUBLIC_TEXT.slugChecking }
    case 'available':
      return { error: null, hint: PUBLIC_TEXT.slugAvailable }
    case 'own':
      return { error: null, hint: PUBLIC_TEXT.slugOwn }
    case 'taken':
      return { error: PUBLIC_TEXT.slugTaken, hint: null }
    case 'reserved':
      return { error: PUBLIC_TEXT.slugReserved, hint: null }
    case 'not_allowed':
      return { error: PUBLIC_TEXT.slugNotAllowed, hint: null }
    case 'invalid':
      return { error: PUBLIC_TEXT.slugInvalid, hint: null }
    default:
      // No se pudo comprobar: lo dirá la base al guardar.
      return { error: null, hint: null }
  }
}

/** Mensaje de un fallo al guardar que no es de un campo. */
function failureMessage(reason: PublicCollectionFailure): string | null {
  switch (reason) {
    case 'offline':
    case 'session-ended':
    case 'failed':
    case 'retired':
      return PUBLIC_TEXT.failure[reason]
    default:
      return null
  }
}

/**
 * Bloque «Colección pública» de «Tu cuenta» (#372, parte de #370): el
 * interruptor para mostrar la colección a cualquiera, el nombre público y la
 * dirección, y con la colección pública, el enlace a su página y «Copiar
 * enlace».
 *
 * - Al encender el interruptor no se publica nada: se abre el formulario con
 *   lo que pasará a verse (fotos, notas, ubicación, origen y bitácora
 *   incluidas) y se publica con «Hacer pública mi colección». La dirección se
 *   sugiere a partir del nombre mientras no se escriba otra, y se comprueba
 *   (check_collection_slug) mientras se escribe: libre, tuya, ocupada,
 *   reservada o con un formato que no vale.
 * - Al apagarlo, una confirmación que explica que los enlaces dejan de
 *   funcionar. El nombre y la dirección se conservan.
 * - Si guardar falla, lo escrito se queda y el motivo se dice en español: en
 *   el campo (dirección ocupada o reservada, nombre que no vale) o debajo
 *   (sin conexión, sesión terminada, fallo del servidor).
 * - Sin conexión o con la sesión sin confirmar no se lee ni se cambia nada:
 *   lo dice.
 * - Moderación (#379): si el equipo retiró la colección, en lugar del
 *   interruptor, el aviso con el motivo. Si pidió cambiar el nombre o la
 *   dirección, el aviso con el motivo y el formulario abierto para volver a
 *   publicarla. Un nombre o una dirección con una palabra de la lista se
 *   dice en su campo mientras se escribe (check_public_name y
 *   check_collection_slug) o al guardar, sin perder lo escrito.
 */
export function PublicCollectionPanel({
  userId,
  services = appPublicCollectionServices(),
  checkDelayMs = 400,
  headingLevel = 2,
}: PublicCollectionPanelProps) {
  const readOnly = useReadOnly()
  const switchId = useId()
  const stateId = useId()
  const errorId = useId()
  const reasonId = useId()
  const switchRef = useRef<HTMLInputElement>(null)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // El formulario: al publicar (con la colección privada) o al cambiar el
  // nombre o la dirección (con la colección pública).
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [check, setCheck] = useState<Check | null>(null)
  // Si el nombre tiene una palabra de la lista, según la base.
  const [nameCheck, setNameCheck] = useState<{
    name: string
    notAllowed: boolean
  } | null>(null)
  const [openedFor, setOpenedFor] = useState<PublicProfile | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<PublicCollectionFailure | null>(null)
  const [status, setStatus] = useState('')
  const [confirming, setConfirming] = useState<{
    busy: boolean
    error: string | null
  } | null>(null)

  const online = readOnly === null

  useEffect(() => {
    if (!online) return
    let current = true
    services.load(userId).then(
      (profile) => {
        if (current) setLoad({ status: 'ready', profile })
      },
      () => {
        if (current) setLoad({ status: 'error' })
      },
    )
    return () => {
      current = false
    }
  }, [services, userId, online, attempt])

  // Comprueba la dirección mientras se escribe, con una espera.
  const normalized = normalizeSlug(slug)
  const wellFormed = isSlugWellFormed(slug)
  useEffect(() => {
    if (!editing || !wellFormed || !online) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setCheck({ slug: normalized, result: 'checking' })
      services.check(normalized, controller.signal).then(
        (result) => {
          if (!controller.signal.aborted) {
            setCheck({ slug: normalized, result })
          }
        },
        () => {
          if (!controller.signal.aborted) {
            setCheck({ slug: normalized, result: 'error' })
          }
        },
      )
    }, checkDelayMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [editing, wellFormed, normalized, online, services, checkDelayMs])

  // Y el nombre, contra la lista de palabras no permitidas.
  const cleanName = normalizeName(name)
  const nameValid = isNameValid(name)
  useEffect(() => {
    if (!editing || !nameValid || !online) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      services.checkName(cleanName, controller.signal).then(
        (notAllowed) => {
          if (!controller.signal.aborted) {
            setNameCheck({ name: cleanName, notAllowed })
          }
        },
        () => {
          // No se pudo comprobar: lo dirá la base al guardar.
        },
      )
    }, checkDelayMs)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [editing, nameValid, cleanName, online, services, checkDelayMs])

  const profile = load.status === 'ready' ? load.profile : null
  const isPublic = profile?.since != null

  function startEditing(current: PublicProfile) {
    setName(current.name ?? '')
    setSlug(current.slug ?? '')
    setSlugTouched(current.slug !== null)
    setCheck(null)
    setSubmitted(false)
    setFailure(null)
    setStatus('')
    setEditing(true)
  }

  // Con un cambio pedido por el equipo, el formulario se abre solo (una vez
  // por lectura del perfil).
  if (
    profile?.renameRequest &&
    !profile.retiredReason &&
    !isPublic &&
    openedFor !== profile
  ) {
    setOpenedFor(profile)
    startEditing(profile)
  }

  if (readOnly !== null && load.status !== 'ready') {
    return (
      <Panel title={PUBLIC_TEXT.heading} headingLevel={headingLevel}>
        <p className="orki-panel__text text-neutral-700">
          {PUBLIC_TEXT.readOnly[readOnly]}
        </p>
      </Panel>
    )
  }

  if (load.status !== 'ready' || profile === null) {
    return (
      <Panel title={PUBLIC_TEXT.heading} headingLevel={headingLevel}>
        {load.status === 'error' ? (
          <>
            <p role="alert" className="orki-panel__text">
              {PUBLIC_TEXT.loadFailed}
            </p>
            <Button
              className="self-start"
              onClick={() => {
                setLoad({ status: 'loading' })
                setAttempt((value) => value + 1)
              }}
            >
              {PUBLIC_TEXT.retry}
            </Button>
          </>
        ) : (
          <p role="status" className="orki-panel__text text-neutral-700">
            {PUBLIC_TEXT.loading}
          </p>
        )}
      </Panel>
    )
  }

  // Errores de los campos: los del formato al enviar, y los de la base.
  const nameNotAllowed =
    failure === 'name-not-allowed' ||
    (nameCheck?.name === cleanName && nameCheck.notAllowed)
  const nameError =
    failure === 'name-invalid' || (submitted && !nameValid)
      ? PUBLIC_TEXT.nameInvalid
      : nameNotAllowed
        ? PUBLIC_TEXT.nameNotAllowed
        : null
  const fromCheck = slugMessage(slug, check)
  const slugError =
    failure === 'slug-taken'
      ? PUBLIC_TEXT.slugTaken
      : failure === 'slug-reserved'
        ? PUBLIC_TEXT.slugReserved
        : failure === 'slug-not-allowed'
          ? PUBLIC_TEXT.slugNotAllowed
          : failure === 'slug-invalid' || (submitted && !wellFormed)
            ? PUBLIC_TEXT.slugInvalid
            : fromCheck.error
  const generalError = failure === null ? null : failureMessage(failure)
  const slugChanged = isPublic && normalized !== (profile.slug ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !online || profile === null) return
    setSubmitted(true)
    setStatus('')
    if (!nameValid || !wellFormed || nameNotAllowed) return
    if (
      check?.slug === normalized &&
      (check.result === 'taken' ||
        check.result === 'reserved' ||
        check.result === 'not_allowed')
    ) {
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      const saved = await services.save(userId, {
        name,
        slug,
        public: true,
      })
      setLoad({ status: 'ready', profile: saved })
      setEditing(false)
      setSubmitted(false)
      setStatus(isPublic ? PUBLIC_TEXT.saved : PUBLIC_TEXT.published)
    } catch (error) {
      const reason = publicCollectionFailureOf(error)
      if (reason === 'retired') {
        // Lo acaban de retirar: se vuelve a leer para mostrar el aviso.
        setEditing(false)
        setStatus(PUBLIC_TEXT.failure.retired)
        setLoad({ status: 'loading' })
        setAttempt((value) => value + 1)
      } else {
        setFailure(reason)
      }
    } finally {
      setBusy(false)
    }
  }

  async function unpublish() {
    if (confirming?.busy) return
    setConfirming({ busy: true, error: null })
    try {
      const saved = await services.unpublish(userId)
      setLoad({ status: 'ready', profile: saved })
      setConfirming(null)
      setEditing(false)
      setStatus(PUBLIC_TEXT.unpublished)
    } catch (error) {
      const reason = publicCollectionFailureOf(error)
      setConfirming({
        busy: false,
        error: failureMessage(reason) ?? PUBLIC_TEXT.failure.failed,
      })
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setStatus(PUBLIC_TEXT.copied)
    } catch {
      setStatus(PUBLIC_TEXT.copyFailed)
    }
  }

  const slugHint = [
    fromCheck.hint,
    wellFormed ? PUBLIC_TEXT.slugHint(normalized) : PUBLIC_TEXT.slugRules,
    slugChanged ? PUBLIC_TEXT.slugChangeWarning : null,
  ]
    .filter(Boolean)
    .join(' ')

  const form = editing && (
    <form
      className="flex flex-col gap-space-4"
      noValidate
      aria-describedby={generalError ? errorId : undefined}
      onSubmit={(event) => void submit(event)}
    >
      <TextField
        label={PUBLIC_TEXT.name}
        hint={PUBLIC_TEXT.nameHint}
        error={nameError}
        value={name}
        maxLength={80}
        autoComplete="nickname"
        readOnly={busy}
        onChange={(event) => {
          const value = event.target.value
          setName(value)
          if (failure?.startsWith('name-')) setFailure(null)
          if (!slugTouched) setSlug(suggestSlug(value))
        }}
      />
      <TextField
        label={PUBLIC_TEXT.slug}
        hint={slugHint}
        error={slugError}
        value={slug}
        maxLength={60}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        readOnly={busy}
        onChange={(event) => {
          setSlug(event.target.value)
          setSlugTouched(true)
          if (failure?.startsWith('slug-')) setFailure(null)
        }}
      />
      {generalError && (
        <p id={errorId} role="alert" className="orki-viewer__error">
          <Icon name="triangle-alert" />
          {generalError}
        </p>
      )}
      <div className="flex flex-wrap gap-space-2">
        <Button type="submit" variant="primary" aria-disabled={busy}>
          {busy
            ? isPublic
              ? PUBLIC_TEXT.saving
              : PUBLIC_TEXT.publishing
            : isPublic
              ? PUBLIC_TEXT.saveChanges
              : PUBLIC_TEXT.publish}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setEditing(false)
            setFailure(null)
            if (!isPublic) switchRef.current?.focus()
          }}
        >
          {PUBLIC_TEXT.cancel}
        </Button>
      </div>
    </form>
  )

  const slugNow = profile.slug ?? ''
  const link = isPublic ? publicUrl(slugNow) : ''
  const statusRegion = (
    // Siempre montada, para que se anuncie el resultado.
    <p role="status" className="text-sm text-neutral-700">
      {status}
    </p>
  )

  if (profile.retiredReason) {
    return (
      <Panel title={PUBLIC_TEXT.heading} headingLevel={headingLevel}>
        <TeamNotice
          title={PUBLIC_TEXT.retiredTitle}
          reason={profile.retiredReason}
        >
          <p className="text-md">{PUBLIC_TEXT.retiredText}</p>
          <p className="text-md">
            {PUBLIC_TEXT.doubts}{' '}
            <Link to={PATHS.privacy} className="orki-link">
              Privacidad
            </Link>
            .
          </p>
        </TeamNotice>
        {statusRegion}
      </Panel>
    )
  }

  const rename = isPublic ? null : profile.renameRequest

  return (
    <Panel title={PUBLIC_TEXT.heading} headingLevel={headingLevel}>
      {rename && (
        <TeamNotice
          title={PUBLIC_TEXT.renameTitle(PUBLIC_TEXT.renameWhat[rename.field])}
          reason={rename.reason}
        >
          <p className="text-md">{PUBLIC_TEXT.renameText}</p>
        </TeamNotice>
      )}
      <label
        htmlFor={switchId}
        className="flex min-h-[44px] cursor-pointer items-center gap-space-2 text-md font-semibold text-neutral-900"
      >
        <input
          ref={switchRef}
          id={switchId}
          type="checkbox"
          role="switch"
          className="mt-[2px] size-[24px] flex-none cursor-pointer accent-secondary"
          checked={isPublic || editing}
          aria-disabled={!online || undefined}
          aria-describedby={online ? stateId : `${stateId} ${reasonId}`}
          onChange={() => {
            if (!online) return
            if (isPublic) setConfirming({ busy: false, error: null })
            else if (editing) setEditing(false)
            else startEditing(profile)
          }}
        />
        {PUBLIC_TEXT.switchLabel}
      </label>

      <p id={stateId} className="orki-panel__text">
        {isPublic && profile.since !== null
          ? PUBLIC_TEXT.publicText(sinceText(profile.since))
          : PUBLIC_TEXT.privateText}
      </p>

      {readOnly !== null && (
        <p id={reasonId} className="orki-panel__text text-neutral-700">
          {PUBLIC_TEXT.readOnly[readOnly]}
        </p>
      )}

      {isPublic && (
        <>
          <p className="orki-panel__text font-semibold [overflow-wrap:anywhere]">
            {link}
          </p>
          <div className="flex flex-wrap gap-space-2">
            <Link
              to={collectorPath(slugNow)}
              className="orki-btn orki-btn--secondary"
            >
              {PUBLIC_TEXT.view}
              <Icon name="arrow-right" />
            </Link>
            <Button onClick={() => void copyLink(link)}>
              {PUBLIC_TEXT.copy}
            </Button>
            {!editing && (
              <Button
                icon="pencil"
                aria-disabled={!online || undefined}
                aria-describedby={online ? undefined : reasonId}
                onClick={() => {
                  if (online) startEditing(profile)
                }}
              >
                {PUBLIC_TEXT.editDetails}
              </Button>
            )}
          </div>
        </>
      )}

      {(editing || isPublic) && (
        <div className="flex flex-col gap-space-1 rounded-md bg-neutral-50 p-space-3">
          <h3 className="text-md font-semibold">
            {PUBLIC_TEXT.disclosureTitle}
          </h3>
          <p className="text-md">{PUBLIC_TEXT.disclosure}</p>
          <p className="text-md">{PUBLIC_TEXT.notShown}</p>
        </div>
      )}

      {form}

      {statusRegion}

      {confirming && (
        <ConfirmDialog
          title={PUBLIC_TEXT.unpublishTitle}
          description={PUBLIC_TEXT.unpublishDescription}
          confirmLabel={PUBLIC_TEXT.unpublishConfirm}
          busyLabel={PUBLIC_TEXT.unpublishBusy}
          initialFocus="cancel"
          busy={confirming.busy}
          error={confirming.error}
          returnFocusTo={() => switchRef.current}
          onConfirm={() => void unpublish()}
          onCancel={() => setConfirming(null)}
        />
      )}
    </Panel>
  )
}
