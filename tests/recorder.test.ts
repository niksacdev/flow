import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import {
  hasLocalVoice,
  speakLocal,
  startRecording,
  stopSpeaking,
  transcribe,
} from '../src/recorder'
import { defaults } from '../src/local'
import type { AgentStep } from '../src/agent'
import { previewRate, isPreviewWav } from '../src/partial'
import { budgets } from '../src/latency'

function browserAPI(t: TestContext, name: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { value, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous)
    else Reflect.deleteProperty(globalThis, name)
  })
}

function fakeMic(t: TestContext) {
  const stop = t.mock.fn()
  const stream = { getTracks: () => [{ stop }] }
  const getUserMedia = t.mock.fn(async () => stream)
  const userActivation = { isActive: true }
  const doc = Object.assign(new EventTarget(), { hidden: false })
  browserAPI(t, 'document', doc)
  browserAPI(t, 'window', new EventTarget())
  browserAPI(t, 'navigator', { mediaDevices: { getUserMedia }, userActivation })
  browserAPI(
    t,
    'MediaRecorder',
    class extends EventTarget {
      mimeType = 'audio/webm'
      state = 'inactive'
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        queueMicrotask(() => {
          this.dispatchEvent(
            Object.assign(new Event('dataavailable'), { data: new Blob(['audio']) }),
          )
          this.dispatchEvent(new Event('stop'))
        })
      }
    },
  )
  return { getUserMedia, userActivation, stop, stream, doc }
}

function fakeWorklet(t: TestContext) {
  const mic = fakeMic(t)
  const port = {
    onmessage: null as null | ((event: { data: unknown }) => void),
    close: t.mock.fn(),
  }
  const audioWorklet = { addModule: t.mock.fn(async (_url: URL) => {}) }
  const source = { connect: t.mock.fn(), disconnect: t.mock.fn() }
  const close = t.mock.fn(async () => {})
  browserAPI(
    t,
    'AudioContext',
    class {
      sampleRate: number
      constructor(options: AudioContextOptions) {
        this.sampleRate = options.sampleRate!
      }
      audioWorklet = audioWorklet
      close = close
      async resume() {}
      createAnalyser() {
        return { getFloatTimeDomainData() {} }
      }
      createMediaStreamSource(stream: MediaStream) {
        assert.equal(stream, mic.stream)
        return source
      }
    },
  )
  browserAPI(
    t,
    'AudioWorkletNode',
    class {
      port = port
    },
  )
  return { ...mic, port, addModule: audioWorklet.addModule, source, close }
}

test('the worklet transfers new PCM once, skips quiet intervals and clicks, then stops at 20 seconds', async (t) => {
  type Packet = { pcm: ArrayBuffer; active: boolean; done: boolean }
  type Processor = new () => { process(inputs: Float32Array[][]): boolean }
  let Worklet!: Processor
  const packets: Packet[] = []
  browserAPI(t, 'sampleRate', previewRate)
  browserAPI(t, 'registerProcessor', (name: string, ctor: Processor) => {
    assert.equal(name, 'dayleaf-dictation-preview')
    Worklet = ctor
  })
  browserAPI(
    t,
    'AudioWorkletProcessor',
    class {
      port = {
        postMessage(packet: Packet, transfer: ArrayBuffer[]) {
          assert.equal(transfer[0], packet.pcm)
          packets.push(structuredClone(packet, { transfer }))
        },
      }
    },
  )
  await import(new URL('../src/partial.worklet.js', import.meta.url).href)
  const worklet = new Worklet()
  const frame = new Float32Array(128)
  const feed = (frames: number, volume: number) => {
    frame.fill(volume)
    for (let i = 0; i < frames; i++) worklet.process([[frame]])
  }
  feed(249, 0.8)
  assert.equal(packets.length, 0)
  feed(1, 0.8)
  assert.equal(packets.length, 1)
  feed(375, 0.005)
  feed(1, 1)
  feed(374, 0)
  feed(4 * 375, -0.8)
  assert.equal(worklet.process([[frame]]), false)
  assert.deepEqual(
    packets.map((p) => p.active),
    [true, false, false, true, true, true, true],
  )
  assert.deepEqual(
    packets.map((p) => p.pcm.byteLength),
    [64000, 96000, 96000, 96000, 96000, 96000, 96000],
  )
  assert.deepEqual(
    packets.map((p) => p.done),
    [false, false, false, false, false, false, true],
  )
  assert.equal(new DataView(packets[0].pcm).getInt16(0, true), 26213)
  assert.equal(new DataView(packets[6].pcm).getInt16(0, true), -26213)
})

