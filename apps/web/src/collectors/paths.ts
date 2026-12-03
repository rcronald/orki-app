import { PATHS } from '../routes/paths.ts'

// Direcciones de las colecciones públicas (#370). Todas cuelgan de
// /coleccionistas y se pueden compartir y recargar (Vercel y el service worker
// responden cualquier ruta con index.html):
//
// - /coleccionistas: el listado de coleccionistas; ?pagina= desde la 2.
// - /coleccionistas/<dirección>: la colección de una persona; ?pagina= desde
//   la 2.
// - /coleccionistas/<dirección>/<planta>: la ficha de una planta.
//
// Va aparte de routes/paths.ts, como catalog/paths.ts, para no sumar nada al
// chunk inicial: lo usan el chunk de estas páginas y la pantalla de cuenta.

/** Subrutas dentro de /coleccionistas (CollectorsRoutes). */
export const COLLECTOR_ROUTES = {
  collection: ':slug',
  plant: ':slug/:plantId',
} as const

/** /coleccionistas, con ?pagina= desde la 2. */
export function collectorsPath(page = 1): string {
  return page > 1 ? `${PATHS.collectors}?pagina=${page}` : PATHS.collectors
}

/** /coleccionistas/<dirección>, con ?pagina= desde la 2. */
export function collectorPath(slug: string, page = 1): string {
  const path = `${PATHS.collectors}/${encodeURIComponent(slug)}`
  return page > 1 ? `${path}?pagina=${page}` : path
}

/** /coleccionistas/<dirección>/<planta>. */
export function collectorPlantPath(slug: string, plantId: string): string {
  return `${collectorPath(slug)}/${encodeURIComponent(plantId)}`
}
