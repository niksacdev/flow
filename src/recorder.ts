import { runAgent, type AgentStep } from './agent'
import { routeFor, type Preferences } from './local'
import { previewRate, previewSpeech } from './partial'

export type Recording = {
  stop(): void
  cancel(): void
  finished: Promise<File>
}

const cancelled = () => new DOMException('Cancelled', 'AbortError')
const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())

// Browser permission prompts cannot be dismissed by the page. Release any
// stream granted after cancellation without ever starting a recorder.
function microphone(signal: AbortSignal) {
  return new Promise<MediaStream>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(
      (stream) => {
        signal.removeEventListener('abort', abort)
        if (signal.aborted) stopTracks(stream)
        else resolve(stream)
      },
      () => {
        signal.removeEventListener('abort', abort)
        reject(
          Error('Microphone unavailable. Check permission or use an audio file or typed text.'),
        )
      },
    )
  })
}

// Neither the level meter nor the optional dictation tap connects to speakers.
function meter(
  stream: MediaStream,
  onLevel: (level: number) => void,
  onPreview?: (file: File) => void,
) {
  if (typeof AudioContext === 'undefined') return () => {}
  let audio: AudioContext | undefined
  try {
    audio = new AudioContext(onPreview ? { sampleRate: previewRate } : undefined)
    void audio.resume().catch(() => {})
    const analyser = audio.createAnalyser()
    analyser.fftSize = 1024
    const source = audio.createMediaStreamSource(stream)
    source.connect(analyser)
    const stopPreview = onPreview && previewSpeech(audio, source, onPreview)
    const samples = new Float32Array(analyser.fftSize)
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      let energy = 0
      for (const sample of samples) energy += sample * sample
      onLevel(Math.min(1, Math.sqrt(energy / samples.length) * 5))
    }, 50)
    return () => {
      clearInterval(timer)
      stopPreview?.()
      void audio?.close().catch(() => {})
    }
  } catch {
    // The microphone can still work when the browser disables Web Audio.
    void audio?.close().catch(() => {})
    return () => {}
  }
}

// Only an opted-in conversation can continue after user activation expires.
// A recording handle is single-use for follow-up, and never stored on disk.
const followUps = new WeakMap<Recording, number>()

export async function startRecording(
  onLevel: (level: number) => void,
  signal: AbortSignal = new AbortController().signal,
  previous?: Recording,
  onPreview?: (file: File) => void,
): Promise<Recording> {
  signal.throwIfAborted()
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  )
    throw Error(
      'Recording is unavailable here. Use Chrome or Edge on localhost, choose a file or type instead.',
    )
  if (document.hidden) throw cancelled()
  if (previous) {
    const expires = followUps.get(previous)
    followUps.delete(previous)
    if (!expires || performance.now() > expires)
      throw Error('Follow-up expired. Press the microphone button again.')
  } else if (navigator.userActivation?.isActive === false) {
    throw Error('Press the microphone button to start recording.')
  }
  const stream = await microphone(signal)
  if (signal.aborted || document.hidden) {
    stopTracks(stream)
    throw cancelled()
  }

  let recorder: MediaRecorder
  try {
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) =>
      MediaRecorder.isTypeSupported?.(type),
    )
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  } catch {
    stopTracks(stream)
    throw Error('Unable to record audio in this browser. Choose an audio file or type instead.')
  }

  const chunks: Blob[] = []
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }
  let stopMeter = () => {}
  let timer: ReturnType<typeof setTimeout>
  let resolve!: (file: File) => void
  let reject!: (error: Error) => void
  const finished = new Promise<File>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  let released = false
  function release() {
    if (released) return
    released = true
    clearTimeout(timer)
    stopMeter()
    stopTracks(stream)
  }
  function fail(error: Error) {
    if (listeners.signal.aborted) return
    listeners.abort()
    if (recorder.state !== 'inactive') recorder.stop()
    release()
    chunks.length = 0
    reject(error)
  }
  const cancel = () => {
    followUps.delete(recording)
    fail(cancelled())
  }
  function stop() {
    if (recorder.state === 'inactive') return
    recorder.stop()
    release()
  }
  const recording = { stop, cancel, finished }
  signal.addEventListener('abort', cancel, opts)
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) cancel()
    },
    opts,
  )
  window.addEventListener('pagehide', cancel, opts)
  recorder.addEventListener(
    'error',
    () => fail(Error('Recording failed. Choose a file or type instead.')),
    opts,
  )
  recorder.addEventListener(
    'dataavailable',
    (event) => {
      if (event.data.size) chunks.push(event.data)
    },
    opts,
  )
  recorder.addEventListener(
    'stop',
    () => {
      listeners.abort()
      release()
      if (!chunks.length) {
        reject(Error('No sound was recorded. Try again or type instead.'))
        return
      }
      const type = recorder.mimeType || chunks[0].type
      const extension = type.split(';')[0].slice('audio/'.length) || 'webm'
      followUps.set(recording, performance.now() + 120_000)
      resolve(new File(chunks, 'voice.' + extension, { type }))
      chunks.length = 0
    },
    opts,
  )
  try {
    recorder.start()
  } catch {
    listeners.abort()
    release()
    throw Error('Could not start the microphone. Try an audio file or type instead.')
  }
  stopMeter = meter(stream, onLevel, onPreview)
  timer = setTimeout(stop, previous ? 15_000 : 120_000)
  return recording
}

