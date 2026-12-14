// Run against the built app with APP_URL=http://127.0.0.1:4173 node tests/local-ai-browser.mjs.
// The browser decodes real synthetic fixtures. The model responses and timings are deterministic.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const models = [
  { tab: 'Text', port: 18211, id: 'fixture-text' },
  { tab: 'Vision', port: 18212, id: 'fixture-vision', file: 'red.png' },
  { tab: 'Audio', port: 18213, id: 'fixture-audio', file: 'speech.wav' },
  { tab: 'Video', port: 18214, id: 'fixture-video', file: 'green-speech.mp4' },
]
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  serviceWorkers: 'block',
})
page.setDefaultTimeout(5000)
const errors = []
const requests = []
const discoveries = []
let mismatch = false
page.on('pageerror', (error) => errors.push(error.message))

try {
  // Fail closed. No request can reach a real model, even when a route is broken.
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === app.origin && request.method() === 'GET' && !url.pathname.startsWith('/v1/'))
      return route.continue()
    const port = Number(url.port)
    const id = port === 8080 ? 'lfm3-omni' : models.find((m) => m.port === port)?.id
    const blocked = async () => {
      errors.push('Unexpected request ' + request.method() + ' ' + url)
      await route.abort()
    }
    if (url.origin !== 'http://127.0.0.1:' + port || !id || url.search) return blocked()
    const headers = {
      'Access-Control-Allow-Origin': app.origin,
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.method() === 'GET' && url.pathname === '/v1/models') {
      discoveries.push(port)
      return route.fulfill({ headers, json: { data: [{ id: mismatch ? 'wrong-model' : id }] } })
    }
    if (request.method() !== 'POST' || url.pathname !== '/v1/chat/completions') return blocked()

    const body = request.postDataJSON()
    requests.push({ port, body })
    const firstTurn = requests.length === 1
    const message = firstTurn
      ? {
          role: 'assistant',
          content: '',
          tool_calls: [
            { id: 'call1', type: 'function', function: { name: 'list_tasks', arguments: '{}' } },
          ],
        }
      : { role: 'assistant', content: 'Fixture answer from ' + id }
    return route.fulfill({
      headers,
      json: {
        model: id,
        choices: [{ index: 0, message, finish_reason: firstTurn ? 'tool_calls' : 'stop' }],
        usage: { prompt_tokens: 32, completion_tokens: 4, total_tokens: 36 },
        timings: { prompt_ms: 20, predicted_ms: 333, predicted_per_second: 12 },
      },
    })
  })

  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const checkbox = (name) => dialog.getByRole('checkbox', { name, exact: true })
  const traces = dialog.locator('.trace')
  const ask = async (id, file) => {
    if (file)
      await page
        .locator('.assistant input[type=file]')
        .setInputFiles(fileURLToPath(new URL('./fixtures/' + file, import.meta.url)))
    await page.getByLabel('Ask assistant').fill('Inspect this item. Private prompt marker.')
    await click('Send to local model')
    await page
      .locator('.output')
      .getByText('Fixture answer from ' + id, { exact: true })
      .waitFor()
  }

  await page.goto(app.href)
  await click('Skip setup')
  await click('Open editor')
  await page.locator('.ProseMirror').waitFor()
  const original = await page.locator('.ProseMirror').innerText()
  await click('Settings')
  await click('Geek mode')
  await checkbox('Geek mode').check()
  assert.equal(await traces.count(), 0)
  await click('Close')
  assert.equal(requests.length, 0)

  await ask('lfm3-omni')
  assert.equal(requests.length, 2)
  const [first, second] = requests
  assert.equal(first.port, 8080)
  assert.equal(first.body.model, 'lfm3-omni')
  assert(first.body.tools.some((t) => t.function.name === 'list_tasks'))
  assert.equal(first.body.stream, false)
  assert.equal(second.port, first.port)
  assert.equal(second.body.model, first.body.model)
  const result = second.body.messages.at(-1)
  assert.equal(result.role, 'tool')
  assert.equal(result.tool_call_id, 'call1')
  assert.match(result.content, /Reserve a night/)
  assert.doesNotMatch(JSON.stringify(second.body), /Sketch the studio homepage/)
  await page.mouse.move(1, 1)
  await page.screenshot({ animations: 'disabled', path: '/tmp/geek-assistant.png' })
  await click('Settings')
  await click('Geek mode')
  assert.equal(await traces.count(), 1)
  const telemetry = await traces.first().innerText()
  assert.match(telemetry, /list_tasks/)
  assert.match(telemetry, /lfm3-omni/)
  assert.match(telemetry, /72 tokens/)
  assert.deepEqual(await traces.locator('.metricgrid b').allTextContents(), ['64', '8', '12', '1'])
  assert.equal(await traces.locator('.step').count(), 2)
  assert.match(telemetry, /Prompt 20 ms · Generation 333 ms/)
  await page.mouse.move(1, 1)
  await page.screenshot({ animations: 'disabled', path: '/tmp/geek-trace.png' })

  await click('Models')
  for (const { tab, port, id } of models) {
    await click(tab)
    await checkbox('Use LFM3 default').uncheck()
    await dialog.getByLabel('Model ID', { exact: true }).fill(id)
    await dialog.getByLabel('Port', { exact: true }).fill(String(port))
    await checkbox('Allow tools').uncheck()
    await click('Save model')
  }
  await page.mouse.move(1, 1)
  await page.screenshot({ animations: 'disabled', path: '/tmp/geek-models.png' })
  await click('Close')
  assert.equal(requests.length, 2)

  for (const { id, file, port, tab } of models) {
    const before = requests.length
    const discoveryCount = discoveries.length
    await ask(id, file)
    assert.equal(requests.length, before + 1)
    assert.deepEqual(discoveries.slice(discoveryCount), [port])
    const sent = requests.at(-1)
    assert.equal(sent.port, port)
    assert.equal(sent.body.model, id)
    assert.equal(sent.body.tools, undefined)
    const payload = sent.body.messages.at(-1).content
    if (tab === 'Text') assert.equal(typeof payload, 'string')
    if (tab === 'Vision') assert.match(payload[0].image_url.url, /^data:image\/jpeg;base64,/)
    if (tab === 'Audio') {
      assert.equal(payload[0].input_audio.format, 'wav')
      assert.equal(
        Buffer.from(payload[0].input_audio.data, 'base64').toString('ascii', 0, 4),
        'RIFF',
      )
    }
    if (tab === 'Video') {
      // The default route sends sampled frames. It never attaches audio or the original file.
      const frames = payload.filter((item) => item.type !== 'text')
      assert(frames.length > 1 && frames.length <= 6)
      for (const frame of frames) assert.match(frame.image_url.url, /^data:image\/jpeg;base64,/)
    }
  }
  // A user must opt in before the full file, including audio, can be sent.
  await click('Settings')
  await click('Models')
  await click('Video')
  await checkbox('Send full video with sound (requires FFmpeg)').check()
  await click('Close')
  const video = models.at(-1)
  await ask(video.id, video.file)
  const native = requests.at(-1)
  assert.equal(native.port, video.port)
  const clip = native.body.messages.at(-1).content[0]
  assert.equal(clip.type, 'input_video')
  assert.deepEqual(
    Buffer.from(clip.input_video.data, 'base64'),
    await readFile(new URL('./fixtures/' + video.file, import.meta.url)),
  )

  assert.equal(await page.locator('.ProseMirror').innerText(), original)
  await click('Settings')
  await click('Geek mode')
  assert.equal(await traces.count(), 2 + models.length)
  const log = await traces.allTextContents()
  for (const { id } of models) assert(log.some((item) => item.includes(id)))
  assert.doesNotMatch(
    log.join(' '),
    /Private prompt marker|Fixture answer from|green-speech.mp4|Reserve a night/,
  )
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  assert.doesNotMatch(stored, /Private prompt marker|Fixture answer from/)
  await click('Clear history')
  assert.equal(await traces.count(), 0)
  await click('Close')
  await click('Settings')
  await click('Geek mode')
  assert.equal(await traces.count(), 0)
  await click('Close')
  // A mismatched server must never receive the note, and there must be no fallback.
  mismatch = true
  const before = requests.length
  await page.getByLabel('Ask assistant').fill('This should stay in the browser')
  await click('Send to local model')
  await page
    .locator('.output')
    .getByText(/No note text was sent/)
    .waitFor()
  assert.equal(discoveries.at(-1), models[0].port)
  assert.equal(requests.length, before)
  assert.deepEqual(errors, [])
  console.log('Passed local AI browser checks with synthetic responses and media')
} catch (error) {
  await page.mouse.move(1, 1)
  await page.screenshot({ animations: 'disabled', path: '/tmp/geek-failure.png' })
  if (errors.length) console.error(errors)
  throw error
} finally {
  await browser.close()
}
