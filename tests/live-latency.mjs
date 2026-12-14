// Real local Text endpoint, disposable Chromium profile and synthetic note.
// Time is measured inside the page to exclude the automation round trip.
// Run once with LFM3_TEST_PORT for the model and once with BASELINE=1.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { budgets } from '../src/latency.ts'
import { arch, platform } from 'node:os'

const origin = process.env.APP_URL || 'http://127.0.0.1:4173'
const port = Number(process.env.LFM3_TEST_PORT || 8080)
const baseline = process.env.BASELINE === '1'
const passes = Number(process.env.PASSES || 2)
if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535
)
  throw Error('Use loopback ports.')
if (!Number.isInteger(passes) || passes < 1 || passes > 50) throw Error('Use 1 to 50 passes.')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (platform() === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
})
const source = [
  'The art show opens Friday at noon.',
  'The venue is the library.',
  'The public can attend for free.',
  'Print the posters by Thursday.',
].join('\n')
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(8000)
  let generations = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/v1/chat/completions')) generations++
  })
  await page.addInitScript(
    ({ port, baseline }) => {
      const Text = { port, model: 'lfm3-omni', tools: false }
      localStorage.setItem(
        'dayleaf-profile-v1',
        JSON.stringify({
          voice: false,
          geek: true,
          replies: false,
          conversation: false,
          tools: true,
        }),
      )
      localStorage.setItem(
        'dayleaf-model-preferences-v1',
        JSON.stringify({ quickAI: !baseline, geek: true, routes: { Text } }),
      )
    },
    { port, baseline },
  )
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(origin)
  await click('Open editor')
  await click('Note options')
  await click('Markdown source')
  const raw = page.getByLabel('Markdown source', { exact: true })
  await raw.fill(source)
  const composer = page.getByLabel('Ask assistant')
  await page.evaluate(() => document.fonts.ready)
  console.log(platform(), arch(), browser.version(), baseline ? 'Instant only' : 'Local AI')
  const actions = [
    ['summary', 'Summarize note'],
    ['tasks', 'Find action items'],
    ['tags', 'Suggest tags'],
  ]
  for (let pass = 1; pass <= passes; pass++) {
    for (const [key, name] of actions) {
      if (await page.locator('.assistant .output').count()) await click('Dismiss')
      await composer.fill('')
      await page.evaluate(() => {
        const state = (window.measurement = { start: 0, ready: 0, inputs: [] })
        document.addEventListener(
          'click',
          () => {
            state.start = performance.now()
            requestAnimationFrame(() => {
              if (document.querySelector('.assistant .output > p, .assistant .output .chips'))
                state.ready = performance.now() - state.start
            })
          },
          { once: true, capture: true },
        )
        const input = document.querySelector('.assistant textarea')
        input.oninput = (event) => {
          const start = event.timeStamp
          requestAnimationFrame(() => state.inputs.push(performance.now() - start))
        }
      })
      const before = generations
      await click(name)
      await composer.pressSequentially('editing', { delay: 45 })
      await page.waitForFunction(() => window.measurement.inputs.length === 7)
      assert.equal(await composer.inputValue(), 'editing')
      const quick = page.locator('.assistant .quick-ai')
      if (!baseline)
        await quick
          .filter({ hasText: /Review local AI|Instant result kept/ })
          .waitFor({ timeout: budgets[key] + 3000 })
      const { ready, inputs } = await page.evaluate(() => window.measurement)
      assert(ready > 0, 'The initial result must render independently of the model')
      const offered = !!(await quick.locator('summary').count())
      if (offered && key === 'tasks') {
        const lines = await quick.locator('p').allTextContents()
        assert.deepEqual(lines, ['Print the posters by Thursday.'])
      }
      assert.equal(await raw.inputValue(), source)
      const result = {
        pass,
        key,
        firstFrameMs: Math.round(ready),
        maxInputToFrameMs: Math.round(Math.max(...inputs)),
        offered,
        generations: generations - before,
      }
      const reused = await quick.getByText('Reused on this device', { exact: true }).isVisible()
      if (reused) {
        assert(!baseline && pass > 1)
        assert.equal(result.generations, 0, 'A cached result must not generate another request')
        result.status = 'Reused'
      } else if (!baseline) {
        await click('Settings')
        await click('Geek mode')
        result.status = await page.locator('.trace summary small').first().innerText()
        await click('Close')
      }
      console.log(JSON.stringify(result))
    }
  }
} finally {
  await browser.close()
}
