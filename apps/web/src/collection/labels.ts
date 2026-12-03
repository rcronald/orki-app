import type {
  FlowerColor,
  PlantStatus,
  PlantType,
  PlantValidation,
} from '../lib/database.ts'

// Textos en español de los enumerados de una planta, compartidos por el
// registro (#11), los filtros del inventario (#15) y la exportación (#17). La
// base de datos guarda las claves en inglés; la interfaz muestra estos textos.
// registration/texts.ts los reexporta para no romper sus importaciones.

/**
 * Etiquetas del color de flor (enumerado flower_color), para todos sus
 * valores: también bicolor, que ya no se ofrece para elegir pero tienen
 * plantas anteriores al #361 y se sigue leyendo en la tarjeta, la ficha, el
 * CSV y los filtros.
 */
export const FLOWER_COLOR_LABEL = {
  white: 'Blanco',
  pink: 'Rosado',
  purple: 'Púrpura',
  yellow: 'Amarillo',
  orange: 'Naranja',
  cream: 'Crema',
  red: 'Rojo',
  lilac: 'Lila',
  blue: 'Azul',
  green: 'Verde',
  brown: 'Marrón',
  bicolor: 'Bicolor',
} as const satisfies Record<FlowerColor, string>

/**
 * Colores que se ofrecen para elegir (el principal, el secundario y el del
 * labelo en el registro y la edición, #363), en el orden de la maqueta del
 * #361. Bicolor no está: el formulario solo lo enseña en una planta que ya lo
 * tiene, y la base no lo admite en el secundario ni en el labelo.
 */
export const FLOWER_COLOR_CHOICES = [
  'white',
  'cream',
  'yellow',
  'orange',
  'pink',
  'red',
  'lilac',
  'purple',
  'blue',
  'green',
  'brown',
] as const satisfies readonly FlowerColor[]

/** Un color que se ofrece para elegir (todos menos bicolor). */
export type FlowerColorChoice = (typeof FLOWER_COLOR_CHOICES)[number]

/**
 * Todos los colores, en el orden en que se listan (filtros del inventario):
 * los que se ofrecen y, al final, bicolor.
 */
export const FLOWER_COLOR_ORDER = [
  ...FLOWER_COLOR_CHOICES,
  'bicolor',
] as const satisfies readonly FlowerColor[]

/**
 * Patrones de la flor (plants.flower_pattern, texto con lista cerrada en la
 * restricción plants_flower_pattern_valid), en el orden de la maqueta.
 */
export const FLOWER_PATTERNS = [
  'solid',
  'spotted',
  'striped',
  'veined',
  'tessellated',
  'picotee',
  'gradient',
] as const

export type FlowerPattern = (typeof FLOWER_PATTERNS)[number]

/** Etiquetas de los patrones de la flor. */
export const FLOWER_PATTERN_LABEL = {
  solid: 'Uniforme',
  spotted: 'Manchado',
  striped: 'Rayado',
  veined: 'Veteado',
  tessellated: 'Reticulado',
  picotee: 'Borde contrastante',
  gradient: 'Degradado',
} as const satisfies Record<FlowerPattern, string>

/** Si `value` es un patrón de la lista (lo que llega de la base o de un borrador). */
export function isFlowerPattern(value: unknown): value is FlowerPattern {
  return (FLOWER_PATTERNS as readonly unknown[]).includes(value)
}

/** Etiquetas de los chips de tipo (enumerado plant_type). */
export const PLANT_TYPE_LABEL = {
  species: 'Especie',
  hybrid: 'Híbrido',
  unknown: 'No sé',
} as const satisfies Record<PlantType, string>

/** Estado de una planta, en singular (enumerado plant_status). */
export const PLANT_STATUS_LABEL = {
  active: 'Activa',
  lost: 'Perdida',
  gifted: 'Regalada',
} as const satisfies Record<PlantStatus, string>

/** Estado de validación del nombre (enumerado plant_validation). */
export const PLANT_VALIDATION_LABEL = {
  validated: 'Validada',
  pending: 'Por validar',
  unidentifiable: 'No identificable',
} as const satisfies Record<PlantValidation, string>
