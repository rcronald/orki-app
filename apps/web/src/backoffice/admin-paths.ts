import { PATHS } from '../routes/paths.ts'

/** Secciones de la moderación de las colecciones públicas (#378). */
export const MODERATION_PATHS = {
  collections: PATHS.moderation,
  log: `${PATHS.moderation}/historial`,
  words: `${PATHS.moderation}/palabras`,
} as const
