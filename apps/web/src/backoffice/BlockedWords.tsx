import { useId, useState, type ReactNode } from 'react'
import { Button } from '../components/ui/Button.tsx'
import type { BlockedWord, ModerationSource } from './moderation.ts'
import { ModerationDialog } from './ModerationDialog.tsx'
import { RadioChoice } from './ModerationParts.tsx'
import { LoadError, ResultNotice, SearchField } from './parts.tsx'
import { formatCount, formatDateTime } from './texts.ts'
import { useRemoteData } from './useRemoteData.ts'

// Lista de palabras no permitidas en el nombre público y la dirección de las
// colecciones (#378): listar, filtrar en la página, añadir (palabra completa
// o en cualquier parte) y quitar, cada cambio con su motivo, que queda en el
// historial de moderación. La base normaliza la palabra y la compara sin
// mayúsculas, tildes ni sustituciones evidentes (ver supabase/README.md,
// «Lista de palabras no permitidas»).

type Mode = 'whole' | 'anywhere'
const MODES: readonly Mode[] = ['whole', 'anywhere']
const MODE_LABEL: Record<Mode, string> = {
  whole: 'Solo como palabra completa («la-x-coleccion» sí, dentro de otra no)',
  anywhere: 'En cualquier parte, también dentro de otra palabra',
}

const LOG_HINT = 'Queda en el historial de moderación.'

/** La palabra como la compara el filtro: sin tildes ni mayúsculas. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function BlockedWords({
  source,
  revision,
  onChanged,
}: {
  source: ModerationSource
  revision: number
  onChanged: (message: string) => void
}) {
  const id = useId()
  const words = useRemoteData(
    'palabras',
    (signal) => source.listWords(signal),
    { revision },
  )
  const [filter, setFilter] = useState('')
  const [dialog, setDialog] = useState<'add' | BlockedWord | null>(null)
  const [newWord, setNewWord] = useState('')
  const [mode, setMode] = useState<Mode | null>('whole')
  const [result, setResult] = useState<{ id: number; message: string } | null>(
    null,
  )

  const finish = (message: string) => {
    setDialog(null)
    setResult({ id: Date.now(), message })
    onChanged(message)
  }

  const all = words.status === 'success' ? words.data : null
  const shown = all?.filter((word) => word.word.includes(plain(filter))) ?? []

  let list: ReactNode
  if (words.status === 'error') {
    list = (
      <LoadError
        reason={words.reason}
        message={words.message}
        onRetry={words.retry}
      />
    )
  } else if (all === null) {
    list = (
      <p role="status" className="text-md text-neutral-700">
        Cargando la lista…
      </p>
    )
  } else {
    list = (
      <>
        <p role="status" className="text-sm text-neutral-700">
          {filter.trim() === ''
            ? `${formatCount(all.length)} palabras en la lista.`
            : `${formatCount(shown.length)} de ${formatCount(all.length)} palabras.`}
        </p>
        <ul
          aria-labelledby={`${id}-lista`}
          className="grid gap-space-2 md:grid-cols-2"
        >
          {shown.map((word) => (
            <li
              key={word.word}
              className="flex items-center justify-between gap-space-3 rounded-md bg-neutral-50 p-space-3"
            >
              <div className="flex min-w-[0] flex-col">
                <span className="text-md font-semibold text-neutral-900 [overflow-wrap:anywhere]">
                  {word.word}
                </span>
                <span className="text-sm text-neutral-700">
                  {word.wholeWord ? 'Palabra completa' : 'En cualquier parte'}
                  {' · '}
                  {word.createdBy === null
                    ? 'lista inicial'
                    : `añadida el ${formatDateTime(word.createdAt)}`}
                </span>
              </div>
              <Button
                aria-haspopup="dialog"
                className="flex-none"
                onClick={() => setDialog(word)}
              >
                Quitar <span className="sr-only">«{word.word}»</span>
              </Button>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-space-4">
      <p className="max-w-prose text-md text-neutral-700">
        Un nombre público o una dirección con una de estas palabras no se puede
        guardar. La comparación no distingue mayúsculas ni tildes, y descubre
        las sustituciones evidentes (cifras por letras, guiones, letras
        separadas). Afecta a lo que se escriba desde ahora: las colecciones que
        ya la tienen se marcan en el listado para pedirles un cambio.
      </p>
      <div>
        <Button
          variant="primary"
          icon="plus"
          aria-haspopup="dialog"
          onClick={() => {
            setNewWord('')
            setMode('whole')
            setDialog('add')
          }}
        >
          Añadir una palabra
        </Button>
      </div>
      {result !== null && (
        <ResultNotice key={result.id} message={result.message} />
      )}
      <section
        aria-labelledby={`${id}-lista`}
        className="flex flex-col gap-space-3"
      >
        <h2
          id={`${id}-lista`}
          className="font-display text-xl text-neutral-900"
        >
          Palabras de la lista
        </h2>
        <div className="max-w-[480px]">
          <SearchField
            label="Filtrar la lista"
            placeholder="Parte de la palabra"
            value={filter}
            onValueChange={setFilter}
          />
        </div>
        {list}
      </section>

      {dialog === 'add' && (
        <ModerationDialog
          title="Añadir una palabra a la lista"
          description={
            <p>
              Desde ahora no se podrá guardar un nombre público ni una dirección
              que la contenga.
            </p>
          }
          confirmLabel="Añadir la palabra"
          busyLabel="Añadiendo…"
          reasonHint={LOG_HINT}
          validate={() =>
            newWord.trim() === ''
              ? 'Escribe la palabra.'
              : mode === null
                ? 'Elige cuándo cuenta.'
                : null
          }
          run={async (reason) => {
            const word = newWord.trim()
            const whole = mode === 'whole'
            const changed = await source.addWord(word, whole, reason)
            finish(
              changed
                ? `Se añadió «${word}» a la lista (${whole ? 'como palabra completa' : 'en cualquier parte'}).`
                : `«${word}» ya estaba en la lista: no se cambió nada.`,
            )
          }}
          onCancel={() => setDialog(null)}
        >
          <div className="orki-field">
            <label className="orki-field__label" htmlFor={`${id}-palabra`}>
              Palabra
            </label>
            <input
              id={`${id}-palabra`}
              type="text"
              className="orki-field__input"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={newWord}
              onChange={(event) => setNewWord(event.target.value)}
            />
          </div>
          <RadioChoice
            name={`${id}-modo`}
            legend="¿Cuándo cuenta?"
            options={MODES}
            labels={MODE_LABEL}
            value={mode}
            onChange={setMode}
          />
        </ModerationDialog>
      )}
      {dialog !== null && dialog !== 'add' && (
        <ModerationDialog
          title={`Quitar «${dialog.word}» de la lista`}
          description={
            <p>
              Desde ahora se podrá usar en un nombre público o una dirección.
            </p>
          }
          confirmLabel="Quitar la palabra"
          busyLabel="Quitando…"
          danger
          reasonHint={LOG_HINT}
          run={async (reason) => {
            const changed = await source.removeWord(dialog.word, reason)
            finish(
              changed
                ? `Se quitó «${dialog.word}» de la lista.`
                : `«${dialog.word}» ya no estaba en la lista: no se cambió nada.`,
            )
          }}
          onCancel={() => setDialog(null)}
        />
      )}
    </div>
  )
}
