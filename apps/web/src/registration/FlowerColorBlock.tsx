import { useId, useState, type CSSProperties, type Dispatch } from 'react'
import {
  FLOWER_COLOR_DETAIL_MAX_LENGTH,
  FLOWER_COLOR_SWATCH,
  FLOWER_COLOR_WITH_BORDER,
  flowerColorSummary,
} from '../collection/flower-color.ts'
import type { FlowerPattern } from '../collection/labels.ts'
import { CHOICE_CARD_CLASSES } from '../components/ui/choice-card.ts'
import { Collapsible } from '../components/ui/Collapsible.tsx'
import { FormPair } from '../components/ui/FormLayout.tsx'
import { Icon } from '../components/ui/Icon.tsx'
import { TextField } from '../components/ui/TextField.tsx'
import type { FlowerColor } from '../lib/database.ts'
import {
  hasFlowerColorDetails,
  type FlowerColorField,
  type PlantFormAction,
  type PlantFormValues,
} from './form-state.ts'
import {
  FLOWER_COLOR_CHOICES,
  FLOWER_COLOR_LABEL,
  FLOWER_PATTERN_LABEL,
  FLOWER_PATTERNS,
  PLANT_FORM_TEXT,
} from './texts.ts'

// Bloque «Color de la flor» del registro y la edición (#363, maqueta del
// #361), dentro de «Más detalles»:
//
// - Color principal: cuadrícula de opción única (radios nativos ocultos dentro
//   de una `label` con aspecto de tarjeta, como los grupos del diálogo de la
//   bitácora) con «Sin definir» y los once colores. Cada opción lleva su
//   muestra y su nombre: el color nunca va solo con la muestra. Las columnas
//   se ajustan al ancho (al menos 8em cada una): dos en el celular.
// - «Detalles opcionales», plegable: secundario, labelo, patrón (listas
//   nativas) y el detalle en texto libre; abierta al empezar si alguno tiene
//   valor.
// - «Así se verá»: el resumen que muestran la ficha y la tarjeta
//   (flowerColorSummary); sin ningún valor, no aparece.
//
// No añade CSS: utilidades que ya usa la app y el tono de cada muestra en
// `style`, porque no está en el design system (FLOWER_COLOR_SWATCH).

/** Fondo (y borde, si lo necesita) de la muestra de un color; null es «Sin definir». */
function swatchStyle(color: FlowerColor | null): CSSProperties {
  if (color === null) {
    return { border: '1.5px dashed var(--color-neutral-700)' }
  }
  return {
    background: FLOWER_COLOR_SWATCH[color],
    ...(FLOWER_COLOR_WITH_BORDER.has(color) && {
      border: '1px solid var(--color-neutral-700)',
    }),
  }
}

/** La cuadrícula del color principal. */
function MainColorGrid({
  value,
  dispatch,
}: {
  value: FlowerColor | null
  dispatch: Dispatch<PlantFormAction>
}) {
  const name = useId()
  // Bicolor ya no se ofrece, pero una planta (o un borrador) anterior al #361
  // puede tenerlo: entonces se enseña como opción, elegida, y se conserva si
  // no se cambia. Una vez visto, se queda, para poder volver a él.
  const [offerBicolor, setOfferBicolor] = useState(value === 'bicolor')
  if (value === 'bicolor' && !offerBicolor) setOfferBicolor(true)
  const options: readonly (FlowerColor | null)[] = [
    null,
    ...FLOWER_COLOR_CHOICES,
    ...(offerBicolor ? (['bicolor'] as const) : []),
  ]
  return (
    <div
      role="radiogroup"
      aria-label={PLANT_FORM_TEXT.flowerColorMain}
      className="grid grid-cols-[repeat(auto-fit,minmax(8em,1fr))] gap-space-2"
    >
      {options.map((color) => (
        <label
          key={color ?? 'none'}
          className={`${CHOICE_CARD_CLASSES} min-h-[48px] gap-space-2 px-space-3 has-[:checked]:bg-secondary-soft has-[:checked]:font-semibold`}
        >
          <input
            type="radio"
            name={name}
            value={color ?? ''}
            className="sr-only"
            checked={value === color}
            onChange={() =>
              dispatch({
                type: 'flowerColorChanged',
                field: 'flowerColor',
                flowerColor: color,
              })
            }
          />
          <span
            aria-hidden="true"
            className="size-[20px] flex-none rounded-pill"
            style={swatchStyle(color)}
          />
          {color === null
            ? PLANT_FORM_TEXT.flowerColorNone
            : FLOWER_COLOR_LABEL[color]}
        </label>
      ))}
    </div>
  )
}

