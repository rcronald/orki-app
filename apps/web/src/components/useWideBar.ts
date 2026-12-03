import { useSyncExternalStore } from 'react'

// ¿Cabe en la barra una sección más? (#373). «Coleccionistas» va junto a
// «Catálogo» solo desde este ancho: entre 721 y unos 860 px, en la barra de la
// app las pestañas se montaban sobre el logotipo y «Tu cuenta», y en la
// pública los botones de acceso se partían en tres líneas. Se decide en
// JavaScript y no con una variante de Tailwind para no añadir CSS a la hoja
// inicial, que está en el límite de su presupuesto.

const QUERY = '(min-width: 900px)'

function media(): MediaQueryList | null {
  // jsdom (las pruebas unitarias) no lo implementa.
  return typeof window !== 'undefined' &&
    typeof (window.matchMedia as unknown) === 'function'
    ? window.matchMedia(QUERY)
    : null
}

function subscribe(listener: () => void): () => void {
  const list = media()
  list?.addEventListener('change', listener)
  return () => list?.removeEventListener('change', listener)
}

/**
 * true si la ventana mide 900 px o más; sin matchMedia (jsdom), false; al
 * prerrenderar, true.
 */
export function useWideBar(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? false,
    // La portada prerrenderada (#204) se pinta como en escritorio: así, al
    // sustituirla por la de la app, la barra no cambia. Hasta 720 px el
    // sistema oculta los enlaces de sección de todos modos.
    () => true,
  )
}
