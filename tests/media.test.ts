import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { askLocal, defaultAI } from '../src/ai'
import { budgets, BudgetExceeded } from '../src/latency'

function install(t: TestContext, name: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { value, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous)
    else Reflect.deleteProperty(globalThis, name)
  })
}

function mockReader(t: TestContext, onRead: () => void) {
  install(
    t,
    'FileReader',
    class {
      result = ''
      onload!: () => void
      onloadend!: () => void
      async readAsDataURL(part: Blob) {
        onRead()
        const bytes = Buffer.from(await part.arrayBuffer())
        this.result = 'data:application/octet-stream;base64,' + bytes.toString('base64')
        this.onload()
        this.onloadend()
      }
    },
  )
}

const input = { prompt: 'Describe "this"\n\\', context: 'Text with "quotes"' }
const nativeVideo = { ...defaultAI, video: 'native' as const }

test('native video encoding yields between chunks and preserves JSON escaping and padding', async (t) => {
  const original = Buffer.alloc(1024 * 1024 + 1, 0xfb)
  const media = new File([original], 'private.mp4', { type: 'video/mp4' })
  let chunks = 0
  mockReader(t, () => chunks++)
  let body: BodyInit | null | undefined
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    body = options.body
    return Response.json({ choices: [{ message: { content: 'Ready' } }] })
  })
  await askLocal({ ...input, media, config: nativeVideo })
  assert(chunks > 1)
  assert(body instanceof Blob)
  const serialized = await body.text()
  assert(!serialized.includes(media.name))
  const [video, text] = JSON.parse(serialized).messages[1].content
  assert.deepEqual(Buffer.from(video.input_video.data, 'base64'), original)
  assert(text.text.includes(input.prompt))
  assert(text.text.includes(JSON.stringify(input.context)))
})

test('a missed video deadline discards partial data before another read or request', async (t) => {
  const media = new File([new Uint8Array(1024 * 1024)], 'sample.mp4', { type: 'video/mp4' })
  let now = 0
  let chunks = 0
  t.mock.method(performance, 'now', () => now)
  mockReader(t, () => {
    chunks++
    now += budgets.video
  })
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error())
  await assert.rejects(askLocal({ ...input, media, config: nativeVideo }), BudgetExceeded)
  assert.equal(chunks, 1)
  assert.equal(fetch.mock.callCount(), 0)
})

test('cancellation during a long PCM conversion stops before encoding or submission', async (t) => {
  const stop = new AbortController()
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error())
  const samples = new Float32Array(16000 * 180)
  install(
    t,
    'OfflineAudioContext',
    class {
      async decodeAudioData() {
        return {
          numberOfChannels: 1,
          length: samples.length,
          duration: 180,
          getChannelData: () => samples,
        }
      }
    },
  )
  let now = 0
  t.mock.method(performance, 'now', () => (now += 2))
  const yieldTask = t.mock.fn(async () => stop.abort())
  install(t, 'scheduler', { yield: yieldTask })
  const media = new File(['speech'], 'clip.wav', { type: 'audio/wav' })
  await assert.rejects(askLocal({ ...input, media, signal: stop.signal }), { name: 'AbortError' })
  assert.equal(yieldTask.mock.callCount(), 1)
  assert.equal(fetch.mock.callCount(), 0)
})

test('an image decoded after cancellation is closed without rasterizing or submitting', async (t) => {
  const stop = new AbortController()
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error())
  const close = t.mock.fn()
  const createElement = t.mock.fn()
  install(t, 'document', { createElement })
  install(t, 'createImageBitmap', async () => {
    stop.abort()
    return { width: 100, height: 100, close }
  })
  const media = new File(['pixels'], 'image.jpg', { type: 'image/jpeg' })
  await assert.rejects(askLocal({ ...input, media, signal: stop.signal }), { name: 'AbortError' })
  assert.equal(close.mock.callCount(), 1)
  assert.equal(createElement.mock.callCount(), 0)
  assert.equal(fetch.mock.callCount(), 0)
})
