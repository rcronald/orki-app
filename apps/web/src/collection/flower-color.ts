import type { CSSProperties } from 'react'
import type { FlowerColor } from '../lib/database.ts'
import {
  FLOWER_COLOR_LABEL,
  FLOWER_PATTERN_LABEL,
  type FlowerPattern,
} from './labels.ts'

// Color de la flor de una planta (#361): el principal (plants.flower_color),
// el secundario, el del labelo, el patrón y un detalle en texto libre. Lo
// comparten el formulario del registro y la edición (#363) y la ficha, la
// tarjeta y la exportación (#364).

/** Tope del detalle de color (restricción plants_flower_color_detail_length). */
export const FLOWER_COLOR_DETAIL_MAX_LENGTH = 120

/**
 * Tono de la muestra de cada color. No están en el design system: son de la
 * app (#363). Van siempre con el nombre del color: la muestra sola no
 * comunica nada. Bicolor (solo en plantas anteriores al #361) es una muestra
 * partida en dos.
 */
export const FLOWER_COLOR_SWATCH = {
  white: '#ffffff',
  cream: '#f3e6c4',
  yellow: '#f2c230',
  orange: '#e8812a',
  pink: '#ef8fb3',
  red: '#c62f3b',
  lilac: '#c3a3e0',
  purple: '#7a3f9e',
  blue: '#4a6fd1',
  green: '#5f9e4a',
  brown: '#8a5a3b',
  bicolor: 'linear-gradient(135deg, #f2c230 50%, #7a3f9e 50%)',
} as const satisfies Record<FlowerColor, string>

/**
 * Colores cuya muestra lleva borde: sin él no se distinguen del fondo claro
 * de la opción.
 */
export const FLOWER_COLOR_WITH_BORDER: ReadonlySet<FlowerColor> = new Set([
  'white',
  'cream',
])

/**
 * Estilo de la muestra redonda de un color (fondo y, si lo necesita, borde);
 * null es «Sin definir», un círculo discontinuo. Va en `style` y no en el
 * CSS: los tonos no son del design system. La muestra es decorativa
 * (aria-hidden): el nombre del color va siempre al lado.
 */
export function flowerColorSwatchStyle(
  color: FlowerColor | null,
): CSSProperties {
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

/** Los cinco valores del color de la flor de una planta. */
export interface FlowerColorValues {
  flowerColor: FlowerColor | null
  flowerSecondaryColor: FlowerColor | null
  flowerLipColor: FlowerColor | null
  flowerPattern: FlowerPattern | null
  /** Texto libre; null o vacío si no hay. */
  flowerColorDetail: string | null
}

/**
 * El detalle de color como se guarda: sin espacios en los extremos, los de
 * dentro (también saltos de línea) reducidos a uno y, como mucho,
 * FLOWER_COLOR_DETAIL_MAX_LENGTH caracteres; null si queda vacío. El campo ya
 * no deja escribir más; el corte cubre lo que llegue por otra vía (un
 * borrador guardado a mano, por ejemplo).
 */
export function cleanFlowerColorDetail(
  text: string | null | undefined,
): string | null {
  const normalized = (text ?? '').trim().replace(/\s+/g, ' ')
  const cut = [...normalized]
    .slice(0, FLOWER_COLOR_DETAIL_MAX_LENGTH)
    .join('')
    .trim()
  return cut === '' ? null : cut
}

function lowerCase(text: string): string {
  return text.toLocaleLowerCase('es')
}

function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase('es') + text.slice(1)
}

/**
 * Cómo se lee el color de la flor («Así se verá» en el formulario, y la
 * ficha): «Amarillo con naranja, labelo púrpura, manchado. Manchas marrón
 * rojizas». Junta, en este orden y separado por comas, el principal con el
 * secundario («Amarillo con naranja»), el labelo («labelo púrpura») y el
 * patrón («manchado»); el detalle va como frase aparte. Sin principal empieza
 * por lo primero que haya, con mayúscula inicial («Con naranja», «Labelo
 * púrpura»). null si no hay ningún valor.
 */
export function flowerColorSummary(values: FlowerColorValues): string | null {
  const parts: string[] = []
  const main =
    values.flowerColor === null ? null : FLOWER_COLOR_LABEL[values.flowerColor]
  const secondary =
    values.flowerSecondaryColor === null
      ? null
      : lowerCase(FLOWER_COLOR_LABEL[values.flowerSecondaryColor])
  if (main !== null && secondary !== null) {
    parts.push(`${main} con ${secondary}`)
  } else if (main !== null) {
    parts.push(main)
  } else if (secondary !== null) {
    parts.push(`con ${secondary}`)
  }
  if (values.flowerLipColor !== null) {
    parts.push(`labelo ${lowerCase(FLOWER_COLOR_LABEL[values.flowerLipColor])}`)
  }
  if (values.flowerPattern !== null) {
    parts.push(lowerCase(FLOWER_PATTERN_LABEL[values.flowerPattern]))
  }
  const detail = cleanFlowerColorDetail(values.flowerColorDetail)
  const sentences = [parts.join(', '), detail ?? '']
    .filter((sentence) => sentence !== '')
    .map(capitalized)
  return sentences.length === 0 ? null : sentences.join('. ')
}
