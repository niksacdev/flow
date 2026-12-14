import { startTransition, useEffect, useMemo, useRef, useState } from 'react'
import type { Note } from './types'
import { writingContext, type WritingKind } from './writingContext'
import type { WritingRequest, WritingResponse } from './writing.worker'

const immediateLimit = 1024
const sampleLimit = 6000
const maxNotes = 512
const batchSize = 16

function batch(notes: Note[], start: number) {
  const result: Note[] = []
  for (const n of notes.slice(start, start + batchSize)) {
    // Skip oversized identities instead of truncating a link to a different page.
    if (n.id.length > 2048 || n.folder.length > 1024 || n.title.length > 256) continue
    result.push({
      id: n.id,
      title: n.title,
      folder: n.folder,
      icon: '',
      body: n.body.slice(0, sampleLimit),
    })
  }
  return result
}

type Session = { worker: Worker; sent: number; request: number }
type Context = ReturnType<typeof writingContext>

export function useWritingContext(text: string, kind: WritingKind, notes: Note[]): Context {
  const sample = text.slice(0, sampleLimit)
  const head = sample.slice(0, immediateLimit)
  const immediate = useMemo(() => writingContext(head, kind, []), [head, kind])
  const enabled = Boolean(sample.trim() && (notes.length || sample.length > immediateLimit))
  const session = useRef<Session | null>(null)
  // A new identity invalidates prior suggestions during render, even if an
  // older transition commits before the new debounce timer starts.
  const key = useMemo(() => Symbol(), [sample, kind, notes])
  const [answer, setAnswer] = useState<{ key: symbol; context: Context }>()

  useEffect(() => {
    setAnswer(undefined)
    return () => {
      session.current?.worker.terminate()
      session.current = null
    }
  }, [notes, enabled])

  useEffect(() => {
    if (!enabled) return
    let active = true
    let timer = window.setTimeout(run, 320)
    function deliver(context: Context) {
      if (active) startTransition(() => setAnswer({ key, context }))
    }
    function fallback() {
      if (!active) return
      window.clearTimeout(timer)
      session.current?.worker.terminate()
      session.current = null
      // Never move a vault scan to the UI thread if a worker is unavailable.
      if (sample.length > immediateLimit) deliver(writingContext(sample, kind, []))
    }
    function run() {
      if (!active) return
      try {
        const current = (session.current ??= {
          worker: new Worker(new URL('./writing.worker.ts', import.meta.url), { type: 'module' }),
          sent: 0,
          request: 0,
        })
        const { worker } = current
        worker.onerror = worker.onmessageerror = fallback
        const count = Math.min(notes.length, maxNotes)
        if (current.sent < count) {
          worker.postMessage({
            type: 'index',
            notes: batch(notes, current.sent),
          } satisfies WritingRequest)
          current.sent += batchSize
          if (current.sent < count) {
            // Yield between bounded structured clones. Resume from this cursor
            // after further edits instead of copying the same notes again.
            timer = window.setTimeout(run, 0)
            return
          }
        }
        const request = ++current.request
        worker.onmessage = ({ data }: MessageEvent<WritingResponse>) => {
          if (data.request === request) deliver(data.context)
        }
        worker.postMessage({ type: 'rank', request, text: sample, kind } satisfies WritingRequest)
      } catch {
        fallback()
      }
    }
    return () => {
      active = false
      window.clearTimeout(timer)
      const worker = session.current?.worker
      if (worker) worker.onmessage = worker.onerror = worker.onmessageerror = null
    }
  }, [key, enabled, sample, kind, notes])

  return answer?.key === key ? answer.context : immediate
}
