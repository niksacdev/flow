import type { Note } from './types'
import { writingContext, type WritingKind } from './writingContext'

export type WritingRequest =
  | { type: 'index'; notes: Note[] }
  | { type: 'rank'; request: number; text: string; kind: WritingKind }

export type WritingResponse = {
  request: number
  context: ReturnType<typeof writingContext>
}

// One worker owns one bounded snapshot. Reusing these Note objects also reuses
// the graph's weak index. The draft lives only for this message.
const notes: Note[] = []
self.onmessage = ({ data }: MessageEvent<WritingRequest>) => {
  if (data.type === 'index') {
    notes.push(...data.notes)
    return
  }
  const context = writingContext(data.text, data.kind, notes)
  self.postMessage({ request: data.request, context } satisfies WritingResponse)
}
