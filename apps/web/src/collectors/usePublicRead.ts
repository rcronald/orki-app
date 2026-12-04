import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { catalogSearchFailure } from '../lib/catalogSearch.ts'
import { useOnlineStatus } from '../lib/useOnlineStatus.ts'

// Lectura de una pantalla de las colecciones públicas (#373), identificada
// por una clave («coleccionistas:2», «coleccion:ana:1»…).
//
// Como useCatalogData del catálogo, pero sin memoria entre pantallas: una
// colección puede dejar de ser pública en cualquier momento (también desde
// otra pestaña de su dueño), y lo que se vio antes no debe seguir saliendo.
// Cancela la petición anterior al cambiar de clave y nunca muestra datos de
// otra; sin conexión el error es «offline» y, al volver la conexión, se pide
// otra vez sola. «Reintentar» (retry) también.

export type PublicReadFailure = 'offline' | 'failed'

export type PublicRead<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; reason: PublicReadFailure }

type Outcome<T> =
  | { key: string; attempt: number; ok: true; data: T }
  | { key: string; attempt: number; ok: false; reason: PublicReadFailure }

export function usePublicRead<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
): PublicRead<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [outcome, setOutcome] = useState<Outcome<T> | null>(null)
  const online = useOnlineStatus()
  const run = useEffectEvent(load)

  useEffect(() => {
    const controller = new AbortController()
    run(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setOutcome({ key, attempt, ok: true, data })
        }
      },
      (error: unknown) => {
        const reason = catalogSearchFailure(error)
        if (controller.signal.aborted || reason === 'aborted') return
        setOutcome({ key, attempt, ok: false, reason })
      },
    )
    return () => controller.abort()
  }, [key, attempt])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  // Al volver la conexión, se pide otra vez lo que faltó (lo ya visto no se
  // vuelve a pedir ni se sustituye por un error al perderla).
  const failed = outcome !== null && !outcome.ok
  useEffect(() => {
    if (!failed) return
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [failed, retry])

  if (outcome === null || outcome.key !== key || outcome.attempt !== attempt) {
    return { status: 'loading', retry }
  }
  if (!outcome.ok) {
    return {
      status: 'error',
      reason: online ? outcome.reason : 'offline',
      retry,
    }
  }
  return { status: 'success', data: outcome.data, retry }
}
