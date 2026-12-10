import type { FlowerColor } from '../lib/database.ts'
import { localDateString } from '../lib/localDate.ts'
import {
  FLOWER_COLOR_LABEL,
  FLOWER_PATTERN_LABEL,
  PLANT_STATUS_LABEL,
  PLANT_TYPE_LABEL,
  PLANT_VALIDATION_LABEL,
} from './labels.ts'
import type { CollectionPlant } from './model.ts'
import { groupByGenus } from './selectors.ts'

// Exportación del inventario a CSV (#17): una función pura que convierte la
// colección en memoria en el texto del archivo. No pide nada a la red.
//
// - Qué: todas las plantas del usuario, también las perdidas y regaladas, sin
//   importar los filtros ni la búsqueda (lo pide el issue: es una copia de la
//   colección, no de la pantalla).
// - Orden: por género (alfabético, sin tener en cuenta el "×") y, dentro de
//   cada género, por nombre mostrado; el mismo orden que la vista agrupada.
// - Formato: separador coma (el de la configuración regional de Perú; un
//   Excel configurado para España espera punto y coma), fin de línea CRLF
//   (RFC 4180), UTF-8 con marca de orden de bytes para que Excel muestre las
//   tildes, la ñ y el "×", y fechas "AAAA-MM-DD".
// - Escapado (RFC 4180): una celda con coma, comillas, salto de línea o
//   espacios al principio o al final va entre comillas, y cada comilla se
//   duplica.
// - Fórmulas: una celda que empieza por "=", "+", "-", "@", tabulador o
//   retorno de carro (también tras espacios) se neutraliza anteponiendo un
//   apóstrofo, la regla de OWASP contra la inyección de fórmulas: la hoja de
//   cálculo la trata como texto. El resto del valor queda intacto: un apodo
//   "-la pequeña" se exporta como "'-la pequeña" (sin el apóstrofo, Excel
//   lo tomaría por una fórmula y mostraría un error). Las fechas y los textos
//   fijos de la app nunca empiezan por esos caracteres.
// - Moderación (#379): no lleva si el equipo ocultó la planta de lo público
//   ni el motivo. El CSV es el inventario con lo que la persona registró, y
//   esas columnas no son datos suyos de la planta sino una decisión del
//   equipo sobre su colección pública (la prueba de columnas de la
//   privacidad las trata como técnicas); se ven en la app, en la tarjeta y
//   en la ficha.
// - Fotos: el archivo no lleva fotos ni rutas, solo "Foto en floración" (de la
//   principal) y "Número de fotos" (#184).
// - Columnas añadidas, siempre al final para no mover las de antes (una hoja
//   o una fórmula hecha con un archivo anterior sigue cuadrando): "Número de
//   fotos" (#184) y, desde el #265, "Identificador" ("CAT-012") y "Notas"
//   (con sus saltos de línea, entre comillas). El identificador iría mejor al
//   principio, pero moverlo descuadraría los archivos de quien ya exporta.

/** Marca de orden de bytes de UTF-8, al principio del archivo. */
export const BOM = '﻿'
export const SEPARATOR = ','
export const LINE_END = '\r\n'

interface Column {
  header: string
  value: (plant: CollectionPlant) => string
}

const text = (value: string | null): string => value ?? ''

