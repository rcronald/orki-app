import { useCallback, useMemo, useState } from 'react'
import { Route, Routes, useSearchParams } from 'react-router'
import { Page } from '../components/Page.tsx'
import { NotFoundPage } from '../pages/NotFoundPage.tsx'
import { useUrlFieldText } from '../routes/useUrlFieldText.ts'
import { AdminSections } from './AdminSections.tsx'
import { BlockedWords } from './BlockedWords.tsx'
import {
  supabaseModerationSource,
  type ModerationSource,
} from './moderation.ts'
import {
  moderationHref,
  moderationSearchParams,
  parseModerationState,
  type ModerationListState,
} from './moderation-url.ts'
import { ModerationCollections } from './ModerationCollections.tsx'
import { ModerationDetail } from './ModerationDetail.tsx'
import { ModerationLog } from './ModerationLog.tsx'

// Moderación de las colecciones públicas (/administracion/colecciones, #378,
// parte de #376). Solo para administradores (RequireCatalogAdmin en App.tsx;
// la protección real es la de la base) y en su propio chunk, como el catálogo.
//
// - /administracion/colecciones: el listado de los coleccionistas (todos
//   desde #386), con ?q= (búsqueda), ?estado=, ?pagina= y, con
//   ?coleccion=<id del dueño>, su detalle (?ppagina= para las plantas). El
//   detalle conserva los parámetros del listado para volver.
// - /administracion/colecciones/historial: el registro de moderación.
// - /administracion/colecciones/palabras: la lista de palabras no permitidas.
//
// Tras cada escritura sube `revision`: lo que se ve se vuelve a leer sin
// perder la búsqueda ni la página, y el resultado se anuncia una vez en la
// región de estado (lo que se ve es una copia junto a la acción).

export interface ModerationViewProps {
  source: ModerationSource
}

/** Revisión que sube tras cada escritura y el anuncio de su resultado. */
function useChanges() {
  const [revision, setRevision] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const onChanged = useCallback((message: string) => {
    setRevision((value) => value + 1)
    setAnnouncement(message)
  }, [])
  return { revision, announcement, onChanged }
}

function Announcer({ message }: { message: string }) {
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  )
}

export function CollectionsScreen({ source }: ModerationViewProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlState = useMemo(
    () => parseModerationState(searchParams),
    [searchParams],
  )
  const [query, setQuery] = useUrlFieldText(urlState.query)
  const state = useMemo(() => ({ ...urlState, query }), [urlState, query])
  const { revision, announcement, onChanged } = useChanges()

  const onStateChange = useCallback(
    (next: ModerationListState, options?: { replace?: boolean }) => {
      setQuery(next.query)
      setSearchParams(moderationSearchParams(next), {
        replace: options?.replace ?? false,
        preventScrollReset: true,
      })
    },
    [setSearchParams, setQuery],
  )

  const back = { ...state, collection: null, plantsPage: 1 }
  return (
    <>
      <Announcer message={announcement} />
      {state.collection ? (
        <ModerationDetail
          key={state.collection}
          userId={state.collection}
          plantsPage={state.plantsPage}
          onPlantsPage={(plantsPage) => onStateChange({ ...state, plantsPage })}
          backHref={moderationHref(back)}
          source={source}
          revision={revision}
          onChanged={onChanged}
        />
      ) : (
        <Page title="Coleccionistas" width="full" before={<AdminSections />}>
          <ModerationCollections
            state={state}
            onStateChange={onStateChange}
            hrefFor={moderationHref}
            source={source}
            revision={revision}
          />
        </Page>
      )}
    </>
  )
}

function LogScreen({ source }: ModerationViewProps) {
  return (
    <Page
      title="Historial de moderación"
      width="full"
      before={<AdminSections />}
    >
      <p className="max-w-prose text-md text-neutral-700">
        Cada acción sobre las colecciones públicas y la lista de palabras, de la
        más reciente a la más antigua, con su motivo. Se conserva aunque el
        dueño elimine su cuenta.
      </p>
      <ModerationLog source={source} revision={0} />
    </Page>
  )
}

function WordsScreen({ source }: ModerationViewProps) {
  const { revision, announcement, onChanged } = useChanges()
  return (
    <Page
      title="Palabras no permitidas"
      width="full"
      before={<AdminSections />}
    >
      <Announcer message={announcement} />
      <BlockedWords source={source} revision={revision} onChanged={onChanged} />
    </Page>
  )
}

export default function ModerationPage() {
  const source = supabaseModerationSource
  return (
    <Routes>
      <Route index element={<CollectionsScreen source={source} />} />
      <Route path="historial" element={<LogScreen source={source} />} />
      <Route path="palabras" element={<WordsScreen source={source} />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
