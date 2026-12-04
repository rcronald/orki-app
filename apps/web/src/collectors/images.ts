import { getPublicSupabase } from '../lib/supabase.ts'
import {
  createPlantImageSource,
  type PlantImageSource,
} from '../photos/read.ts'
import { createSupabasePhotoStorage } from '../photos/storage.ts'

// Fotos de las colecciones públicas (#373). El bucket plant-photos sigue
// privado; la política plant_photos_select_public (#371) deja leer, también
// sin sesión, las fotos de las plantas activas de una colección pública.
//
// Se descargan como las de «Mi colección» (photos/read.ts: descarga a Blob y
// URL de objeto, con tope de descargas), pero con el cliente público, sin
// token, con o sin sesión: lo que se ve aquí es lo que ve cualquiera. Así la
// CSP no cambia (img-src ya admite blob:) y no hacen falta URL firmadas.
//
// Sin caché persistente: las miniaturas de la app se guardan en Cache Storage
// por usuario (la carpeta de la ruta), y se borran al cambiar de cuenta; las
// de otra persona no deben guardarse en este dispositivo, y al desactivar su
// colección deben dejar de verse. Solo quedan en la memoria de la pestaña.

let shared: PlantImageSource | undefined

export function publicPlantImageSource(): PlantImageSource {
  shared ??= createPlantImageSource({
    storage: createSupabasePhotoStorage({ getClient: getPublicSupabase }),
    thumbnailCache: null,
  })
  return shared
}
