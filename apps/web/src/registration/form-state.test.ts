import { describe, expect, it } from 'vitest'
import {
  initialPlantFormValues,
  isPendingName,
  isPlantFormDirty,
  plantFormReducer,
  plantFormValuesFrom,
  plantPatch,
  toPlantInsert,
  unlinksSpecies,
  validatePlantForm,
  type FormSpecies,
  type PlantFormValues,
} from './form-state.ts'
import { plant } from '../test/collection.ts'
import { PLANT_FORM_ERROR_TEXT } from './texts.ts'

const TODAY = '2026-11-21'
const PHAL = { id: 'genus-phal', name: 'Phalaenopsis' }
const CATT = { id: 'genus-catt', name: 'Cattleya' }
const AMABILIS: FormSpecies = {
  id: 'species-amabilis',
  scientificName: 'Phalaenopsis amabilis',
  genus: PHAL,
  type: 'species',
}

function filled(overrides: Partial<PlantFormValues> = {}): PlantFormValues {
  return {
    ...initialPlantFormValues(TODAY),
    name: 'Phalaenopsis amabilis',
    genus: PHAL,
    type: 'species',
    ...overrides,
  }
}

describe('plantFormReducer', () => {
  it('elegir una especie pone su nombre, su género y su tipo', () => {
    const state = plantFormReducer(
      { ...initialPlantFormValues(TODAY), name: 'phal amab', type: 'unknown' },
      { type: 'speciesSelected', species: AMABILIS },
    )
    expect(state).toMatchObject({
      name: 'Phalaenopsis amabilis',
      species: AMABILIS,
      genus: PHAL,
      type: 'species',
    })
  })

  it('el enlace automático con keepName (#319) conserva lo tecleado y marca género y tipo', () => {
    const start = {
      ...initialPlantFormValues(TODAY),
      name: 'phalaenopsis amabilis ',
    }
    const matched = {
      type: 'speciesMatched',
      species: AMABILIS,
      name: 'phalaenopsis amabilis ',
    } as const
    expect(
      plantFormReducer(start, { ...matched, keepName: true }),
    ).toMatchObject({
      name: 'phalaenopsis amabilis ',
      species: AMABILIS,
      genus: PHAL,
      type: 'species',
    })
    // Sin keepName (el foco fuera del campo), pone el nombre aceptado.
    expect(
      plantFormReducer(start, { ...matched, keepName: false }),
    ).toMatchObject({ name: 'Phalaenopsis amabilis', species: AMABILIS })
  })

  it('el enlace automático de un texto que ya cambió no hace nada (#319)', () => {
    const typed = plantFormReducer(
      { ...initialPlantFormValues(TODAY), name: 'Phalaenopsis amabilis ' },
      { type: 'nameChanged', name: 'Phalaenopsis amabilis x' },
    )
    for (const keepName of [true, false]) {
      expect(
        plantFormReducer(typed, {
          type: 'speciesMatched',
          species: AMABILIS,
          name: 'Phalaenopsis amabilis ',
          keepName,
        }),
      ).toBe(typed)
    }
  })

  it('con una especie elegida, el género y el tipo no cambian', () => {
    let state = plantFormReducer(initialPlantFormValues(TODAY), {
      type: 'speciesSelected',
      species: AMABILIS,
    })
    state = plantFormReducer(state, { type: 'genusSelected', genus: CATT })
    state = plantFormReducer(state, {
      type: 'typeSelected',
      plantType: 'hybrid',
    })
    state = plantFormReducer(state, { type: 'otherGenusToggled' })
    expect(state).toMatchObject({
      genus: PHAL,
      type: 'species',
      otherGenusOpen: false,
    })
  })

  it('cambiar el nombre desenlaza la especie y conserva género y tipo', () => {
    let state = plantFormReducer(initialPlantFormValues(TODAY), {
      type: 'speciesSelected',
      species: AMABILIS,
    })
    state = plantFormReducer(state, {
      type: 'nameChanged',
      name: 'Phalaenopsis amabili',
    })
    expect(state).toMatchObject({ species: null, genus: PHAL, type: 'species' })
    state = plantFormReducer(state, { type: 'genusSelected', genus: CATT })
    expect(state.genus).toBe(CATT)
  })

  it('abrir "Otro" quita el género elegido; elegir uno lo cierra', () => {
    let state = filled()
    state = plantFormReducer(state, { type: 'otherGenusToggled' })
    expect(state).toMatchObject({ otherGenusOpen: true, genus: null })
    state = plantFormReducer(state, { type: 'genusSelected', genus: CATT })
    expect(state).toMatchObject({ otherGenusOpen: false, genus: CATT })
  })

  it('cada color de la flor cambia su campo y «Sin definir» lo quita (#363)', () => {
    let state = plantFormReducer(filled(), {
      type: 'flowerColorChanged',
      field: 'flowerColor',
      flowerColor: 'pink',
    })
    state = plantFormReducer(state, {
      type: 'flowerColorChanged',
      field: 'flowerSecondaryColor',
      flowerColor: 'orange',
    })
    state = plantFormReducer(state, {
      type: 'flowerColorChanged',
      field: 'flowerLipColor',
      flowerColor: 'purple',
    })
    state = plantFormReducer(state, {
      type: 'flowerPatternChanged',
      flowerPattern: 'spotted',
    })
    state = plantFormReducer(state, {
      type: 'flowerColorDetailChanged',
      flowerColorDetail: 'Manchas',
    })
    expect(state).toMatchObject({
      flowerColor: 'pink',
      flowerSecondaryColor: 'orange',
      flowerLipColor: 'purple',
      flowerPattern: 'spotted',
      flowerColorDetail: 'Manchas',
    })
    state = plantFormReducer(state, {
      type: 'flowerColorChanged',
      field: 'flowerColor',
      flowerColor: null,
    })
    state = plantFormReducer(state, {
      type: 'flowerPatternChanged',
      flowerPattern: null,
    })
    expect(state).toMatchObject({
      flowerColor: null,
      flowerSecondaryColor: 'orange',
      flowerPattern: null,
    })
  })

  it('los textos opcionales cambian cada uno su campo', () => {
    const state = plantFormReducer(filled(), {
      type: 'textChanged',
      field: 'location',
      value: 'Balcón',
    })
    expect(state).toMatchObject({
      location: 'Balcón',
      origin: '',
      nickname: '',
    })
  })
})

