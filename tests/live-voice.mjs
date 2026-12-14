// Opt-in integration test. The microphone is synthetic. Inference is real.
// The app itself must be closed so this isolated harness can use the allowed origin.
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { build } from 'vite'
import assert from 'node:assert/strict'

const modelPort = Number(process.env.LFM3_TEST_PORT || 8080)
const appPort = Number(process.env.VOICE_TEST_PORT || 4173)
for (const port of [modelPort, appPort])
  assert(Number.isInteger(port) && port >= 1024 && port <= 65535)
const speech = fileURLToPath(new URL('./fixtures/speech.wav', import.meta.url))
const bundle = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    lib: { entry: fileURLToPath(new URL('../src/recorder.ts', import.meta.url)), formats: ['es'] },
  },
})
const server = createServer((request, response) => {
  if (request.headers.host !== '127.0.0.1:' + appPort) return response.writeHead(403).end()
  if (request.url === '/voice.js')
    return response
      .writeHead(200, { 'Content-Type': 'text/javascript' })
      .end(bundle[0].output[0].code)
  if (request.url === '/')
    return response
      .writeHead(200, {
        'Content-Type': 'text/html',
        'Permissions-Policy': 'camera=(), microphone=(self)',
      })
      .end('<button>Start</button><input type="file">')
  response.writeHead(404).end()
})
server.listen(appPort, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME ||
      (process.platform === 'darwin'
        ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
        : '/usr/bin/chromium'),
    args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + speech],
  })
  const page = await browser.newPage({ permissions: ['microphone'], serviceWorkers: 'block' })
  await page.goto('http://127.0.0.1:' + appPort)
  await page.setInputFiles('input', speech)
  await page.evaluate(async (port) => {
    const { transcribe, startRecording } = await import('/voice.js')
    const prefs = {
      routes: { Audio: { port, model: 'lfm3-omni', tools: true } },
      video: 'frames',
      temperature: 0,
      maxTokens: 128,
      maxSteps: 2,
    }
    window.transcribeFile = (file) => transcribe(file, prefs)
    window.levels = []
    document.querySelector('button').onclick = async () => {
      window.capture = await startRecording((level) => window.levels.push(level))
    }
  }, modelPort)
  const expected = /weather.{0,18}nice.{0,12}today/i
  const fileResult = await page.evaluate(() =>
    window.transcribeFile(document.querySelector('input').files[0]),
  )
  assert.match(fileResult, expected)
  console.log('PASS WAV through the local Audio route')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.waitForFunction(() => window.levels.length >= 38)
  const result = await page.evaluate(async () => {
    window.capture.stop()
    const clip = await window.capture.finished
    return { peak: Math.max(...window.levels), text: await window.transcribeFile(clip) }
  })
  assert(result.peak > 0 && result.peak <= 1)
  assert.match(result.text, expected)
  console.log('PASS simulated microphone, amplitude meter and local transcript')
} finally {
  await browser?.close()
  server.close()
}
