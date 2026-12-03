import { cleanFlowerColorDetail } from '../collection/flower-color.ts'
import type { FlowerPattern } from '../collection/labels.ts'
import type { CollectionPlant } from '../collection/model.ts'
import type {
  FlowerColor,
  PlantInsert,
  PlantType,
  PlantUpdate,
  SpeciesType,
} from '../lib/database.ts'
import { isCalendarDate } from '../lib/localDate.ts'
import { PLANT_FORM_ERROR_TEXT } from './texts.ts'

// Estado del formulario de registro (#85), sin React: un solo objeto con lo
// que lleva el formulario, un reductor con las acciones que lo cambian, la
// validación y la fila que se envía a la base. PlantForm.tsx lo usa con
// useReducer.
//
// Pensado para crecer sin rehacerlo:
// - #86 (origen, "Más detalles" y borrador): origen, ubicación, apodo, color
//   de flor y "foto en floración" están en PlantFormValues; el borrador
//   (draft.ts) guarda PlantFormValues entero y PlantForm lo usa como estado
//   inicial al montarse; "restored" sirve para descartarlo y empezar de cero.
// - #87 (foto): la foto pendiente es un archivo, no un dato de la fila; vive
//   junto a este estado y se sube después de guardar la planta. Con ella se
//   muestra la casilla de `photoInBloom`, que viaja en el borrador y se guarda
//   en la fila de plant_photos de la principal, no en plants (#186).
// - #88 (aviso de duplicado): depende solo de `species`.
// - #12 (nombre por validar): isPendingName() dice cuándo se guardará sin
//   especie.

/** Topes de longitud de la base (restricción plants_entered_name_valid). */
export const PLANT_NAME_MAX_LENGTH = 200

/**
 * Tope de origen, ubicación y apodo (restricciones plants_origin_valid,
 * plants_location_valid y plants_nickname_valid).
 */
export const PLANT_TEXT_MAX_LENGTH = 120

/** Un género del catálogo. */
export interface FormGenus {
  id: string
  name: string
}

/** Especie del catálogo elegida en el autocompletado. */
export interface FormSpecies {
  id: string
  scientificName: string
  genus: FormGenus
  type: SpeciesType
}

export interface PlantFormValues {
  /** Texto del campo de nombre, tal como está escrito. */
  name: string
  /**
   * Especie enlazada: la elegida en el autocompletado. Mientras la haya, el
   * género y el tipo son los suyos y no se pueden cambiar. Cambiar el texto
   * del nombre la desenlaza.
   */
  species: FormSpecies | null
  /** Género elegido; null si aún no hay ninguno (por ejemplo, con "Otro" abierto). */
  genus: FormGenus | null
  /** Buscador de géneros ("Otro") abierto. */
  otherGenusOpen: boolean
  type: PlantType | null
  /** Fecha de adquisición, "AAAA-MM-DD" ('' si se borró). */
  acquiredOn: string
  /** Tienda, vivero o intercambio, tal como está escrito ('' si no hay). */
  origin: string
  /** "Más detalles": dónde está en casa ('' si no hay). */
  location: string
  /** "Más detalles": apodo o etiqueta ('' si no hay). */
  nickname: string
  /**
   * "Más detalles", bloque «Color de la flor» (#363): el principal; null si
   * no se indica. Bicolor solo llega de una planta o un borrador anteriores
   * al #361: ya no se ofrece, pero se conserva si no se cambia.
   */
  flowerColor: FlowerColor | null
  /** Color secundario; null si no se indica. */
  flowerSecondaryColor: FlowerColor | null
  /** Color del labelo; null si no se indica. */
  flowerLipColor: FlowerColor | null
  /** Patrón; null si no se indica. */
  flowerPattern: FlowerPattern | null
  /** Detalle de color, tal como está escrito ('' si no hay). */
  flowerColorDetail: string
  /**
   * Si la foto principal es en floración. Sin foto no tiene sentido: la
   * casilla llega con la foto (#87); hasta entonces es siempre false. No va
   * en la fila de plants: se guarda con la foto (plant_photos.in_bloom, #186).
   */
  photoInBloom: boolean
}

