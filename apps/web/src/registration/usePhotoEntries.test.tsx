import { StrictMode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProcessedPhoto } from '../photos/process.ts'
import { usePhotoEntries } from './usePhotoEntries.ts'

// jsdom no tiene canvas: la preparación es un doble que, como la de verdad,
// rechaza si la señal ya está cancelada.
vi.mock('../photos/load.ts', () => {
  class PhotoProcessingError extends Error {}
  return {
    loadPhotoProcessing: () =>
      Promise.resolve({
        PhotoProcessingError,
        processPhoto: (_file: Blob, options: { signal?: AbortSignal }) =>
          options.signal?.aborted
            ? Promise.reject(new PhotoProcessingError('aborted'))
            : Promise.resolve({} as ProcessedPhoto),
      }),
  }
})

const file = () => new File(['x'], 'foto.jpg', { type: 'image/jpeg' })

describe('usePhotoEntries', () => {
  it('prepara la foto también con StrictMode, que monta los efectos dos veces', async () => {
    // En desarrollo la app va dentro de StrictMode: el efecto se monta, se
    // desmonta y se vuelve a montar. La cancelación del primer montaje no
    // puede dejar cancelada la preparación de las fotos que se añadan después.
    const onPrepared = vi.fn()
    const { result } = renderHook(() => usePhotoEntries({ onPrepared }), {
      wrapper: StrictMode,
    })

    act(() => {
      result.current.add([file()])
    })
    expect(result.current.entries.map((entry) => entry.kind)).toEqual([
      'preparing',
    ])

    await waitFor(() =>
      expect(result.current.entries.map((entry) => entry.kind)).toEqual([
        'new',
      ]),
    )
    expect(onPrepared).toHaveBeenCalledWith(1)
  })

  it('al desmontar deja de preparar las fotos', async () => {
    const onPrepared = vi.fn()
    const onPrepareFailed = vi.fn()
    const { result, unmount } = renderHook(() =>
      usePhotoEntries({ onPrepared, onPrepareFailed }),
    )

    act(() => {
      result.current.add([file()])
    })
    unmount()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(onPrepared).not.toHaveBeenCalled()
    expect(onPrepareFailed).not.toHaveBeenCalled()
  })
})