describe('validatePlantForm', () => {
  it('un formulario completo no tiene errores', () => {
    expect(validatePlantForm(filled(), TODAY)).toEqual({})
  })

  it('exige los cuatro campos', () => {
    expect(
      validatePlantForm({ ...initialPlantFormValues(''), name: '   ' }, TODAY),
    ).toEqual({
      name: PLANT_FORM_ERROR_TEXT.nameMissing,
      genus: PLANT_FORM_ERROR_TEXT.genusMissing,
      type: PLANT_FORM_ERROR_TEXT.typeMissing,
      acquiredOn: PLANT_FORM_ERROR_TEXT.dateMissing,
    })
  })

  it('con "Otro" abierto pide buscar un género', () => {
    expect(
      validatePlantForm(filled({ genus: null, otherGenusOpen: true }), TODAY)
        .genus,
    ).toBe(PLANT_FORM_ERROR_TEXT.genusNotFound)
  })

  it('el nombre tiene un tope de 200 caracteres, contados sin espacios sobrantes', () => {
    const name200 = 'a'.repeat(200)
    expect(
      validatePlantForm(filled({ name: `  ${name200}  ` }), TODAY),
    ).toEqual({})
    expect(validatePlantForm(filled({ name: `${name200}b` }), TODAY).name).toBe(
      PLANT_FORM_ERROR_TEXT.nameTooLong,
    )
    // Cuenta caracteres, no unidades de UTF-16.
    expect(
      validatePlantForm(filled({ name: '🌸'.repeat(200) }), TODAY),
    ).toEqual({})
  })

  it('origen, ubicación y apodo: opcionales, con tope de 120 caracteres', () => {
    expect(validatePlantForm(filled(), TODAY)).toEqual({})
    const text120 = 'a'.repeat(120)
    expect(
      validatePlantForm(
        filled({
          origin: text120,
          location: ` ${text120} `,
          nickname: '🌸'.repeat(120),
        }),
        TODAY,
      ),
    ).toEqual({})
    expect(
      validatePlantForm(
        filled({
          origin: `${text120}b`,
          location: `${text120}b`,
          nickname: `${text120}b`,
        }),
        TODAY,
      ),
    ).toEqual({
      origin: PLANT_FORM_ERROR_TEXT.textTooLong,
      location: PLANT_FORM_ERROR_TEXT.textTooLong,
      nickname: PLANT_FORM_ERROR_TEXT.textTooLong,
    })
  })

  it('rechaza fechas futuras y fechas que no existen', () => {
    expect(
      validatePlantForm(filled({ acquiredOn: '2026-11-22' }), TODAY).acquiredOn,
    ).toBe(PLANT_FORM_ERROR_TEXT.dateFuture)
    expect(
      validatePlantForm(filled({ acquiredOn: '2026-02-30' }), TODAY).acquiredOn,
    ).toBe(PLANT_FORM_ERROR_TEXT.dateInvalid)
    expect(validatePlantForm(filled({ acquiredOn: TODAY }), TODAY)).toEqual({})
    expect(
      validatePlantForm(filled({ acquiredOn: '2019-05-01' }), TODAY),
    ).toEqual({})
  })
})

