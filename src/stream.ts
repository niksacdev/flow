import { checkBudget } from './latency.ts'

const toolMarkers = ['<tool_call', '<|tool_call', '<function=']

// A tool-free stream shares the same final validation and metrics as JSON.
// Deltas are provisional. Ignore reasoning and never preview function arguments.
export function completionStream(onText: (text: string) => void, signal: AbortSignal) {
  let content = ''
  let shown = false
  let finishReason: string | undefined
  let done = false
  let usage: unknown, timings: unknown
  let line = ''
  let afterCR = false
  let fields: string[] = []

  function dispatch() {
    if (!fields.length) return
    checkBudget(signal)
    const data = fields.join('\n').trim()
    fields = []
    if (data === '[DONE]') {
      done = true
      return
    }
    const event = JSON.parse(data)
    if (event.error != null) throw Error()
    usage = event.usage ?? usage
    timings = event.timings ?? timings
    // llama.cpp emits usage and timings after the stop chunk.
    const choices = event.choices ?? []
    if (!Array.isArray(choices) || choices.length > 1) throw Error()
    if (!choices.length && (event.usage || event.timings)) return
    const choice = choices[0]
    if (!choice || finishReason || choice.message != null || (choice.index ?? 0) !== 0)
      throw Error()
    const { delta, finish_reason: reason } = choice
    if (reason != null) {
      if (
        typeof reason !== 'string' ||
        !reason ||
        reason === 'tool_calls' ||
        reason === 'function_call'
      )
        throw Error()
      finishReason = reason
      if (delta == null) return
    }
    if (!delta || typeof delta !== 'object' || Array.isArray(delta)) throw Error()
    if ((delta.role ?? 'assistant') !== 'assistant' || delta.function_call != null) throw Error()
    if (delta.tool_calls != null && (!Array.isArray(delta.tool_calls) || delta.tool_calls.length))
      throw Error()
    if (delta.content == null || delta.content === '') return
    if (typeof delta.content !== 'string') throw Error()
    content += delta.content
    if (!shown) {
      if (!delta.content.trim()) return
      // Hold ambiguous leading fragments across deltas until a tool tag is
      // ruled out. A literal '<' can still be part of normal prose.
      const start = content.trimStart().toLowerCase()
      if (toolMarkers.some((marker) => start.startsWith(marker))) throw Error()
      if (toolMarkers.some((marker) => marker.startsWith(start))) return
      shown = true
    }
    checkBudget(signal)
    onText(content)
  }

  // Scan each decoded character once. A CRLF, field or event may span reads.
  function push(chunk: string) {
    let start = 0
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]
      const skip = afterCR && c === '\n'
      afterCR = c === '\r'
      if (c !== '\n' && !afterCR) continue
      if (!skip) {
        line += chunk.slice(start, i)
        if (!line) dispatch()
        else if (line.startsWith('data:')) fields.push(line.slice(5).replace(/^ /, ''))
        else if (/^event:\s*error\s*$/i.test(line)) throw Error()
        else if (!/^(?::|event:|id:|retry:)/.test(line)) throw Error()
        line = ''
        if (done) return true
      }
      start = i + 1
    }
    line += chunk.slice(start)
    return false
  }

  return {
    push,
    finish(rest: string) {
      if (!done) push(rest + '\n\n')
      if (!done && !finishReason) throw Error()
      return {
        choices: [{ finish_reason: finishReason, message: { content } }],
        usage,
        timings,
      }
    },
  }
}