export type PlantFormField =
  'name' | 'genus' | 'type' | 'acquiredOn' | 'origin' | 'location' | 'nickname'

/** Campos de texto opcionales con tope de PLANT_TEXT_MAX_LENGTH. */
export type PlantOptionalTextField = 'origin' | 'location' | 'nickname'

/** Los tres colores del bloque «Color de la flor». */
export type FlowerColorField =
  'flowerColor' | 'flowerSecondaryColor' | 'flowerLipColor'

export type PlantFormErrors = Partial<Record<PlantFormField, string>>

export type PlantFormAction =
  | { type: 'nameChanged'; name: string }
  /** Elegir una especie: la enlaza y pone su nombre aceptado en el campo. */
  | { type: 'speciesSelected'; species: FormSpecies }
  /**
   * El enlace automático del nombre exacto (#280), calculado para el texto
   * `name`. Si el texto ya cambió, no hace nada: llegó tarde (#319). Con
   * `keepName` (la persona está escribiendo en el campo) no le cambia lo
   * tecleado; el nombre aceptado se pone al salir del campo y es el que se
   * guarda (savedPlantName).
   */
  | {
      type: 'speciesMatched'
      species: FormSpecies
      name: string
      keepName: boolean
    }
  | { type: 'genusSelected'; genus: FormGenus }
  /**
   * Género deducido de la primera palabra de un nombre libre (#280), o null
   * para quitar el que se dedujo. No toca una especie enlazada ni "Otro".
   */
  | { type: 'genusDeduced'; genus: FormGenus | null }
  | { type: 'otherGenusToggled' }
  | { type: 'typeSelected'; plantType: PlantType }
  | { type: 'acquiredOnChanged'; acquiredOn: string }
  | { type: 'textChanged'; field: PlantOptionalTextField; value: string }
  /** Elegir un color del bloque «Color de la flor»; null es «Sin definir». */
  | {
      type: 'flowerColorChanged'
      field: FlowerColorField
      flowerColor: FlowerColor | null
    }
  /** Elegir el patrón; null es «Sin definir». */
  | { type: 'flowerPatternChanged'; flowerPattern: FlowerPattern | null }
  | { type: 'flowerColorDetailChanged'; flowerColorDetail: string }
  | { type: 'photoInBloomChanged'; photoInBloom: boolean }
  /** Sustituye todo el estado; por ejemplo, al descartar el borrador (#86). */
  | { type: 'restored'; values: PlantFormValues }

/** Formulario vacío con la fecha de adquisición en `today` (fecha local). */
export function initialPlantFormValues(today: string): PlantFormValues {
  return {
    name: '',
    species: null,
    genus: null,
    otherGenusOpen: false,
    type: null,
    acquiredOn: today,
    origin: '',
    location: '',
    nickname: '',
    flowerColor: null,
    flowerSecondaryColor: null,
    flowerLipColor: null,
    flowerPattern: null,
    flowerColorDetail: '',
    photoInBloom: false,
  }
}

export function plantFormReducer(
  state: PlantFormValues,
  action: PlantFormAction,
): PlantFormValues {
  const locked = state.species !== null
  switch (action.type) {
    case 'nameChanged':
      // Cualquier cambio del texto desenlaza la especie; el género y el tipo
      // se quedan como estaban (los de la especie) y vuelven a ser editables.
      return { ...state, name: action.name, species: null }
    case 'speciesSelected':
      return {
        ...state,
        name: action.species.scientificName,
        species: action.species,
        genus: action.species.genus,
        type: action.species.type,
        otherGenusOpen: false,
      }
    case 'speciesMatched':
      if (state.name !== action.name) return state
      return {
        ...plantFormReducer(state, {
          type: 'speciesSelected',
          species: action.species,
        }),
        name: action.keepName ? state.name : action.species.scientificName,
      }
    case 'genusSelected':
      if (locked) return state
      return { ...state, genus: action.genus, otherGenusOpen: false }
    case 'genusDeduced':
      if (locked || state.otherGenusOpen) return state
      return { ...state, genus: action.genus }
    case 'otherGenusToggled':
      if (locked) return state
      // Abrir "Otro" quita el género elegido: hay que buscar uno. Cerrarlo
      // sin elegir deja el género sin elegir.
      return state.otherGenusOpen
        ? { ...state, otherGenusOpen: false }
        : { ...state, otherGenusOpen: true, genus: null }
    case 'typeSelected':
      if (locked) return state
      return { ...state, type: action.plantType }
    case 'acquiredOnChanged':
      return { ...state, acquiredOn: action.acquiredOn }
    case 'textChanged':
      return { ...state, [action.field]: action.value }
    case 'flowerColorChanged':
      return { ...state, [action.field]: action.flowerColor }
    case 'flowerPatternChanged':
      return { ...state, flowerPattern: action.flowerPattern }
    case 'flowerColorDetailChanged':
      return { ...state, flowerColorDetail: action.flowerColorDetail }
    case 'photoInBloomChanged':
      return { ...state, photoInBloom: action.photoInBloom }
    case 'restored':
      return action.values
  }
}