test('preview WAVs reuse one microphone, keep intervening quiet audio, and leave the final recording intact', async (t) => {
  const { port, getUserMedia, stop, source, close } = fakeWorklet(t)
  const clips: File[] = []
  const recording = await startRecording(
    () => {},
    undefined,
    undefined,
    (file) => clips.push(file),
  )
  t.after(recording.stop)
  assert.equal(getUserMedia.mock.callCount(), 1)
  const send = port.onmessage!
  const packet = (value: number, active = true, done = false) =>
    send({ data: { pcm: new Uint8Array([value, 0]).buffer, active, done } })
  packet(1)
  packet(0, false)
  packet(2, true, true)
  packet(3)
  assert.deepEqual(
    clips.map((c) => c.size),
    [46, 50],
  )
  const clip = clips[1]
  assert.equal(clip.type, 'audio/wav')
  assert(isPreviewWav(clip))
  assert(!isPreviewWav(new File([clip], clip.name, { type: clip.type })))
  const bytes = Buffer.from(await clip.arrayBuffer())
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), clip.size - 8)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt32LE(24), 16000)
  assert.equal(bytes.readUInt16LE(34), 16)
  assert.equal(bytes.readUInt32LE(40), 6)
  assert.deepEqual([...bytes.subarray(44)], [1, 0, 0, 0, 2, 0])
  assert.equal(source.disconnect.mock.callCount(), 1)
  assert.equal(stop.mock.callCount(), 0)
  recording.stop()
  assert.equal(await (await recording.finished).text(), 'audio')
  assert.equal(stop.mock.callCount(), 1)
  assert.equal(port.close.mock.callCount(), 1)
  assert.equal(close.mock.callCount(), 1)
})

test('cancelling a pending worklet or hiding an active tab suppresses late packets', async (t) => {
  const { port, doc, source, addModule, stop } = fakeWorklet(t)
  const controller = new AbortController()
  const emit = t.mock.fn()
  let loaded!: () => void
  addModule.mock.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        loaded = resolve
      }),
  )
  const first = await startRecording(() => {}, controller.signal, undefined, emit)
  controller.abort()
  loaded()
  await assert.rejects(first.finished, { name: 'AbortError' })
  assert.equal(source.connect.mock.callCount(), 1) // Only the analyser.
  const second = await startRecording(() => {}, undefined, undefined, emit)
  const late = port.onmessage!
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  await assert.rejects(second.finished, { name: 'AbortError' })
  late({ data: { pcm: new ArrayBuffer(2), active: true, done: false } })
  assert.equal(port.close.mock.callCount(), 1)
  assert.equal(stop.mock.callCount(), 2)
  assert.equal(emit.mock.callCount(), 0)
})

test('worklet load failure leaves the full capture and stop control available', async (t) => {
  const { addModule, stop } = fakeWorklet(t)
  addModule.mock.mockImplementationOnce(async () => {
    throw Error('unsupported')
  })
  const emit = t.mock.fn()
  const recording = await startRecording(() => {}, undefined, undefined, emit)
  recording.stop()
  assert.equal(await (await recording.finished).text(), 'audio')
  assert.equal(stop.mock.callCount(), 1)
  assert.equal(emit.mock.callCount(), 0)
})

