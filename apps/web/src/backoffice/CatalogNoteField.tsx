import { useId, type Ref } from 'react'
import { Icon } from '../components/ui/Icon.tsx'
import {
  catalogNoteLength,
  cleanCatalogText,
  MAX_CATALOG_NOTE_LENGTH,
} from '../lib/catalogWrites.ts'
import { noteCountText } from './texts.ts'

// Texto corto y opcional del catálogo (#353): el detalle de un género y las
// características de una especie. Como el campo de las notas de la planta
// (área de texto orki-field__input con su contador en orki-field__hint y el
// error encima), pero de una línea: la base guarda los saltos de línea como un
// espacio, así que al salir del campo se limpia igual y el contador cuenta lo
// que se guardará.
//
// No corta lo que se escribe o se pega: si se pasa del tope, el formulario lo
// dice al guardar (error) y no envía nada.

export interface CatalogNoteFieldProps {
  id?: string
  label: string
  /** Qué poner, bajo el campo y antes del contador. */
  hint: string
  value: string
  onChange: (value: string) => void
  error?: string | null
  ref?: Ref<HTMLTextAreaElement>
}

export function CatalogNoteField({
  id,
  label,
  hint,
  value,
  onChange,
  error,
  ref,
}: CatalogNoteFieldProps) {
  const generatedId = useId()
  const fieldId = id ?? `${generatedId}-texto`
  const errorId = `${fieldId}-error`
  const hintId = `${fieldId}-ayuda`
  const countId = `${fieldId}-contador`
  const length = catalogNoteLength(value)

  return (
    <div className="orki-field">
      <label className="orki-field__label" htmlFor={fieldId}>
        {label}
      </label>
      <textarea
        ref={ref}
        id={fieldId}
        className="orki-field__input resize-y"
        rows={3}
        value={value}
        autoCapitalize="sentences"
        aria-invalid={error ? true : undefined}
        aria-describedby={[error && errorId, hintId, countId]
          .filter(Boolean)
          .join(' ')}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => {
          const clean = cleanCatalogText(value)
          if (clean !== value) onChange(clean)
        }}
      />
      {error && (
        <span className="orki-field__error" id={errorId}>
          <Icon name="triangle-alert" />
          {error}
        </span>
      )}
      <span className="orki-field__hint" id={hintId}>
        {hint}
      </span>
      <span className="orki-field__hint" id={countId}>
        {noteCountText(length, MAX_CATALOG_NOTE_LENGTH)}
      </span>
    </div>
  )
}