/**
 * Nombre como se guarda: sin espacios en los extremos y con los de dentro
 * reducidos a uno.
 */
export function normalizePlantName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/**
 * El nombre que se guarda (entered_name): con una especie enlazada, su nombre
 * aceptado, aunque el campo aún muestre lo que se tecleó (#319); si no, el
 * escrito, normalizado.
 */
export function savedPlantName(values: PlantFormValues): string {
  return values.species?.scientificName ?? normalizePlantName(values.name)
}

/** Longitud en caracteres (puntos de código), como char_length en Postgres. */
function characterCount(text: string): number {
  return [...text].length
}

/** Si se guardará sin especie del catálogo, como "nombre por validar" (#12). */
export function isPendingName(values: PlantFormValues): boolean {
  return values.species === null && normalizePlantName(values.name) !== ''
}

/** Si el bloque «Color de la flor» tiene algún valor. */
export function hasFlowerColorValues(values: PlantFormValues): boolean {
  return values.flowerColor !== null || hasFlowerColorDetails(values)
}

/**
 * Si los «Detalles opcionales» del color (secundario, labelo, patrón y
 * detalle) tienen algún valor: con alguno, la sección se abre al empezar.
 */
export function hasFlowerColorDetails(values: PlantFormValues): boolean {
  return (
    values.flowerSecondaryColor !== null ||
    values.flowerLipColor !== null ||
    values.flowerPattern !== null ||
    values.flowerColorDetail.trim() !== ''
  )
}

/** Si hay algo que se perdería al salir sin guardar. */
export function isPlantFormDirty(
  values: PlantFormValues,
  initial: PlantFormValues,
): boolean {
  return (
    values.name.trim() !== '' ||
    values.genus !== null ||
    values.otherGenusOpen ||
    values.type !== null ||
    values.acquiredOn !== initial.acquiredOn ||
    values.origin.trim() !== '' ||
    values.location.trim() !== '' ||
    values.nickname.trim() !== '' ||
    hasFlowerColorValues(values) ||
    values.photoInBloom
  )
}

/**
 * Errores del formulario, por campo. `today` es la fecha local de hoy: la de
 * adquisición no puede ser posterior.
 */
export function validatePlantForm(
  values: PlantFormValues,
  today: string,
): PlantFormErrors {
  const errors: PlantFormErrors = {}
  const name = normalizePlantName(values.name)
  if (name === '') errors.name = PLANT_FORM_ERROR_TEXT.nameMissing
  else if (characterCount(name) > PLANT_NAME_MAX_LENGTH) {
    errors.name = PLANT_FORM_ERROR_TEXT.nameTooLong
  }

  if (values.genus === null) {
    errors.genus = values.otherGenusOpen
      ? PLANT_FORM_ERROR_TEXT.genusNotFound
      : PLANT_FORM_ERROR_TEXT.genusMissing
  }

  if (values.type === null) errors.type = PLANT_FORM_ERROR_TEXT.typeMissing

  if (values.acquiredOn === '') {
    errors.acquiredOn = PLANT_FORM_ERROR_TEXT.dateMissing
  } else if (!isCalendarDate(values.acquiredOn)) {
    errors.acquiredOn = PLANT_FORM_ERROR_TEXT.dateInvalid
  } else if (values.acquiredOn > today) {
    // Las dos van en "AAAA-MM-DD": el orden del texto es el de las fechas.
    errors.acquiredOn = PLANT_FORM_ERROR_TEXT.dateFuture
  }

  // Opcionales: vacíos no dan error (se guardan como null). El campo ya corta
  // en 120 unidades de UTF-16, que nunca son más de 120 caracteres; esto cubre
  // lo que llega por otra vía (un borrador restaurado).
  for (const field of ['origin', 'location', 'nickname'] as const) {
    if (
      characterCount(normalizePlantName(values[field])) > PLANT_TEXT_MAX_LENGTH
    ) {
      errors[field] = PLANT_FORM_ERROR_TEXT.textTooLong
    }
  }
  return errors
}