// The recorded speech is untrusted input. No page, vault, tools, or previous
// turns are passed to this request, even if the Audio route normally uses tools.
export async function transcribe(
  file: File,
  prefs: Preferences,
  signal: AbortSignal = new AbortController().signal,
  onStep?: (step: AgentStep) => void,
  onText?: (text: string) => void,
  preview = false,
): Promise<string> {
  signal.throwIfAborted()
  if (!file.type.startsWith('audio/') || !file.size || file.size > 50 * 1024 * 1024)
    throw Error('Choose an audio file up to 50 MB, or type instead.')
  const config = { ...routeFor(prefs, 'Audio'), tools: false, temperature: 0 }
  const { answer } = await runAgent({
    budget: preview ? 'partial' : 'transcription',
    verifyRoute: !!prefs.routes.Audio,
    media: file,
    transcription: true,
    context: '',
    config,
    signal,
    onStep,
    onText,
    prompt: 'Transcribe the audio.',
  })
  return answer
}

function localVoice() {
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined')
    return
  const voices = speechSynthesis.getVoices().filter((v) => v.localService === true)
  return (
    voices.find((v) => v.lang === navigator.language) ?? voices.find((v) => v.default) ?? voices[0]
  )
}

export function hasLocalVoice() {
  return Boolean(localVoice())
}

let cancelPlayback: (() => void) | undefined
export function stopSpeaking() {
  cancelPlayback?.()
}

// An unset SpeechSynthesisUtterance.voice may select a remote default.
// Require an explicitly local OS voice and never attempt a network fallback.
export async function speakLocal(text: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  const voice = localVoice()
  if (!voice)
    throw Error(
      'No local speech voice is available. Install an offline system voice or read the text instead.',
    )
  if (!text.trim()) throw Error('There is no text to read.')
  stopSpeaking()
  return new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    if (utterance.voice?.localService !== true)
      throw Error('The browser could not select an offline voice.')
    utterance.lang = voice.lang
    function done(error?: Error) {
      if (cancelPlayback !== cancel) return
      cancelPlayback = undefined
      signal?.removeEventListener('abort', cancel)
      utterance.onend = null
      utterance.onerror = null
      if (error) reject(error)
      else resolve()
    }
    function cancel() {
      done(cancelled())
      speechSynthesis.cancel()
    }
    cancelPlayback = cancel
    signal?.addEventListener('abort', cancel, { once: true })
    utterance.onend = () => done()
    utterance.onerror = () => done(Error('Local playback failed. The text remains available.'))
    try {
      speechSynthesis.speak(utterance)
    } catch {
      done(Error('Local playback is unavailable.'))
    }
  })
}