describe('toPlantInsert', () => {
  it('con especie envía species_id y nunca validation ni user_id', () => {
    const values = plantFormReducer(initialPlantFormValues(TODAY), {
      type: 'speciesSelected',
      species: AMABILIS,
    })
    expect(toPlantInsert(values, 'id-1')).toEqual({
      id: 'id-1',
      entered_name: 'Phalaenopsis amabilis',
      genus_id: PHAL.id,
      type: 'species',
      acquired_on: TODAY,
      species_id: AMABILIS.id,
    })
  })

  it('enlazada sin reescribir el campo (#319), guarda el nombre aceptado', () => {
    const values = plantFormReducer(
      { ...initialPlantFormValues(TODAY), name: '  PHALÁENOPSIS amabilis ' },
      {
        type: 'speciesMatched',
        species: AMABILIS,
        name: '  PHALÁENOPSIS amabilis ',
        keepName: true,
      },
    )
    expect(toPlantInsert(values, 'id-1')).toMatchObject({
      entered_name: 'Phalaenopsis amabilis',
      species_id: AMABILIS.id,
    })
  })

  it('sin especie, el nombre libre va limpio y sin species_id', () => {
    const insert = toPlantInsert(
      filled({ name: '  La   naranja del mercado ', type: 'unknown' }),
      'id-2',
    )
    expect(insert).toEqual({
      id: 'id-2',
      entered_name: 'La naranja del mercado',
      genus_id: PHAL.id,
      type: 'unknown',
      acquired_on: TODAY,
    })
    expect(insert).not.toHaveProperty('validation')
    expect(insert).not.toHaveProperty('user_id')
  })

  it('los opcionales van limpios y solo si tienen valor; "en floración" no va en la planta (#186)', () => {
    expect(
      toPlantInsert(
        filled({
          origin: '  Vivero   Sol ',
          location: 'Balcón',
          nickname: '   ',
          flowerColor: 'yellow',
          photoInBloom: true,
        }),
        'id-3',
      ),
    ).toEqual({
      id: 'id-3',
      entered_name: 'Phalaenopsis amabilis',
      genus_id: PHAL.id,
      type: 'species',
      acquired_on: TODAY,
      origin: 'Vivero Sol',
      location: 'Balcón',
      flower_color: 'yellow',
    })
  })

  it('el color de la flor va entero, con el detalle limpio (#363)', () => {
    expect(
      toPlantInsert(
        filled({
          flowerColor: 'yellow',
          flowerSecondaryColor: 'orange',
          flowerLipColor: 'purple',
          flowerPattern: 'spotted',
          flowerColorDetail: '  Manchas \n marrón   rojizas ',
        }),
        'id-4',
      ),
    ).toMatchObject({
      flower_color: 'yellow',
      flower_secondary_color: 'orange',
      flower_lip_color: 'purple',
      flower_pattern: 'spotted',
      flower_color_detail: 'Manchas marrón rojizas',
    })
  })

  it('sin tocar el color no se envía ninguna de sus columnas (#363)', () => {
    const insert = toPlantInsert(filled({ flowerColorDetail: '   ' }), 'id-5')
    for (const column of [
      'flower_color',
      'flower_secondary_color',
      'flower_lip_color',
      'flower_pattern',
      'flower_color_detail',
    ]) {
      expect(insert).not.toHaveProperty(column)
    }
  })

  it('un detalle de más de 120 caracteres se corta (llega de un borrador) (#363)', () => {
    const insert = toPlantInsert(
      filled({ flowerColorDetail: `${'a'.repeat(119)} bcd` }),
      'id-6',
    )
    expect(insert.flower_color_detail).toBe('a'.repeat(119))
  })
})

