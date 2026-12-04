import { Route, Routes } from 'react-router'
import { NotFoundPage } from '../pages/NotFoundPage.tsx'
import { PlantImagesContext } from '../photos/usePlantImage.ts'
import CollectorsPage from './CollectorsPage.tsx'
import { publicPlantImageSource } from './images.ts'
import { COLLECTOR_ROUTES } from './paths.ts'
import PublicCollectionPage from './PublicCollectionPage.tsx'
import PublicPlantPage from './PublicPlantPage.tsx'

// Colecciones públicas (#373, parte de #370), con o sin sesión: el listado,
// la colección de cada coleccionista y la ficha de cada planta, todo en
// lectura y en este chunk, que App.tsx carga de forma diferida al abrir
// cualquier dirección de /coleccionistas (ver collectors/paths.ts). Nada va en
// el chunk inicial; el service worker precachea el código como el de
// cualquier chunk, pero no los datos ni las fotos.
//
// Las fotos se leen con la fuente pública (images.ts): sin token y sin
// guardarlas en el dispositivo.
export default function CollectorsRoutes() {
  return (
    <PlantImagesContext value={publicPlantImageSource()}>
      <Routes>
        <Route index element={<CollectorsPage />} />
        <Route
          path={COLLECTOR_ROUTES.collection}
          element={<PublicCollectionPage />}
        />
        <Route path={COLLECTOR_ROUTES.plant} element={<PublicPlantPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </PlantImagesContext>
  )
}