test('recording needs activation and releases the only microphone track on stop', async (t) => {
  const { getUserMedia, userActivation, stop } = fakeMic(t)
  userActivation.isActive = false
  await assert.rejects(
    startRecording(() => {}),
    /Press the microphone/,
  )
  assert.equal(getUserMedia.mock.callCount(), 0)
  userActivation.isActive = true
  const recording = await startRecording(() => {})
  assert.deepEqual(getUserMedia.mock.calls[0].arguments, [{ audio: true, video: false }])
  recording.stop()
  recording.stop()
  const clip = await recording.finished
  assert.equal(clip.type, 'audio/webm')
  assert.equal(await clip.text(), 'audio')
  assert.equal(stop.mock.callCount(), 1)
})

test('cancelling while awaiting permission discards a late stream without recording', async (t) => {
  const { getUserMedia, stop, stream } = fakeMic(t)
  let grant!: (s: typeof stream) => void
  getUserMedia.mock.mockImplementation(
    () =>
      new Promise((resolve) => {
        grant = resolve
      }),
  )
  const controller = new AbortController()
  const pending = startRecording(() => {}, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  grant(stream)
  await Promise.resolve()
  assert.equal(stop.mock.callCount(), 1)
})

test('hiding the tab discards audio and a rejected browser permission leaves a typing fallback', async (t) => {
  const { getUserMedia, doc, stop } = fakeMic(t)
  const recording = await startRecording(() => {})
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  await assert.rejects(recording.finished, { name: 'AbortError' })
  assert.equal(stop.mock.callCount(), 1)
  doc.hidden = false
  getUserMedia.mock.mockImplementation(async () => {
    throw Error('denied')
  })
  await assert.rejects(
    startRecording(() => {}),
    /typed text/,
  )
})

const prefs = { ...defaults, routes: { Audio: { model: 'voice-model', port: 18008, tools: true } } }
const audio = new File(['speech'], 'private-file-name.wav', { type: 'audio/wav' })
test('custom audio routing rejects non-audio, aborts, invalid ports and wrong model IDs before audio transfer', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ id: 'other-model' }] }),
  )
  await assert.rejects(
    transcribe(new File(['x'], 'notes.md', { type: 'text/plain' }), prefs),
    /audio file/,
  )
  await assert.rejects(transcribe(audio, prefs, AbortSignal.abort()), { name: 'AbortError' })
  await assert.rejects(
    transcribe(audio, { ...prefs, routes: { Audio: { ...prefs.routes.Audio, port: 0 } } }),
    /port/,
  )
  assert.equal(fetchMock.mock.callCount(), 0)
  await assert.rejects(transcribe(audio, prefs), /missing/)
  assert.equal(fetchMock.mock.callCount(), 1)
  assert.equal(fetchMock.mock.calls[0].arguments[0], 'http://127.0.0.1:18008/v1/models')
})

function fakeReader(t: TestContext) {
  const read = t.mock.fn((_blob: Blob) => {})
  browserAPI(
    t,
    'FileReader',
    class extends EventTarget {
      result = 'data:audio/wav;base64,d2F2'
      onload!: () => void
      onloadend!: () => void
      readAsDataURL(blob: Blob) {
        read(blob)
        this.onload()
        this.onloadend()
      }
    },
  )
  return read
}

test('live transcription streams the original preview file under the short budget without a second decode', async (t) => {
  const { port } = fakeWorklet(t)
  const read = fakeReader(t)
  const previews: string[] = []
  let clip!: File
  const recording = await startRecording(
    () => {},
    undefined,
    undefined,
    (file) => {
      clip = file
    },
  )
  t.after(recording.stop)
  port.onmessage!({ data: { pcm: new ArrayBuffer(2), active: true, done: true } })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'voice-model' }] })
    assert.equal(url, 'http://127.0.0.1:18008/v1/chat/completions')
    const request = JSON.parse(String(options.body))
    assert.equal(request.stream, true)
    assert.equal(request.tools, undefined)
    assert.equal(request.messages[0].content, 'Perform ASR.')
    const body =
      ['Buy', ' apples.']
        .map((content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
        .join('') + 'data: [DONE]\n\n'
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const run = (onText: (text: string) => void) =>
    transcribe(clip, prefs, undefined, undefined, onText, true)
  assert.equal(await run((text) => previews.push(text)), 'Buy apples.')
  assert.deepEqual(previews, ['Buy', 'Buy apples.'])
  assert.equal(read.mock.calls[0].arguments[0], clip)
  await assert.rejects(
    run(() => {
      now += budgets.partial
    }),
    {
      name: 'BudgetExceeded',
      budget: 'partial',
    },
  )
})

