import { useRef, useState, type FormEvent } from 'react'
import { ArrowRight, AudioLines, Check, LockKeyhole, Pencil, Plus, Undo2 } from 'lucide-react'
import { type Vocabulary, targets, remember, forget, listVocabulary } from './vocabulary'
import './memory.css'

const examples = [
  { phrase: "what's on deck", target: 'open tasks' },
  { phrase: 'connect the dots', target: 'open graph' },
]

function label(command: string) {
  return command.charAt(0).toUpperCase() + command.slice(1)
}

type Props = { vocab: Vocabulary; update: (v: Vocabulary) => void }

export default function CommandMemory({ vocab, update }: Props) {
  const entries = listVocabulary(vocab)
  const input = useRef<HTMLInputElement>(null)
  const [phrase, setPhrase] = useState('')
  const [target, setTarget] = useState('open tasks')
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [undo, setUndo] = useState<{ before: Vocabulary; after: Vocabulary }>()
  const [clearing, setClearing] = useState(false)

  function reset() {
    setEditing('')
    setPhrase('')
    setTarget('open tasks')
    setError('')
    setStatus('')
    setClearing(false)
    setUndo(undefined)
  }
  function fill(value: string, command: string, edit = false) {
    reset()
    setPhrase(value)
    setTarget(command)
    if (edit) setEditing(value)
    input.current?.focus()
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (
      editing === phrase.trim() &&
      entries.some((row) => row.phrase === editing && row.target === target)
    ) {
      reset()
      return
    }
    // Rename against a copy so a rejected phrase can never remove a command.
    const base = editing ? forget(vocab, editing) : vocab
    const next = remember(base, phrase.trim(), target)
    if (base.length >= 64) {
      setError('You have 64 saved phrases. Forget one before adding another.')
    } else if (next === base) {
      setError(
        'Use letters, spaces, hyphens or apostrophes. Avoid existing commands, sensitive words and editing instructions.',
      )
    } else if (next.length <= base.length) {
      setError('That phrase already has a command. Edit it below to change the command.')
    } else {
      update(next)
      reset()
      setStatus(editing ? 'Changes saved.' : 'Phrase remembered.')
      return
    }
    input.current?.focus()
  }
  function remove(value: string) {
    const after = forget(vocab, value)
    update(after)
    reset()
    setUndo({ before: vocab, after })
    setStatus('Phrase forgotten.')
  }

  return (
    <section className="command-memory" aria-label="Command memory">
      <h3>
        <AudioLines size={18} />
        Command memory
      </h3>
      <p>
        Pair a phrase you already use with a command. Say it or type it and Flow will suggest the
        command. Keep private details out of saved phrases.
      </p>
      <form onSubmit={save}>
        <div className="memory-fields">
          <label>
            Your phrase
            <input
              ref={input}
              className="field"
              placeholder="What’s on deck"
              value={phrase}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby={error ? 'phrase-error' : 'phrase-hint'}
              onChange={(e) => {
                setPhrase(e.target.value)
                setError('')
                setStatus('')
                setClearing(false)
                setUndo(undefined)
              }}
            />
          </label>
          <label>
            Command
            <select
              className="field"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setError('')
                setStatus('')
                setClearing(false)
                setUndo(undefined)
              }}
            >
              {targets.map((command) => (
                <option key={command} value={command}>
                  {label(command)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="memory-actions">
          <small id="phrase-hint">3–64 characters, up to 10 words.</small>
          {editing && (
            <button type="button" onClick={reset}>
              Cancel
            </button>
          )}
          <button type="submit" className="primary" disabled={!phrase.trim()}>
            {editing ? <Check size={15} /> : <Plus size={15} />}
            {editing ? 'Save changes' : 'Remember phrase'}
          </button>
        </div>
        {error && (
          <div id="phrase-error" role="alert">
            {error}
          </div>
        )}
      </form>

      {!editing && !entries.length && (
        <div className="memory-examples">
          <small>Try an example</small>
          {examples.map(({ phrase, target }) => (
            <button key={phrase} type="button" onClick={() => fill(phrase, target)}>
              “{phrase}” <ArrowRight size={12} />
              {label(target)}
            </button>
          ))}
        </div>
      )}

      <div role="status" className="memory-status">
        {status}
        {undo && undo.after === vocab && (
          <button
            className="link"
            onClick={() => {
              update(undo.before)
              reset()
              setStatus('Phrase restored.')
            }}
          >
            <Undo2 size={14} />
            Undo
          </button>
        )}
      </div>

      {entries.length > 0 && (
        <>
          <div className="memory-heading">
            <strong>Saved phrases · {entries.length}</strong>
            {!clearing && !editing && (
              <button
                type="button"
                onClick={() => {
                  setStatus('')
                  setUndo(undefined)
                  setClearing(true)
                }}
              >
                Clear all
              </button>
            )}
          </div>
          {clearing && (
            <div role="group" aria-label="Clear all saved phrases" className="memory-warning">
              <span>Forget all saved phrases and their use counts?</span>
              <button onClick={() => setClearing(false)}>Cancel</button>
              <button
                className="memory-forget"
                onClick={() => {
                  update([])
                  reset()
                  setStatus('All saved phrases cleared.')
                }}
              >
                Yes, clear all
              </button>
            </div>
          )}
          <ul>
            {entries.map((entry) => (
              <li key={entry.phrase}>
                <div>
                  <b>{entry.phrase}</b>
                  <small>
                    {label(entry.target)} · {entry.uses} {entry.uses === 1 ? 'use' : 'uses'}
                  </small>
                </div>
                <button
                  aria-label={'Edit ' + entry.phrase}
                  onClick={() => fill(entry.phrase, entry.target, true)}
                >
                  <Pencil size={13} />
                  Edit
                </button>
                <button
                  aria-label={'Forget ' + entry.phrase}
                  className="memory-forget"
                  onClick={() => remove(entry.phrase)}
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="memory-privacy">
        <LockKeyhole size={14} />
        <small>
          Phrases, commands and use counts stay in{' '}
          {window.flowDesktop ? 'Flow on this Mac' : 'this browser profile'}. This list stores no
          recordings or note text.
        </small>
      </div>
    </section>
  )
}
