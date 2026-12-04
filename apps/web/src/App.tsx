import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { AccountDeletionGate } from './account/AccountDeletionGate.tsx'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { AccountPage } from './pages/AccountPage.tsx'
import { RequireAuth, RequireCatalogAdmin } from './auth/RouteGuards.tsx'
import { AppShell } from './components/AppShell.tsx'
import { CollectionPage } from './pages/CollectionPage.tsx'
import { HomeRoute } from './pages/HomeRoute.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { SignInPage } from './pages/SignInPage.tsx'
import { SignUpPage } from './pages/SignUpPage.tsx'
import type { AppEnv } from './config/env.ts'
import { UpdateWatcher } from './pwa/UpdateNotice.tsx'
import { PATHS } from './routes/paths.ts'

// Panel de diagnóstico de la identidad (/diagnostico), solo fuera de
// producción. Misma técnica que la muestra (ver routes/AppRouter.tsx): con
// VITE_APP_ENV=prod la comparación es estática, Vite la sustituye por false y
// el import dinámico desaparece del build; además, la ruta solo se registra si
// el ambiente ya validado no es prod. Va dentro de Clerk porque muestra el
// usuario según Clerk, pero no exige sesión.
const IdentityDiagnosticsPage =
  import.meta.env.VITE_APP_ENV === 'prod'
    ? null
    : lazy(() => import('./diagnostics/IdentityDiagnosticsPage.tsx'))

// Registro de una planta (#85): el formulario y su lógica van en un chunk
// propio que se descarga al abrir /coleccion/nueva, así no engordan el de la
// app ni el inicial. El service worker lo precachea como los demás.
const NewPlantPage = lazy(() => import('./pages/NewPlantPage.tsx'))

// Detalle de un ejemplar (#16), en su propio chunk como el registro: la
// lista no lo necesita hasta que se toca una tarjeta.
const PlantDetailPage = lazy(() => import('./pages/PlantDetailPage.tsx'))

// Edición de un ejemplar (#16): comparte con el registro el formulario, que
// Vite deja en un chunk común a los dos.
const EditPlantPage = lazy(() => import('./pages/EditPlantPage.tsx'))

// «¿Ya la tengo?» en su pantalla (/ya-la-tengo, #209), en su propio chunk
// como el detalle: la lógica de la respuesta (collection/ownership.ts) ya está
// en este chunk, con el inventario; aquí solo va la pantalla.
const OwnershipCheckPage = lazy(() => import('./pages/OwnershipCheckPage.tsx'))

// Backoffice del catálogo (/administracion/catalogo, #99): solo para
// administradores, así que va en su propio chunk y no lo descarga nadie más.
const CatalogAdminPage = lazy(() => import('./backoffice/CatalogAdminPage.tsx'))

// Moderación de las colecciones públicas (/administracion/colecciones, #378),
// también solo para administradores y en su propio chunk.
const ModerationPage = lazy(() => import('./backoffice/ModerationPage.tsx'))

// La pantalla de cuenta (/cuenta, #110) va en este mismo chunk, sin carga
// diferida: usa Clerk, y una página diferida que importa @clerk/react hace que
// el empaquetador saque Clerk a un chunk compartido, lo que añade entradas de
// precarga al chunk inicial. Probado con el build: diferida, el inicial crecía
// unos 100 bytes; aquí, solo lo que ocupa su ruta en PATHS.

// Catálogo público (#232), con o sin sesión: el buscador, los géneros, las
// especies de un género y la ficha, en su propio chunk (catalog/).
const CatalogRoutes = lazy(() => import('./catalog/CatalogRoutes.tsx'))

const CATALOG_LOADING = (
  <p role="status" className="text-md text-neutral-700">
    Cargando el catálogo…
  </p>
)

// Colecciones públicas (#373), con o sin sesión: el listado de coleccionistas,
// la colección de cada uno y la ficha de cada planta, en lectura y en su
// propio chunk (collectors/).
const CollectorsRoutes = lazy(() => import('./collectors/CollectorsRoutes.tsx'))

// Páginas de texto públicas, cada una en su propio chunk y sin Clerk:
// privacidad (/privacidad, #111, #202) y créditos y fuentes (/creditos, #203).
const PrivacyPage = lazy(() => import('./privacy/PrivacyPage.tsx'))
const CreditsPage = lazy(() => import('./credits/CreditsPage.tsx'))

const TEXT_PAGE_LOADING = (
  <p role="status" className="text-md text-neutral-700">
    Cargando…
  </p>
)

