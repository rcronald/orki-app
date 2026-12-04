import { useId, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx'
import { Icon } from '../components/ui/Icon.tsx'
import { BACKOFFICE_CONFIRM } from './confirm.ts'
import { MAX_REASON_LENGTH, moderationErrorMessage } from './moderation.ts'
import { noteCountText } from './texts.ts'

// Confirmación de una acción de moderación (#378): el diálogo de confirmación
// del backoffice con el motivo, obligatorio y con su tope, y lo que la acción
// necesite además (`children`, antes del motivo). Mientras se guarda no se
// cierra; si falla, el error queda dentro y lo escrito no se pierde.
//
// `run` hace la escritura con el motivo ya limpio; quien abre el diálogo lo
// cierra y anuncia el resultado cuando termina bien.

export interface ModerationDialogProps {
  title: string
  description: ReactNode
  confirmLabel: string
  busyLabel: string
  /** Para lo que quita algo de la vista pública. */
  danger?: boolean
  /** Ayuda bajo el motivo: quién lo verá. */
  reasonHint: string
  /** Comprobación de los demás campos antes de guardar: un error o null. */
  validate?: () => string | null
  run: (reason: string) => Promise<void>
  onCancel: () => void
  children?: ReactNode
}

/** El motivo como lo guarda la base: sin espacios sobrantes. */
function cleanReason(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function ModerationDialog({
  title,
  description,
  confirmLabel,
  busyLabel,
  danger = false,
  reasonHint,
  validate,
  run,
  onCancel,
  children,
}: ModerationDialogProps) {
  const id = useId()
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const length = [...cleanReason(reason)].length

  const confirm = async () => {
    const clean = cleanReason(reason)
    const problem =
      clean === ''
        ? 'Escribe el motivo.'
        : length > MAX_REASON_LENGTH
          ? `El motivo pasa de ${MAX_REASON_LENGTH} caracteres: acórtalo.`
          : null
    const other = validate?.() ?? null
    setReasonError(problem)
    setError(other)
    if (problem !== null) {
      document.getElementById(`${id}-motivo`)?.focus()
      return
    }
    if (other !== null) return
    setBusy(true)
    try {
      await run(clean)
    } catch (caught) {
      setError(moderationErrorMessage(caught))
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      {...BACKOFFICE_CONFIRM}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      confirmVariant={danger ? 'danger' : 'primary'}
      busy={busy}
      busyLabel={busyLabel}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      {children}
      <div className="orki-field">
        <label className="orki-field__label" htmlFor={`${id}-motivo`}>
          Motivo (obligatorio)
        </label>
        <textarea
          id={`${id}-motivo`}
          className="orki-field__input resize-y"
          rows={3}
          value={reason}
          disabled={busy}
          autoCapitalize="sentences"
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={[reasonError && `${id}-error`, `${id}-ayuda`]
            .filter(Boolean)
            .join(' ')}
          onChange={(event) => setReason(event.target.value)}
        />
        {reasonError && (
          <span className="orki-field__error" id={`${id}-error`}>
            <Icon name="triangle-alert" />
            {reasonError}
          </span>
        )}
        <span className="orki-field__hint" id={`${id}-ayuda`}>
          {reasonHint} {noteCountText(length, MAX_REASON_LENGTH)}.
        </span>
      </div>
    </ConfirmDialog>
  )
}