describe('isPendingName e isPlantFormDirty', () => {
  it('un nombre sin especie queda por validar', () => {
    expect(isPendingName(filled())).toBe(true)
    expect(isPendingName(filled({ species: AMABILIS }))).toBe(false)
    expect(isPendingName(filled({ name: '  ' }))).toBe(false)
  })

  it('el formulario recién abierto no tiene cambios', () => {
    const initial = initialPlantFormValues(TODAY)
    expect(isPlantFormDirty(initial, initial)).toBe(false)
    expect(isPlantFormDirty({ ...initial, name: ' ' }, initial)).toBe(false)
    expect(isPlantFormDirty({ ...initial, type: 'hybrid' }, initial)).toBe(true)
    expect(
      isPlantFormDirty({ ...initial, acquiredOn: '2026-11-01' }, initial),
    ).toBe(true)
    expect(isPlantFormDirty({ ...initial, origin: '  ' }, initial)).toBe(false)
    expect(isPlantFormDirty({ ...initial, origin: 'Feria' }, initial)).toBe(
      true,
    )
    expect(isPlantFormDirty({ ...initial, nickname: 'La lila' }, initial)).toBe(
      true,
    )
    expect(
      isPlantFormDirty({ ...initial, flowerColor: 'white' }, initial),
    ).toBe(true)
    expect(
      isPlantFormDirty({ ...initial, flowerPattern: 'striped' }, initial),
    ).toBe(true)
    expect(
      isPlantFormDirty({ ...initial, flowerColorDetail: ' ' }, initial),
    ).toBe(false)
    expect(
      isPlantFormDirty({ ...initial, flowerColorDetail: 'Rayas' }, initial),
    ).toBe(true)
  })
})