test('transcription uses the chosen Audio route without a note, tools, file name or session history', async (t) => {
  browserAPI(
    t,
    'OfflineAudioContext',
    class {
      async decodeAudioData() {
        return {
          duration: 1,
          numberOfChannels: 1,
          length: 1,
          getChannelData: () => new Float32Array([0.01]),
        }
      }
    },
  )
  fakeReader(t)
  const payloads: RequestInit[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url === 'http://127.0.0.1:18008/v1/models')
      return Response.json({ data: [{ id: 'voice-model' }] })
    assert.equal(url, 'http://127.0.0.1:18008/v1/chat/completions')
    payloads.push(options)
    return Response.json({
      choices: [{ message: { content: 'Buy apples.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 38, completion_tokens: 4, total_tokens: 42 },
      timings: { predicted_ms: 160 },
    })
  })
  const steps: AgentStep[] = []
  assert.equal(
    await transcribe(audio, { ...prefs, temperature: 1 }, undefined, (step) => steps.push(step)),
    'Buy apples.',
  )
  assert.equal(steps.length, 1)
  assert.equal(steps[0].model, 'voice-model')
  assert.equal(steps[0].totalTokens, 42)
  assert.equal(steps[0].generationMs, 160)
  assert.deepEqual(steps[0].tools, [])
  assert.doesNotMatch(JSON.stringify(steps), /Buy apples|private-file-name|d2F2|Transcribe/)
  assert.equal(payloads.length, 1)
  const body = String(payloads[0].body)
  assert(!body.includes(audio.name))
  assert(!body.includes('Reference text'))
  const parsed = JSON.parse(body)
  assert.equal(parsed.model, 'voice-model')
  assert.equal(parsed.temperature, 0)
  assert.equal(parsed.tools, undefined)
  assert.equal(parsed.messages.length, 2)
  assert.equal(parsed.messages[0].content, 'Perform ASR.')
  assert.equal(parsed.messages[1].content[1].text, 'Transcribe the audio.')
  assert.equal(parsed.messages[1].content[0].type, 'input_audio')
})

test('speech rejects remote defaults, explicitly selects a local voice, and supports cancellation', async (t) => {
  const voices = [{ name: 'Remote', default: true, lang: 'en-US', localService: false }]
  const speak = t.mock.fn((_u: SpeechSynthesisUtterance) => {})
  const cancel = t.mock.fn()
  browserAPI(t, 'SpeechSynthesisUtterance', class {})
  browserAPI(t, 'speechSynthesis', { getVoices: () => voices, speak, cancel })
  assert(!hasLocalVoice())
  await assert.rejects(speakLocal('private'), /No local/)
  assert.equal(speak.mock.callCount(), 0)
  voices.push({ name: 'Offline', default: false, lang: 'en-US', localService: true })
  assert(hasLocalVoice())
  const playback = speakLocal('hello')
  assert.equal(speak.mock.calls[0].arguments[0].voice?.name, 'Offline')
  stopSpeaking()
  await assert.rejects(playback, { name: 'AbortError' })
  assert.equal(cancel.mock.callCount(), 1)
})

test('only a completed, unused capture can continue an opted-in voice conversation', async (t) => {
  const { userActivation, getUserMedia } = fakeMic(t)
  const first = await startRecording(() => {})
  first.stop()
  await first.finished
  userActivation.isActive = false
  const follow = await startRecording(() => {}, undefined, first)
  await assert.rejects(
    startRecording(() => {}, undefined, first),
    /expired/,
  )
  follow.cancel()
  await assert.rejects(follow.finished, { name: 'AbortError' })
  await assert.rejects(
    startRecording(() => {}, undefined, follow),
    /expired/,
  )
  assert.equal(getUserMedia.mock.callCount(), 2)
})
