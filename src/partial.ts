export const previewRate = 16_000
const previews = new WeakSet<File>()
// Only PCM files emitted here may skip decoding. A file's name or MIME type
// alone says nothing about its actual sample rate or channel layout.
export function isPreviewWav(file: File) {
  return previews.has(file)
}

// WAV PCM, mono, 16-bit little endian. This is also the local Audio input format.
export function wavHeader(byteCount: number, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44)
  const data = new DataView(buffer)
  const word = (offset: number, n: number) => data.setUint16(offset, n, true)
  const dword = (offset: number, n: number) => data.setUint32(offset, n, true)
  const tag = (offset: number, s: string) =>
    new Uint8Array(buffer, offset, s.length).set(new TextEncoder().encode(s))
  tag(0, 'RIFF')
  dword(4, 36 + byteCount)
  tag(8, 'WAVEfmt ')
  dword(16, 16)
  word(20, 1)
  word(22, 1)
  dword(24, sampleRate)
  dword(28, sampleRate * 2)
  word(32, 2)
  word(34, 16)
  tag(36, 'data')
  dword(40, byteCount)
  return buffer
}

type Packet = { pcm: ArrayBuffer; active: boolean; done: boolean }

// The full MediaRecorder recording is independent. A browser without worklet
// support or a late module load must never delay recording or re-open the mic.
export function previewSpeech(
  context: AudioContext,
  source: MediaStreamAudioSourceNode,
  emit: (file: File) => void,
) {
  let node: AudioWorkletNode | undefined
  let stopped = false
  const parts: Blob[] = []
  let bytes = 0
  function close() {
    if (stopped) return
    stopped = true
    parts.length = 0
    if (!node) return
    node.onprocessorerror = null
    node.port.onmessage = null
    node.port.close()
    try {
      source.disconnect(node)
    } catch {
      // The browser may already have removed a failed processor.
    }
  }
  async function connect() {
    if (context.sampleRate !== previewRate || !context.audioWorklet) return
    // Keep this a same-origin JS asset, including in production with strict CSP.
    await context.audioWorklet.addModule(new URL('./partial.worklet.js?no-inline', import.meta.url))
    if (stopped || document.hidden) return
    const tap = new AudioWorkletNode(context, 'dayleaf-dictation-preview', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    node = tap
    source.connect(tap)
    tap.onprocessorerror = close
    tap.port.onmessage = ({ data }: MessageEvent<Packet>) => {
      if (stopped || document.hidden) return close()
      parts.push(new Blob([data.pcm]))
      bytes += data.pcm.byteLength
      if (data.active) {
        const clip = new File([wavHeader(bytes, previewRate), ...parts], 'preview.wav', {
          type: 'audio/wav',
        })
        previews.add(clip)
        emit(clip)
      }
      if (data.done) close()
    }
  }
  void connect().catch(close)
  return close
}
