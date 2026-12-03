import { describe, expect, it } from 'vitest'
import {
  cleanFlowerColorDetail,
  FLOWER_COLOR_SWATCH,
  flowerColorSummary,
  type FlowerColorValues,
} from './flower-color.ts'
import {
  FLOWER_COLOR_CHOICES,
  FLOWER_COLOR_LABEL,
  FLOWER_COLOR_ORDER,
  FLOWER_PATTERN_LABEL,
  FLOWER_PATTERNS,
  isFlowerPattern,
} from './labels.ts'
import { enumValues } from '../lib/database.ts'

const NONE: FlowerColorValues = {
  flowerColor: null,
  flowerSecondaryColor: null,
  flowerLipColor: null,
  flowerPattern: null,
  flowerColorDetail: null,
}

function summary(values: Partial<FlowerColorValues>): string | null {
  return flowerColorSummary({ ...NONE, ...values })
}

describe('flowerColorSummary (#363)', () => {
  it('el ejemplo completo de la maqueta', () => {
    expect(
      summary({
        flowerColor: 'yellow',
        flowerSecondaryColor: 'orange',
        flowerLipColor: 'purple',
        flowerPattern: 'spotted',
        flowerColorDetail: 'Manchas marrón rojizas',
      }),
    ).toBe(
      'Amarillo con naranja, labelo púrpura, manchado. Manchas marrón rojizas',
    )
  })

  it('con solo el principal, su nombre', () => {
    expect(summary({ flowerColor: 'yellow' })).toBe('Amarillo')
    expect(summary({ flowerColor: 'white' })).toBe('Blanco')
  })

  it('sin ningún valor no hay resumen', () => {
    expect(summary({})).toBeNull()
    expect(summary({ flowerColorDetail: '   ' })).toBeNull()
  })

  it('sin principal empieza por lo primero que haya, con mayúscula inicial', () => {
    expect(summary({ flowerLipColor: 'purple' })).toBe('Labelo púrpura')
    expect(summary({ flowerPattern: 'picotee' })).toBe('Borde contrastante')
    expect(
      summary({ flowerSecondaryColor: 'orange', flowerPattern: 'striped' }),
    ).toBe('Con naranja, rayado')
    expect(summary({ flowerColorDetail: 'manchas marrón' })).toBe(
      'Manchas marrón',
    )
  })

  it('el detalle va como frase aparte, limpio', () => {
    expect(
      summary({
        flowerColor: 'pink',
        flowerColorDetail: '  con  borde\nblanco ',
      }),
    ).toBe('Rosado. Con borde blanco')
    expect(
      summary({ flowerPattern: 'veined', flowerColorDetail: 'Venas rojas' }),
    ).toBe('Veteado. Venas rojas')
  })

  it('una planta con bicolor se sigue leyendo', () => {
    expect(summary({ flowerColor: 'bicolor', flowerLipColor: 'white' })).toBe(
      'Bicolor, labelo blanco',
    )
  })

  it('los colores de más de una palabra o con tilde van en minúscula tras el principal', () => {
    expect(
      summary({ flowerColor: 'cream', flowerSecondaryColor: 'brown' }),
    ).toBe('Crema con marrón')
    expect(
      summary({ flowerColor: 'lilac', flowerPattern: 'tessellated' }),
    ).toBe('Lila, reticulado')
  })
})

describe('cleanFlowerColorDetail', () => {
  it('quita los espacios sobrantes y los saltos de línea; vacío es null', () => {
    expect(cleanFlowerColorDetail('  Manchas \n\t marrón  ')).toBe(
      'Manchas marrón',
    )
    expect(cleanFlowerColorDetail('   ')).toBeNull()
    expect(cleanFlowerColorDetail('')).toBeNull()
    expect(cleanFlowerColorDetail(null)).toBeNull()
  })

  it('corta en 120 caracteres (puntos de código) sin dejar un espacio al final', () => {
    expect(cleanFlowerColorDetail('🌸'.repeat(130))).toBe('🌸'.repeat(120))
    expect(cleanFlowerColorDetail(`${'a'.repeat(119)} b`)).toBe('a'.repeat(119))
  })
})

describe('listas del color de la flor', () => {
  it('se ofrecen los once colores de la maqueta, en su orden, sin bicolor', () => {
    expect(
      FLOWER_COLOR_CHOICES.map((color) => FLOWER_COLOR_LABEL[color]),
    ).toEqual([
      'Blanco',
      'Crema',
      'Amarillo',
      'Naranja',
      'Rosado',
      'Rojo',
      'Lila',
      'Púrpura',
      'Azul',
      'Verde',
      'Marrón',
    ])
  })

  it('el orden de los filtros cubre todo el enumerado, bicolor al final', () => {
    expect([...FLOWER_COLOR_ORDER].sort()).toEqual(
      [...enumValues.flower_color].sort(),
    )
    expect(FLOWER_COLOR_ORDER.at(-1)).toBe('bicolor')
  })

  it('cada color tiene muestra', () => {
    for (const color of enumValues.flower_color) {
      expect(FLOWER_COLOR_SWATCH[color]).toBeTruthy()
    }
  })

  it('los siete patrones de la base, con su nombre', () => {
    expect(
      FLOWER_PATTERNS.map((pattern) => FLOWER_PATTERN_LABEL[pattern]),
    ).toEqual([
      'Uniforme',
      'Manchado',
      'Rayado',
      'Veteado',
      'Reticulado',
      'Borde contrastante',
      'Degradado',
    ])
    expect(isFlowerPattern('spotted')).toBe(true)
    expect(isFlowerPattern('dotted')).toBe(false)
    expect(isFlowerPattern(null)).toBe(false)
  })
})
