// App-level layout choices, including a d1 fixture that ignores cancellation.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
  args: [
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' +
      fileURLToPath(new URL('./fixtures/speech.wav', import.meta.url)),
  ],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  permissions: ['microphone'],
  locale: 'en-US',
  serviceWorkers: 'block',
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(8500)
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const text = page.getByLabel('Captured thought', { exact: true })
const mode = button('Writing view')
const type = async (s) => {
  const input = page.getByLabel('Command', { exact: true })
  if (!(await input.isVisible())) await click('Type a command')
  await input.fill(s)
  await input.press('Enter')
  await text.waitFor()
}
async function shot(name) {
  if (!process.env.FLOW_SHOTS) return
  await page.mouse.move(0, 0)
  await page.evaluate(async () => {
    document.activeElement?.blur()
    await document.fonts.ready
  })
  await page.screenshot({
    path: process.env.FLOW_SHOTS + '/Flow-' + name + '.png',
    animations: 'disabled',
  })
}
try {
  await page.addInitScript(() => {
    localStorage.setItem(
      'dayleaf-profile-v1',
      JSON.stringify({
        voice: true,
        eyes: true,
        geek: true,
        tools: true,
        conversation: false,
        replies: false,
      }),
    )
    localStorage.setItem(
      'dayleaf-model-preferences-v1',
      JSON.stringify({
        geek: true,
        quickAI: true,
        decision: { port: 18432, model: 'd1-2b', tools: false },
      }),
    )
    const realFetch = window.fetch
    const calls = (window.decisions = [])
    window.fetch = async (url, init) => {
      if (String(url) === 'http://127.0.0.1:18432/v1/models')
        return Response.json({ data: [{ id: 'd1-2b' }] })
      if (String(url) === 'http://127.0.0.1:18432/v1/systemone') {
        const request = JSON.parse(init.body)
        // Tool composition is independent of document intent. An explicit view
        // may still ask for tools but must never request a different format.
        if ('format' in request.questions.route.criteria) {
          const probabilities = Object.fromEntries(
            Object.keys(request.questions.route.criteria).map((id) => [
              id,
              id === 'clarify' ? 1 : 0,
            ]),
          )
          return Response.json({
            answers: { route: { type: 'choice', choice: 'clarify', probabilities } },
          })
        }
        const route = {
          type: 'choice',
          choice: 'journal',
          probabilities: { journal: 0.95, note: 0.02, blog: 0.01, clarify: 0.02 },
        }
        const answer = () => Response.json({ answers: { route } })
        return new Promise((resolve) => {
          calls.push({
            request: JSON.parse(init.body),
            signal: init.signal,
            finish: () => resolve(answer()),
          })
          if (calls.length === 1) resolve(answer())
        })
      }
      if (String(url) === 'http://127.0.0.1:8080/v1/chat/completions') {
        const phrase =
          'I left my headphones at home this morning. Halfway to the station, I realized I could hear the river all the way from the street.'
        return Response.json({ choices: [{ message: { content: phrase }, finish_reason: 'stop' }] })
      }
      return realFetch(url, init)
    }
  })
  await page.clock.setFixedTime(new Date('2026-05-17T12:30:00'))
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:3000/')
  const entry =
    'I left my headphones at home this morning. Halfway to the station, I realized I could hear the river all the way from the street.'
  await type(entry)
  await mode.filter({ hasText: 'Journal' }).waitFor()
  assert.equal(await page.evaluate(() => window.decisions[0].request.state), entry)
  assert.equal(await page.locator('.nb-tags,.nb-footer,.nb-format').count(), 0)
  assert.equal(await text.innerText(), entry)
  await shot('Journal')
  await click('Dismiss answer')
  await click('Discard')
  await type('I walked home through the orchard after work.')
  await page.waitForFunction(() => window.decisions.length === 2)
  await text.fill('I want this as a note.')
  await page.waitForFunction(() => window.decisions[1].signal.aborted)
  await page.evaluate(() => window.decisions[1].finish())
  await click('Formatting')
  await button('Bold').waitFor()
  await click('Formatting')
  assert.equal(await mode.innerText(), 'Note')
  assert.equal(await text.innerText(), 'I want this as a note.')
  await click('Dismiss answer')
  await click('Discard')
  await click('Blog post')
  await text.fill(
    'There’s a stretch of the river in Kyoto where the city goes quiet. At six in the morning, the only sound is the click of a bicycle rolling over the bridge.',
  )
  await text.press('End')
  await text.press('Enter')
  await text.press('Control+Alt+2')
  await page.keyboard.insertText('The long way back')
  await text.press('Enter')
  await page.keyboard.insertText(
    'I started leaving the map in my pocket. One turn led to a tiny bakery, another to a garden with a single wooden bench. By the time I found the river again, the bread was still warm.',
  )
  await page.getByLabel('Page title', { exact: true }).fill('Kyoto before the city wakes')
  await click('Add tag')
  await page.getByLabel('New tag', { exact: true }).fill('slow travel')
  await page.getByLabel('New tag', { exact: true }).press('Enter')
  await button('Remove tag kyoto').waitFor()
  await button('Remove tag slow-travel').waitFor()
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate(() => window.decisions.length), 2)
  assert.equal(await mode.innerText(), 'Blog post')
  await shot('Notebook')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('Notebook-Phone')
  assert(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('.nb-toolbar').scrollWidth <= innerWidth,
    ),
  )
  await page.setViewportSize({ width: 1440, height: 960 })
  await click('Dismiss answer')
  await click('Discard')
  await click('Brain dump')
  await click('Record dictation')
  await page.locator('.nb-glancing .notebook-live').waitFor()
  assert.equal(await text.isVisible(), false)
  assert.equal(await button('Formatting').isVisible(), false)
  await shot('Glance')
  await click('Edit page')
  await text.fill('A typed line.')
  await click('Stop recording')
  await text.filter({ hasText: 'headphones' }).waitFor()
  assert((await text.innerText()).startsWith('A typed line.'))
  assert.equal(await page.evaluate(() => window.decisions.length), 2)
  assert.deepEqual(errors, [])
  console.log(
    'Passed automatic intent, explicit views, late decisions, glance and concurrent edits',
  )
} finally {
  await browser.close()
}
