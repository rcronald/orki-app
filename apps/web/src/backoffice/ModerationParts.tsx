import { Icon } from '../components/ui/Icon.tsx'
import { MODERATION_STATUS_LABEL, type ModerationStatus } from './moderation.ts'

// Piezas y textos comunes de la moderación (#378).

/**
 * Estado de una colección con palabra (e icono si pide atención), con las
 * insignias del sistema como el estado de una especie.
 */
export function ModerationStatusBadge({
  status,
}: {
  status: ModerationStatus
}) {
  const label = MODERATION_STATUS_LABEL[status]
  if (status === 'public') {
    return (
      <span className="orki-badge orki-badge--validated">
        <Icon name="circle-check" />
        {label}
      </span>
    )
  }
  if (status === 'private') {
    return (
      <span className="orki-badge bg-neutral-50 text-neutral-900">{label}</span>
    )
  }
  return (
    <span className="orki-badge orki-badge--pending">
      <Icon name="triangle-alert" />
      {label}
    </span>
  )
}

/**
 * Marca de quien tiene plantas pero no perfil (#384): no tiene estado de
 * moderación. Con borde, para que no se confunda con «Privada».
 */
export function WithoutProfileBadge() {
  return (
    <span className="orki-badge orki-badge--unidentifiable">Sin perfil</span>
  )
}

/** Grupo de opciones (botones de opción) con su leyenda, para los diálogos. */
export function RadioChoice<T extends string>({
  name,
  legend,
  options,
  labels,
  value,
  onChange,
}: {
  name: string
  legend: string
  options: readonly T[]
  labels: Record<T, string>
  value: T | null
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="flex flex-col gap-space-1">
      <legend className="orki-field__label mb-space-2">{legend}</legend>
      {options.map((option) => (
        <label
          key={option}
          className="flex min-h-[44px] cursor-pointer items-start gap-space-3 rounded-md p-space-2 hover:bg-neutral-50"
        >
          <input
            type="radio"
            name={name}
            className="mt-space-1 size-[24px] flex-none cursor-pointer accent-secondary"
            checked={value === option}
            onChange={() => onChange(option)}
          />
          <span className="text-md text-neutral-900">{labels[option]}</span>
        </label>
      ))}
    </fieldset>
  )
}
