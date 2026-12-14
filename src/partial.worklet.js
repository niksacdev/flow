// One mono input and no outputs. Keep PCM conversion on the audio thread.
// Transfer each new piece once, without revisiting already encoded speech.
class DictationPreview extends AudioWorkletProcessor {
  constructor() {
    super()
    this.remaining = 7 // 2 seconds, then 6 × 3 seconds (20 seconds total).
    this.reset(2)
  }

  reset(seconds) {
    this.pcm = new DataView(new ArrayBuffer(sampleRate * seconds * 2))
    this.offset = 0
    this.nonquiet = 0
  }

  process(inputs) {
    const samples = inputs[0]?.[0]
    if (!this.remaining) return false
    if (!samples?.length) return true
    let energy = 0
    for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i]
    const nonquiet = energy / samples.length >= 0.012 ** 2
    for (let i = 0; i < samples.length; i++) {
      const value = Math.max(-1, Math.min(1, samples[i]))
      this.pcm.setInt16(this.offset, value * 32767, true)
      this.offset += 2
      if (nonquiet) this.nonquiet++
      if (this.offset !== this.pcm.byteLength) continue
      const pcm = this.pcm.buffer
      const done = --this.remaining === 0
      // Suppress quiet blocks and isolated clicks. This is an energy gate,
      // not a determination of what or who made a sound.
      this.port.postMessage({ pcm, active: this.nonquiet >= sampleRate * 0.16, done }, [pcm])
      if (done) return false
      this.reset(3)
    }
    return true
  }
}

registerProcessor('dayleaf-dictation-preview', DictationPreview)
