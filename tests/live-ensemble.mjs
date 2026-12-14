// End-to-end synthetic audio through two real local models. No vault or network data.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
const base = process.env.APP_URL || 'http://127.0.0.1:4173'
const port = Number(process.env.LFM3_TEST_PORT || 8080)
const d1 = Number(process.env.D1_TEST_PORT || 8087)
const model = process.env.D1_TEST_MODEL || 'd1-2b'
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base))
for (const p of [port, d1]) assert(Number.isInteger(p) && p >= 1024 && p <= 65535)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' +
      fileURLToPath(new URL('./fixtures/command.wav', import.meta.url)),
  ],
})
const page = await browser.newPage({
  permissions: ['microphone'],
  serviceWorkers: 'block',
  viewport: { width: 1420, height: 940 },
})
page.setDefaultTimeout(95000)
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const sent = []
page.on('request', (r) => {
  if (r.method() === 'POST') sent.push({ url: r.url(), body: r.postDataJSON() })
})
page.on('pageerror', (error) => console.error(error.message))
try {
  await page.addInitScript(
    ({ port, d1, model }) => {
      const route = { model: 'lfm3-omni', tools: true, port }
      localStorage.setItem(
        'dayleaf-model-preferences-v1',
        JSON.stringify({
          routes: { Text: route, Audio: route },
          decision: { model, port: d1, tools: false },
        }),
      )
    },
    { port, d1, model },
  )
  await page.goto(base)
  await click('Continue')
  await click('Choose myself')
  await page.getByLabel('Geek mode').check()
  await page.getByLabel('Spoken replies').uncheck()
  await click('Continue')
  await click('Open Flow')
  await click('Drop a thought')
  await page.getByRole('button', { name: 'Stop recording' }).waitFor()
  await page.waitForTimeout(3350)
  if (await page.getByRole('button', { name: 'Stop recording' }).isVisible())
    await click('Stop recording')
  await page
    .locator('.voice-result .answer')
    .filter({ hasNotText: /Choosing an action/ })
    .waitFor()
  console.log(await page.locator('.voice-result').innerText())
  assert.equal(sent.length, 2)
  assert.equal(sent[0].body.tools, undefined)
  assert.equal(sent[1].url, 'http://127.0.0.1:' + d1 + '/v1/systemone')
  assert.match(sent[1].body.state, /^Which checkboxes are unfinished in this text[?.]?$/i)
  assert(sent[1].body.questions.route.criteria.list_tasks)
  assert(!JSON.stringify(sent[1].body).includes('Japan field notes'))
  assert.match(await page.locator('.voice-result').innerText(), /list_tasks/)
  await page.screenshot({ path: '/tmp/ensemble-suggestion.png', animations: 'disabled' })
  await click('Confirm')
  await page.getByRole('button', { name: 'Drop a thought' }).waitFor()
  const answer = await page.locator('.voice-result .answer').innerText()
  assert.match(answer, /ryokan|Hakone/i)
  assert.match(answer, /film|camera/i)
  assert.equal(sent.length, 4)
  assert.deepEqual(
    sent[2].body.tools.map((t) => t.function.name),
    ['list_tasks'],
  )
  assert.deepEqual(sent[3].body.tools, sent[2].body.tools)
  assert.equal(sent[3].body.tool_choice, 'none')
  assert.doesNotMatch(JSON.stringify(sent.slice(2)), /little less planning|narrow canal/)
  assert.doesNotMatch(JSON.stringify(sent[2]), /ryokan|Hakone/i)
  assert(sent[3].body.messages.some((m) => m.role === 'tool'))
  await click('Workspace settings')
  await click('Geek mode')
  assert.equal(await page.locator('.trace').count(), 3)
  for (const name of ['Decision', 'Audio', 'Text', 'list_tasks'])
    assert((await page.locator('.localprefs').innerText()).includes(name))
  await page.screenshot({ path: '/tmp/ensemble-trace.png', animations: 'disabled' })
  console.log('Passed live audio → d1 → explicit approval → one allowed tool → model response.')
} catch (e) {
  await page.screenshot({ path: '/tmp/ensemble-error.png', animations: 'disabled' })
  throw e
} finally {
  await browser.close()
}