interface AppProps {
  /** Ambiente ya validado por parseEnv. */
  appEnv: AppEnv
  /** Clave publicable de Clerk ya validada por parseEnv. */
  clerkPublishableKey: string
}

// La app con Clerk: mapa de rutas de la Fase 1. AppRouter carga este módulo de
// forma diferida, así Clerk y su localización van en un chunk aparte del
// inicial (ver AppRouter.tsx). Las páginas pequeñas van aquí mismo: un chunk
// por página añadiría peticiones sin ahorrar nada. El registro, más grande,
// va aparte.
//
// Las rutas de acceso terminan en /* porque Clerk (routing="path") monta sus
// pasos como subrutas: /iniciar-sesion/factor-one, /iniciar-sesion/sso-callback.
function App({ appEnv, clerkPublishableKey }: AppProps) {
  return (
    <AuthProvider publishableKey={clerkPublishableKey}>
      {/* Service worker y versión nueva (#278): el aviso va en AppShell y
          PublicShell (pwa/UpdateNotice.tsx). */}
      <UpdateWatcher />
      <Routes>
        {/* El inicio tiene su propia estructura (cabecera pública, sin chips)
            y, con sesión, lleva a la colección (#191). */}
        <Route index element={<HomeRoute />} />
        <Route element={<AppShell />}>
          <Route
            path={`${PATHS.catalog}/*`}
            element={
              <Suspense fallback={CATALOG_LOADING}>
                <CatalogRoutes />
              </Suspense>
            }
          />
          <Route
            path={`${PATHS.collectors}/*`}
            element={
              <Suspense fallback={TEXT_PAGE_LOADING}>
                <CollectorsRoutes />
              </Suspense>
            }
          />
          <Route
            path={PATHS.privacy}
            element={
              <Suspense fallback={TEXT_PAGE_LOADING}>
                <PrivacyPage />
              </Suspense>
            }
          />
          <Route
            path={PATHS.credits}
            element={
              <Suspense fallback={TEXT_PAGE_LOADING}>
                <CreditsPage />
              </Suspense>
            }
          />
          {IdentityDiagnosticsPage && appEnv !== 'prod' && (
            <Route
              path={PATHS.identityDiagnostics}
              element={
                <Suspense fallback={null}>
                  <IdentityDiagnosticsPage />
                </Suspense>
              }
            />
          )}
          {/* AccountDeletionGate va por encima de RequireAuth: al eliminar la
              cuenta la sesión cae y, en vez del inicio de sesión, se va al
              inicio con el aviso (ver account/deletion-status.ts). */}
          <Route element={<AccountDeletionGate />}>
            <Route element={<RequireAuth />}>
              <Route path={PATHS.account} element={<AccountPage />} />
            </Route>
          </Route>
          <Route element={<RequireAuth />}>
            <Route path={PATHS.collection} element={<CollectionPage />} />
            <Route
              path={PATHS.ownershipCheck}
              element={
                <Suspense fallback={null}>
                  <OwnershipCheckPage />
                </Suspense>
              }
            />
            <Route
              path={PATHS.newPlant}
              element={
                <Suspense fallback={null}>
                  <NewPlantPage />
                </Suspense>
              }
            />
            {/* "nueva" es una ruta fija: gana a :plantId sin importar el orden. */}
            <Route
              path={PATHS.plantDetail}
              element={
                <Suspense fallback={null}>
                  <PlantDetailPage />
                </Suspense>
              }
            />
            <Route
              path={PATHS.editPlant}
              element={
                <Suspense fallback={null}>
                  <EditPlantPage />
                </Suspense>
              }
            />
            <Route element={<RequireCatalogAdmin />}>
              <Route
                path={PATHS.catalogAdmin}
                element={
                  <Suspense
                    fallback={
                      <p role="status" className="text-md text-neutral-700">
                        Cargando el catálogo…
                      </p>
                    }
                  >
                    <CatalogAdminPage />
                  </Suspense>
                }
              />
              <Route
                path={`${PATHS.moderation}/*`}
                element={
                  <Suspense fallback={TEXT_PAGE_LOADING}>
                    <ModerationPage />
                  </Suspense>
                }
              />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path={`${PATHS.signIn}/*`} element={<SignInPage />} />
        <Route path={`${PATHS.signUp}/*`} element={<SignUpPage />} />
      </Routes>
    </AuthProvider>
  )
}

export default App