/**
 * Lo que se inserta en plants. Nunca lleva `validation` (el usuario no puede
 * escribirla; la pone la base) ni `user_id` (la base toma el del token).
 */
export type NewPlantInsert = Required<
  Pick<PlantInsert, 'id' | 'entered_name' | 'genus_id' | 'type' | 'acquired_on'>
> &
  Pick<
    PlantInsert,
    | 'species_id'
    | 'origin'
    | 'location'
    | 'nickname'
    | 'flower_color'
    | 'flower_secondary_color'
    | 'flower_lip_color'
    | 'flower_pattern'
    | 'flower_color_detail'
  >

/**
 * Fila para insertar a partir de un formulario ya validado. `id` lo genera la
 * app para que reintentar un guardado no cree dos plantas (ver save-plant.ts).
 *
 * Con especie, el género y el tipo los vuelve a poner el disparador de la base
 * con los de la especie; se envían igual porque las columnas son obligatorias.
 *
 * Los opcionales solo van si tienen valor (sin espacios sobrantes): vacíos,
 * la base los deja en null, que es "sin dato". Así una planta registrada sin
 * tocar el color se envía igual que antes del #363.
 *
 * "En floración" no va (#186): es de la foto principal y se guarda en su
 * fila de plant_photos al subirla (PlantForm, runPhotoPhase). La app no
 * escribe plants.photo_in_bloom, que la base mantiene solo como copia de la
 * principal para las versiones anteriores.
 */
export function toPlantInsert(
  values: PlantFormValues,
  id: string,
): NewPlantInsert {
  if (values.genus === null || values.type === null) {
    throw new Error('El formulario no está completo: valídalo antes.')
  }
  const insert: NewPlantInsert = {
    id,
    entered_name: savedPlantName(values),
    genus_id: values.genus.id,
    type: values.type,
    acquired_on: values.acquiredOn,
  }
  if (values.species !== null) insert.species_id = values.species.id
  const origin = normalizePlantName(values.origin)
  if (origin !== '') insert.origin = origin
  const location = normalizePlantName(values.location)
  if (location !== '') insert.location = location
  const nickname = normalizePlantName(values.nickname)
  if (nickname !== '') insert.nickname = nickname
  if (values.flowerColor !== null) insert.flower_color = values.flowerColor
  if (values.flowerSecondaryColor !== null) {
    insert.flower_secondary_color = values.flowerSecondaryColor
  }
  if (values.flowerLipColor !== null) {
    insert.flower_lip_color = values.flowerLipColor
  }
  if (values.flowerPattern !== null) {
    insert.flower_pattern = values.flowerPattern
  }
  const flowerColorDetail = cleanFlowerColorDetail(values.flowerColorDetail)
  if (flowerColorDetail !== null) {
    insert.flower_color_detail = flowerColorDetail
  }
  return insert
}

// Edición (#16) ------------------------------------------------------------
//
// El mismo formulario edita una planta ya guardada: se precarga con sus datos
// (plantFormValuesFrom, que entra con la acción "restored" o como estado
// inicial) y al guardar se envía solo lo que cambió (plantPatch).