/** Columnas del archivo, en orden: cabecera y valor de cada planta. */
export const CSV_COLUMNS: readonly Column[] = [
  {
    header: 'Nombre científico',
    value: (plant) => text(plant.species?.scientificName ?? null),
  },
  { header: 'Nombre ingresado', value: (plant) => plant.enteredName },
  { header: 'Género', value: (plant) => plant.genus.name },
  { header: 'Tipo', value: (plant) => PLANT_TYPE_LABEL[plant.type] },
  { header: 'Estado', value: (plant) => PLANT_STATUS_LABEL[plant.status] },
  {
    header: 'Validación',
    value: (plant) => PLANT_VALIDATION_LABEL[plant.validation],
  },
  { header: 'Fecha de adquisición', value: (plant) => plant.acquiredOn },
  { header: 'Origen', value: (plant) => text(plant.origin) },
  { header: 'Ubicación', value: (plant) => text(plant.location) },
  { header: 'Apodo', value: (plant) => text(plant.nickname) },
  {
    header: 'Color de flor',
    value: (plant) => colorLabel(plant.flowerColor),
  },
  {
    // De la foto principal (plant_photos.in_bloom, #186); vacío si la planta
    // no tiene foto.
    header: 'Foto en floración',
    value: (plant) =>
      plant.photoPath === null ? '' : plant.photoInBloom ? 'Sí' : 'No',
  },
  {
    header: 'Fecha de registro',
    value: (plant) => registeredOn(plant.createdAt),
  },
  {
    // #184: de 0 a 6. Al final, para no mover las columnas de antes: una hoja
    // o una fórmula hecha con un archivo anterior sigue cuadrando.
    header: 'Número de fotos',
    value: (plant) => String(plant.photoCount),
  },
  // #265: al final, por lo mismo. Vacío si no se conoce (una copia del
  // dispositivo anterior al #265) o si no hay notas.
  { header: 'Identificador', value: (plant) => text(plant.code) },
  { header: 'Notas', value: (plant) => text(plant.notes) },
  // #364: el resto del color de la flor, al final por lo mismo; el principal
  // es «Color de flor». Los nombres en español y el detalle tal cual.
  {
    header: 'Color secundario',
    value: (plant) => colorLabel(plant.flowerSecondaryColor),
  },
  {
    header: 'Color del labelo',
    value: (plant) => colorLabel(plant.flowerLipColor),
  },
  {
    header: 'Patrón',
    value: (plant) =>
      plant.flowerPattern === null
        ? ''
        : FLOWER_PATTERN_LABEL[plant.flowerPattern],
  },
  {
    header: 'Detalle de color',
    value: (plant) => text(plant.flowerColorDetail),
  },
]

function colorLabel(color: FlowerColor | null): string {
  return color === null ? '' : FLOWER_COLOR_LABEL[color]
}

// La fecha de alta es un instante con zona: se exporta el día que veía el
// usuario en su dispositivo, como la de adquisición.
function registeredOn(createdAt: string): string {
  const date = new Date(createdAt)
  return Number.isNaN(date.getTime()) ? '' : localDateString(date)
}

const FORMULA_START = /^\s*[=+\-@]|^[\t\r]/

/** Antepone un apóstrofo a lo que una hoja de cálculo tomaría por fórmula. */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value
}

const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/

/** Una celda lista para el archivo: neutralizada y escapada. */
export function csvCell(value: string): string {
  const safe = neutralizeFormula(value)
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function csvRow(values: readonly string[]): string {
  return values.map(csvCell).join(SEPARATOR)
}

/** Las plantas en el orden del archivo: por género y por nombre. */
export function exportOrder(
  plants: readonly CollectionPlant[],
): CollectionPlant[] {
  return groupByGenus(plants, { includeInactive: true }).flatMap(
    (group) => group.plants,
  )
}

/**
 * Texto completo del CSV: marca de orden de bytes, cabecera y una fila por
 * planta (todas, también las dadas de baja), cada línea terminada en CRLF.
 */
export function inventoryCsv(plants: readonly CollectionPlant[]): string {
  const lines = [
    csvRow(CSV_COLUMNS.map((column) => column.header)),
    ...exportOrder(plants).map((plant) =>
      csvRow(CSV_COLUMNS.map((column) => column.value(plant))),
    ),
  ]
  return BOM + lines.join(LINE_END) + LINE_END
}

/** Nombre del archivo con la fecha local: "orqui-app-coleccion-2026-11-21.csv". */
export function exportFileName(date: Date = new Date()): string {
  return `orqui-app-coleccion-${localDateString(date)}.csv`
}
