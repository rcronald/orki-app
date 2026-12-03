import type {
  CollectionPlant,
  CollectionPlantRow,
} from '../collection/model.ts'

// Datos de prueba de la colección: filas como las devuelve PostgREST y plantas
// del modelo en memoria, con valores por defecto que cada prueba sobrescribe.

// Sin detalle del género (#356) salvo que la prueba lo ponga.
export const PHALAENOPSIS = {
  id: 'genus-phal',
  name: 'Phalaenopsis',
  details: null,
}
export const CATTLEYA = { id: 'genus-catt', name: 'Cattleya', details: null }
export const RHYNCHOLAELIOCATTLEYA = {
  id: 'genus-rlc',
  name: '× Rhyncholaeliocattleya',
  details: null,
}

/** Fila de plants con su especie y su género embebidos. */
export function plantRow(
  overrides: Partial<CollectionPlantRow> = {},
): CollectionPlantRow {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    entered_name: 'phalaenopsis amabilis',
    type: 'species',
    validation: 'validated',
    status: 'active',
    acquired_on: '2026-11-01',
    origin: 'Vivero Los Andes',
    location: 'Ventana de la sala',
    nickname: 'La blanca',
    flower_color: 'white',
    flower_secondary_color: 'pink',
    flower_lip_color: 'yellow',
    flower_pattern: 'spotted',
    flower_color_detail: 'Manchas rosadas',
    // La foto principal, embebida de plant_photos (#186).
    plant_photos: [
      {
        photo_path: 'user_prueba/planta-1.webp',
        thumbnail_path: 'user_prueba/planta-1-mini.webp',
        in_bloom: true,
        position: 0,
      },
    ],
    photo_count: 1,
    code: 'PHA-001',
    notes: null,
    created_at: '2026-11-01T15:00:00+00:00',
    updated_at: '2026-11-02T10:30:00+00:00',
    species: {
      id: 'species-amabilis',
      scientific_name: 'Phalaenopsis amabilis',
      type: 'species',
      status: 'validated',
      characteristics: null,
    },
    genus: PHALAENOPSIS,
    ...overrides,
  }
}

let nextId = 1

/** Especie validada con este nombre científico (id derivado del nombre). */
export function speciesNamed(
  scientificName: string,
): NonNullable<CollectionPlant['species']> {
  return {
    id: `species-${scientificName}`,
    scientificName,
    type: 'species',
    status: 'validated',
    characteristics: null,
  }
}

/** Planta del modelo; el id es único salvo que se indique. */
export function plant(
  overrides: Partial<CollectionPlant> = {},
): CollectionPlant {
  const id = `plant-${String(nextId++).padStart(4, '0')}`
  return {
    id,
    displayName: 'Phalaenopsis amabilis',
    displayNameIsScientific: true,
    enteredName: 'Phalaenopsis amabilis',
    species: {
      id: 'species-amabilis',
      scientificName: 'Phalaenopsis amabilis',
      type: 'species',
      status: 'validated',
      characteristics: null,
    },
    genus: PHALAENOPSIS,
    type: 'species',
    validation: 'validated',
    status: 'active',
    acquiredOn: '2026-11-01',
    createdAt: '2026-11-01T15:00:00+00:00',
    updatedAt: '2026-11-01T15:00:00+00:00',
    origin: null,
    location: null,
    nickname: null,
    flowerColor: null,
    flowerSecondaryColor: null,
    flowerLipColor: null,
    flowerPattern: null,
    flowerColorDetail: null,
    photoInBloom: false,
    photoPath: null,
    thumbnailPath: null,
    // Por defecto, solo la principal si la hay.
    photoCount: (overrides.photoPath ?? null) === null ? 0 : 1,
    code: 'PHA-001',
    notes: null,
    ...overrides,
  }
}