/** Formulario con los datos de una planta de la colección, para editarla. */
export function plantFormValuesFrom(plant: CollectionPlant): PlantFormValues {
  return {
    // Enlazada, el campo muestra el nombre de la especie, como al elegirla en
    // el registro; si no, el que escribió la persona.
    name: plant.species?.scientificName ?? plant.enteredName,
    species: plant.species
      ? {
          id: plant.species.id,
          scientificName: plant.species.scientificName,
          genus: { id: plant.genus.id, name: plant.genus.name },
          type: plant.species.type,
        }
      : null,
    genus: { id: plant.genus.id, name: plant.genus.name },
    otherGenusOpen: false,
    type: plant.type,
    acquiredOn: plant.acquiredOn,
    origin: plant.origin ?? '',
    location: plant.location ?? '',
    nickname: plant.nickname ?? '',
    flowerColor: plant.flowerColor,
    flowerSecondaryColor: plant.flowerSecondaryColor,
    flowerLipColor: plant.flowerLipColor,
    flowerPattern: plant.flowerPattern,
    flowerColorDetail: plant.flowerColorDetail ?? '',
    photoInBloom: plant.photoInBloom,
  }
}

/**
 * Columnas que la edición puede cambiar. Como en la inserción, nunca lleva
 * `validation` ni `user_id`: al quitar la especie, el disparador de la base
 * devuelve la planta a "por validar" (y con especie, pone su género y su tipo).
 * Tampoco "en floración", que es de cada foto (plant_photos.in_bloom, #186):
 * la edición lo cambia en Gestionar fotos.
 * `notes` (#266) no sale del formulario del registro: la edición la añade
 * aparte (editing/EditPlantForm.tsx).
 */
export type PlantPatch = Partial<
  Pick<
    PlantUpdate,
    | 'notes'
    | 'entered_name'
    | 'species_id'
    | 'genus_id'
    | 'type'
    | 'acquired_on'
    | 'origin'
    | 'location'
    | 'nickname'
    | 'flower_color'
    | 'flower_secondary_color'
    | 'flower_lip_color'
    | 'flower_pattern'
    | 'flower_color_detail'
  >
>

// Las notas no salen del formulario del registro (ver PlantPatch).
type PlantPatchColumn = Exclude<keyof PlantPatch, 'notes'>

/** Todas las columnas editables de un formulario ya validado; vacío es null. */
function toPlantColumns(
  values: PlantFormValues,
): Required<{ [Column in PlantPatchColumn]: PlantPatch[Column] }> {
  const optional = (text: string) => {
    const normalized = normalizePlantName(text)
    return normalized === '' ? null : normalized
  }
  return {
    entered_name: savedPlantName(values),
    species_id: values.species?.id ?? null,
    genus_id: values.genus?.id,
    type: values.type ?? undefined,
    acquired_on: values.acquiredOn,
    origin: optional(values.origin),
    location: optional(values.location),
    nickname: optional(values.nickname),
    flower_color: values.flowerColor,
    flower_secondary_color: values.flowerSecondaryColor,
    flower_lip_color: values.flowerLipColor,
    flower_pattern: values.flowerPattern,
    flower_color_detail: cleanFlowerColorDetail(values.flowerColorDetail),
  }
}

const PATCH_COLUMNS: readonly PlantPatchColumn[] = [
  'entered_name',
  'species_id',
  'genus_id',
  'type',
  'acquired_on',
  'origin',
  'location',
  'nickname',
  'flower_color',
  'flower_secondary_color',
  'flower_lip_color',
  'flower_pattern',
  'flower_color_detail',
]

/**
 * Lo que cambió entre el formulario con el que se abrió la edición (`initial`)
 * y el actual, como actualización parcial de plants. Vacío si no cambió nada.
 * Cambiar solo el apodo envía solo el apodo: ni la especie ni la foto.
 */
export function plantPatch(
  values: PlantFormValues,
  initial: PlantFormValues,
): PlantPatch {
  const next = toPlantColumns(values)
  const before = toPlantColumns(initial)
  const patch: PlantPatch = {}
  for (const column of PATCH_COLUMNS) {
    if (next[column] !== before[column] && next[column] !== undefined) {
      Object.assign(patch, { [column]: next[column] })
    }
  }
  return patch
}

/**
 * Si se quitará el enlace con una especie al guardar: la planta estaba
 * enlazada y el nombre ya no lo está. La base la devolverá a "por validar".
 */
export function unlinksSpecies(
  values: PlantFormValues,
  initial: PlantFormValues,
): boolean {
  return initial.species !== null && values.species === null
}