describe('edición (#16)', () => {
  const linked = plant({
    enteredName: 'phalaenopsis amabilis',
    nickname: 'La blanca',
    origin: null,
    flowerColor: 'white',
    photoInBloom: true,
  })

  it('precarga el formulario con la planta: enlazada, el nombre de la especie', () => {
    expect(plantFormValuesFrom(linked)).toEqual({
      name: 'Phalaenopsis amabilis',
      species: {
        id: 'species-amabilis',
        scientificName: 'Phalaenopsis amabilis',
        genus: { id: 'genus-phal', name: 'Phalaenopsis' },
        type: 'species',
      },
      genus: { id: 'genus-phal', name: 'Phalaenopsis' },
      otherGenusOpen: false,
      type: 'species',
      acquiredOn: '2026-11-01',
      origin: '',
      location: '',
      nickname: 'La blanca',
      flowerColor: 'white',
      flowerSecondaryColor: null,
      flowerLipColor: null,
      flowerPattern: null,
      flowerColorDetail: '',
      photoInBloom: true,
    })
    const pending = plant({
      species: null,
      enteredName: 'La naranja',
      displayName: 'La naranja',
    })
    expect(plantFormValuesFrom(pending)).toMatchObject({
      name: 'La naranja',
      species: null,
    })
  })

  it('sin cambios no hay nada que enviar', () => {
    const initial = plantFormValuesFrom(linked)
    expect(plantPatch(initial, initial)).toEqual({})
  })

  it('"en floración" no va en la planta: es de cada foto (#186)', () => {
    const initial = plantFormValuesFrom(linked)
    expect(plantPatch({ ...initial, photoInBloom: false }, initial)).toEqual({})
  })

  it('envía solo lo que cambió; vaciar un opcional lo deja en null', () => {
    const initial = plantFormValuesFrom(linked)
    expect(
      plantPatch({ ...initial, nickname: '  La  reina ' }, initial),
    ).toEqual({ nickname: 'La reina' })
    expect(plantPatch({ ...initial, nickname: '   ' }, initial)).toEqual({
      nickname: null,
    })
    expect(
      plantPatch(
        { ...initial, origin: 'Vivero Sol', flowerColor: null },
        initial,
      ),
    ).toEqual({ origin: 'Vivero Sol', flower_color: null })
  })

  it('el color de la flor se precarga y se cambia o se quita (#363)', () => {
    const colored = plant({
      flowerColor: 'yellow',
      flowerSecondaryColor: 'orange',
      flowerLipColor: 'purple',
      flowerPattern: 'spotted',
      flowerColorDetail: 'Manchas marrón rojizas',
    })
    const initial = plantFormValuesFrom(colored)
    expect(initial).toMatchObject({
      flowerColor: 'yellow',
      flowerSecondaryColor: 'orange',
      flowerLipColor: 'purple',
      flowerPattern: 'spotted',
      flowerColorDetail: 'Manchas marrón rojizas',
    })
    expect(
      plantPatch(
        {
          ...initial,
          flowerColor: null,
          flowerLipColor: 'red',
          flowerPattern: null,
          flowerColorDetail: '  ',
        },
        initial,
      ),
    ).toEqual({
      flower_color: null,
      flower_lip_color: 'red',
      flower_pattern: null,
      flower_color_detail: null,
    })
    // Solo espacios de más en el detalle: se guardaría igual, no hay cambio.
    expect(
      plantPatch(
        { ...initial, flowerColorDetail: ' Manchas  marrón rojizas ' },
        initial,
      ),
    ).toEqual({})
  })

  it('bicolor se conserva si no se toca (#363)', () => {
    const initial = plantFormValuesFrom(plant({ flowerColor: 'bicolor' }))
    expect(initial.flowerColor).toBe('bicolor')
    expect(
      plantPatch({ ...initial, nickname: 'La dos tonos' }, initial),
    ).toEqual({ nickname: 'La dos tonos' })
  })

  it('cambiar el nombre a uno libre quita la especie y conserva género y tipo', () => {
    const initial = plantFormValuesFrom(linked)
    const values = plantFormReducer(initial, {
      type: 'nameChanged',
      name: 'Mariposa blanca',
    })
    expect(unlinksSpecies(values, initial)).toBe(true)
    const patch = plantPatch(values, initial)
    expect(patch).toEqual({ entered_name: 'Mariposa blanca', species_id: null })
    expect(patch).not.toHaveProperty('validation')
  })

  it('volver a enlazar la misma especie sin reescribir el campo (#319) no cambia nada', () => {
    const initial = plantFormValuesFrom(linked)
    let values = plantFormReducer(initial, {
      type: 'nameChanged',
      name: `${initial.name} `,
    })
    values = plantFormReducer(values, {
      type: 'speciesMatched',
      species: initial.species as FormSpecies,
      name: `${initial.name} `,
      keepName: true,
    })
    expect(plantPatch(values, initial)).toEqual({})
  })

  it('elegir otra especie envía la especie con su género y su tipo', () => {
    const initial = plantFormValuesFrom(linked)
    const other: FormSpecies = {
      id: 'species-maxima',
      scientificName: 'Cattleya maxima',
      genus: CATT,
      type: 'species',
    }
    const values = plantFormReducer(initial, {
      type: 'speciesSelected',
      species: other,
    })
    expect(unlinksSpecies(values, initial)).toBe(false)
    expect(plantPatch(values, initial)).toEqual({
      entered_name: 'Cattleya maxima',
      species_id: 'species-maxima',
      genus_id: 'genus-catt',
    })
  })
})