/** Lista nativa con su etiqueta y la flecha del sistema, como «Ordenar». */
function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="orki-field">
      <label className="orki-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="relative flex">
        <select
          id={id}
          className="orki-field__input min-h-[48px] cursor-pointer appearance-none pr-[44px]"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{PLANT_FORM_TEXT.flowerColorNone}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon
          name="chevron-down"
          className="pointer-events-none absolute top-[50%] right-space-3 size-[20px] -translate-y-[50%] text-neutral-900"
        />
      </div>
    </div>
  )
}

const COLOR_OPTIONS = FLOWER_COLOR_CHOICES.map((color) => ({
  value: color,
  label: FLOWER_COLOR_LABEL[color],
}))

const PATTERN_OPTIONS = FLOWER_PATTERNS.map((pattern) => ({
  value: pattern,
  label: FLOWER_PATTERN_LABEL[pattern],
}))

const FLOWER_COLORS: readonly string[] = FLOWER_COLOR_CHOICES
const PATTERNS: readonly string[] = FLOWER_PATTERNS

/** El secundario o el labelo: «Sin definir» y los once colores. */
function ColorSelect({
  field,
  label,
  value,
  dispatch,
}: {
  field: FlowerColorField
  label: string
  value: FlowerColor | null
  dispatch: Dispatch<PlantFormAction>
}) {
  return (
    <SelectField
      label={label}
      value={value ?? ''}
      options={COLOR_OPTIONS}
      onChange={(next) =>
        dispatch({
          type: 'flowerColorChanged',
          field,
          flowerColor: FLOWER_COLORS.includes(next)
            ? (next as FlowerColor)
            : null,
        })
      }
    />
  )
}

/** El bloque «Color de la flor» entero (ver arriba). */
export function FlowerColorBlock({
  values,
  dispatch,
}: {
  values: PlantFormValues
  dispatch: Dispatch<PlantFormAction>
}) {
  const titleId = useId()
  const [detailsOpen, setDetailsOpen] = useState(() =>
    hasFlowerColorDetails(values),
  )
  const summary = flowerColorSummary(values)
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="flex flex-col gap-space-2"
    >
      <p id={titleId} className="orki-field__label">
        {PLANT_FORM_TEXT.flowerColorLabel}
      </p>
      <MainColorGrid value={values.flowerColor} dispatch={dispatch} />
      <Collapsible
        title={PLANT_FORM_TEXT.flowerColorDetails}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
      >
        <div className="flex flex-col gap-space-5 pt-space-3">
          <FormPair>
            <ColorSelect
              field="flowerSecondaryColor"
              label={PLANT_FORM_TEXT.flowerSecondaryColorLabel}
              value={values.flowerSecondaryColor}
              dispatch={dispatch}
            />
            <ColorSelect
              field="flowerLipColor"
              label={PLANT_FORM_TEXT.flowerLipColorLabel}
              value={values.flowerLipColor}
              dispatch={dispatch}
            />
          </FormPair>
          <FormPair>
            <SelectField
              label={PLANT_FORM_TEXT.flowerPatternLabel}
              value={values.flowerPattern ?? ''}
              options={PATTERN_OPTIONS}
              onChange={(next) =>
                dispatch({
                  type: 'flowerPatternChanged',
                  flowerPattern: PATTERNS.includes(next)
                    ? (next as FlowerPattern)
                    : null,
                })
              }
            />
            <TextField
              label={PLANT_FORM_TEXT.flowerColorDetailLabel}
              placeholder={PLANT_FORM_TEXT.flowerColorDetailPlaceholder}
              value={values.flowerColorDetail}
              maxLength={FLOWER_COLOR_DETAIL_MAX_LENGTH}
              autoCapitalize="sentences"
              autoComplete="off"
              onChange={(event) =>
                dispatch({
                  type: 'flowerColorDetailChanged',
                  flowerColorDetail: event.target.value,
                })
              }
            />
          </FormPair>
        </div>
      </Collapsible>
      {summary !== null && (
        <p className="text-sm text-neutral-700">
          {PLANT_FORM_TEXT.flowerColorSummary}{' '}
          <span className="font-semibold text-neutral-900">{summary}</span>
        </p>
      )}
    </div>
  )
}
