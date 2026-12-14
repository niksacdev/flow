// Requires only Node 24, the pinned model files and the same launcher as Flow.
// Never open a vault or talk to a pre-existing server during verification.
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { arch, platform, release, totalmem } from 'node:os'
import assert from 'node:assert/strict'
const mac = platform() === 'darwin' && arch() === 'arm64'
const linux = platform() === 'linux' && process.argv.includes('--linux-control')
if (!mac && !linux) {
  console.error('Apple Silicon verification requires macOS and native arm64 Node. No Mac test ran.')
  process.exit(2)
}
const origin = 'http://127.0.0.1:4173'
const port = 18186
const address = 'http://127.0.0.1:' + port
const root = fileURLToPath(new URL('../', import.meta.url))
const machine = mac
  ? execFileSync('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string'], {
      encoding: 'utf8',
    }).trim()
  : 'Linux CPU control'
if (mac) assert.match(machine, /^Apple /)
console.log(machine, platform(), arch(), release(), Math.round(totalmem() / 1024 ** 3) + ' GiB')
const reservation = createServer()
reservation.listen(port, '127.0.0.1')
await once(reservation, 'listening')
await new Promise((resolve) => reservation.close(resolve))
const server = spawn('/bin/bash', ['scripts/Start-Flow-AI.command', '--verify'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
for (const stream of [server.stdout, server.stderr])
  stream.on('data', (chunk) => {
    log = (log + chunk.toString()).slice(-250000)
  })
const stop = () => {
  if (server.exitCode === null && !server.killed) server.kill('SIGTERM')
}
process.on('exit', stop)
process.on('SIGINT', () => process.exit(130))
process.on('SIGTERM', () => process.exit(143))
const file = (name) =>
  readFileSync(new URL('../tests/fixtures/' + name, import.meta.url)).toString('base64')
const video = (name) => ({ type: 'input_video', input_video: { data: file(name) } })
const cases = [
  [
    'text',
    null,
    'The rehearsal is on Tuesday and the show is on Friday. Which day is the rehearsal? Answer with one word.',
    /\btuesday\b/i,
  ],
  [
    'image',
    { type: 'image_url', image_url: { url: 'data:image/png;base64,' + file('red.png') } },
    'What color is this image? Reply with one word.',
    /\bred\b/i,
  ],
  [
    'recorded speech',
    { type: 'input_audio', input_audio: { format: 'wav', data: file('speech.wav') } },
    'Transcribe this recording in English.',
    /weather.{0,18}nice.{0,12}today/i,
  ],
  [
    'silent video',
    video('green.mp4'),
    'What color is this video? Reply with one word.',
    /\bgreen\b/i,
  ],
  [
    'video with audio',
    video('green-speech.mp4'),
    'Name the color of the video, then transcribe the English speech exactly.',
    /^(?=[\s\S]*\bgreen\b)(?=[\s\S]*weather.{0,18}nice.{0,12}today)/i,
  ],
]
try {
  const start = Date.now()
  while (!log.includes('listening on ' + address)) {
    if (server.exitCode !== null || server.signalCode || Date.now() - start > 120000)
      throw Error(
        'Could not start the bundled launcher. Check the weights, runtime flags and Metal support. ' +
          log.slice(-500),
      )
    await sleep(200)
  }
  if (mac) {
    const offload = log.match(/offloaded\s+([1-9]\d*)\/\d+ layers to GPU/i)
    assert(
      offload && /Metal/i.test(log),
      'Metal layer offload was not confirmed in the server logs. Check the runtime version.',
    )
    console.log(offload[0])
  }
  const config = {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { Origin: origin },
  }
  const listing = await fetch(address + '/v1/models', config)
  assert(
    (await listing.json()).data.some((model) => model.id === 'lfm3-omni'),
    'Unexpected model alias',
  )
  const preflight = await fetch(address + '/v1/chat/completions', {
    ...config,
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  })
  assert(preflight.ok)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  console.log('PASS  model alias and browser preflight')
  for (const [name, part, prompt, expected] of cases) {
    const then = Date.now()
    try {
      const content = part ? [part, { type: 'text', text: prompt }] : prompt
      const res = await fetch(address + '/v1/chat/completions', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(120000),
        redirect: 'error',
        body: JSON.stringify({
          model: 'lfm3-omni',
          messages: [{ role: 'user', content }],
          temperature: 0,
          max_tokens: 96,
          stream: false,
        }),
      })
      assert(res.ok, 'HTTP ' + res.status + ' from llama-server')
      assert.equal(res.headers.get('access-control-allow-origin'), origin)
      const text = (await res.json()).choices[0].message.content
      assert.match(text, expected)
      console.log('PASS ', name, Date.now() - then + ' ms')
    } catch (e) {
      console.error('FAIL ', name, e.message)
      process.exitCode = 1
    }
  }
  // Node 24 strips the type declarations. Exercise the same scoped tool
  // dispatcher as the app without needing npm packages or a real vault.
  const { runAgent } = await import('../src/agent.ts')
  const result = await runAgent({
    config: { port, model: 'lfm3-omni', tools: true, maxTokens: 512 },
    context:
      'Heading\n- [ ] Buy milk\n- [x] Pay bill\nSee [[Notes]] and [page](https://example.org/).',
    prompt: 'Use list_tasks to list any open tasks.',
  })
  assert.equal(result.steps[0].tools[0]?.name, 'list_tasks')
  assert.equal(result.steps.at(-1)?.finishReason, 'stop')
  assert.match(result.answer, /milk/i)
  assert(result.steps.every((step) => step.totalTokens > 0 && step.generationMs > 0))
  console.log(
    'PASS  scoped list_tasks, follow-up answer and telemetry (' + result.steps.length + ' steps)',
  )
  if (!process.exitCode)
    console.log(
      mac
        ? 'Apple Silicon and Metal inference checks passed.'
        : 'Linux control passed. Apple Silicon remains unverified.',
    )
} finally {
  stop()
}
