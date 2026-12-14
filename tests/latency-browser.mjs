// APP_URL=http://127.0.0.1:3000 node tests/latency-browser.mjs
// Hold synthetic model responses past cancellation and real UI deadlines.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { budgets } from '../src/latency.ts'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  serviceWorkers: 'block',
})
page.setDefaultTimeout(8000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const source = page.getByLabel('Markdown source', { exact: true })
const output = page.locator('.assistant .output')
const quick = output.locator('.quick-ai')
const composer = page.getByLabel('Ask assistant')
const saved = () => page.evaluate(() => localStorage.getItem('dayleaf-personal-v1'))

try {
  await page.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET' && url.origin === app.origin && !url.pathname.startsWith('/v1/'))
      return route.continue()
    errors.push('Unexpected network request ' + url.origin)
    return route.abort()
  })
  await page.addInitScript(() => {
    const text = { model: 'fixture-text', port: 18217, tools: true }
    const decision = { model: 'd1-2b', port: 18218, tools: false }
    localStorage.setItem(
      'dayleaf-model-preferences-v1',
      JSON.stringify({ routes: { Text: text }, decision, geek: true, quickAI: true }),
    )
    localStorage.setItem(
      'dayleaf-profile-v1',
      JSON.stringify({
        voice: false,
        replies: false,
        conversation: false,
        tools: true,
        geek: true,
      }),
    )
    const calls = (window.fixtureCalls = [])
    const decisions = (window.fixtureDecisions = [])
    const original = window.fetch
    window.fetch = async (url, init) => {
      if (String(url) === 'http://127.0.0.1:18218/v1/models')
        return Response.json({ data: [{ id: decision.model }] })
      if (String(url) === 'http://127.0.0.1:18218/v1/systemone') {
        decisions.push({ request: JSON.parse(init.body), signal: init.signal })
        return new Promise(() => {})
      }
      if (String(url) === 'http://127.0.0.1:18217/v1/models')
        return Response.json({ data: [{ id: text.model }] })
      if (String(url) !== 'http://127.0.0.1:18217/v1/chat/completions') return original(url, init)
      // Deliberately ignore abort in the mock. Its response may arrive at any time.
      return new Promise((resolve) => {
        const call = {
          request: JSON.parse(init.body),
          started: performance.now(),
          finish: (content) =>
            resolve(Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })),
        }
        calls.push(call)
        init.signal.addEventListener('abort', () => (call.aborted = performance.now()), {
          once: true,
        })
      })
    }
  })
  await page.goto(app.href)
  await click('Open editor')
  await click('Note options')
  await click('Markdown source')
  const original = await source.inputValue()
  const stored = await saved()

  const start = async (name, index) => {
    await click(name)
    await page.waitForFunction((i) => window.fixtureCalls.length > i, index)
    const req = await page.evaluate((i) => window.fixtureCalls[i].request, index)
    assert.equal(req.model, 'fixture-text')
    assert.equal(req.tools, undefined)
    assert.doesNotMatch(JSON.stringify(req), /Sketch the studio homepage|Private composer marker/)
    return JSON.stringify(req)
  }
  const finish = (index, content) =>
    page.evaluate(([i, text]) => window.fixtureCalls[i].finish(text), [index, content])
  const aborted = async (index) => {
    await page.waitForFunction((i) => window.fixtureCalls[i].aborted !== undefined, index)
    return page.evaluate((i) => {
      const call = window.fixtureCalls[i]
      return call.aborted - call.started
    }, index)
  }

  // An unavailable model must not gate either the instant answer or input.
  assert.match(await start('Summarize note', 0), /Two weeks in Japan/)
  const instant = page.locator('.assistant .output > p').first()
  const summary = await instant.innerText()
  assert(summary.trim() && !summary.includes('Working locally'))
  assert(await output.getByRole('button', { name: 'Append to note' }).isEnabled())
  await composer.fill('Private composer marker')
  assert.equal(await composer.inputValue(), 'Private composer marker')
  assert(await button('Find action items').isEnabled())
  assert.equal(await page.evaluate(() => window.fixtureCalls[0].aborted), undefined)
  await quick
    .filter({ hasText: /Instant result kept/ })
    .waitFor({ timeout: budgets.summary + 3000 })
  assert((await aborted(0)) < budgets.summary + 2000)
  assert.equal(await instant.innerText(), summary)
  await finish(0, 'Expired summary marker')
  await click('Settings')
  await click('Geek mode')
  const trace = page.locator('.trace').first()
  await trace.getByText(/Timed out/).waitFor()
  await trace.getByText(/Quick summary · Limit 3.50 s/).waitFor()
  await page.getByText('Time limits by action', { exact: true }).click()
  await page
    .locator('.time-limits')
    .getByText('Command suggestion', { exact: false })
    .last()
    .waitFor()
  assert.doesNotMatch(
    await trace.innerText(),
    /Two weeks in Japan|Private composer|Expired summary/,
  )
  await click('Close')
  assert.equal(await instant.innerText(), summary)
  assert.equal(await quick.locator('summary').count(), 0)

  // A new action owns the UI even if a previous completion arrives later.
  await start('Find action items', 1)
  await start('Suggest tags', 2)
  await aborted(1)
  await finish(2, '["slow-travel"]')
  const review = quick.locator('summary').filter({ hasText: 'Review local AI' })
  await review.click()
  await finish(1, '[1]')
  await button('Add tag slow-travel').waitFor()
  assert.equal(await source.inputValue(), original)
  assert.equal(await saved(), stored)
  assert.equal(await composer.inputValue(), 'Private composer marker')

  // Explicit selection must exclude other lines, other notes and composer text.
  const selected = 'The best part of Kyoto is the hour before the city wakes up.'
  assert(original.includes(selected))
  await source.evaluate((el, text) => {
    const from = el.value.indexOf(text)
    el.focus()
    el.setSelectionRange(from, from + text.length)
  }, selected)
  await page.keyboard.press('Control+j')
  await button('Clear selection').waitFor()
  const scoped = await start('Summarize note', 3)
  assert(scoped.includes(selected))
  assert.doesNotMatch(scoped, /Two weeks in Japan|Reserve a night|Gion/)
  const improvement = 'Kyoto is quietest just before the city wakes.'
  await finish(3, improvement)
  await review.click()
  await quick.getByText(improvement).waitFor()
  assert.equal(await saved(), stored)
  assert.equal(await source.inputValue(), original)
  await click('Append AI summary')
  await page.waitForFunction(
    (text) => document.querySelector('.raw').value.includes(text),
    improvement,
  )
  assert.equal((await source.inputValue()).split(improvement).length, 2)

  // A manual edit also invalidates any unreviewed model result.
  if (await button('Clear selection').isVisible()) await click('Clear selection')
  await start('Summarize note', 4)
  const edited = original + '\n\nA newer draft.'
  await source.fill(edited)
  await aborted(4)
  await finish(4, 'Obsolete draft marker')
  await quick.waitFor({ state: 'hidden' })
  assert.equal(await source.inputValue(), edited)
  assert.equal(await page.evaluate(() => window.fixtureCalls.length), 5)

  // A decision model that never replies cannot capture the keyboard or lose a command.
  await click('Voice home')
  const command = page.getByRole('textbox', { name: 'Command', exact: true })
  const voice = page.locator('.voice-result .answer')
  const send = async (text) => {
    await command.fill(text)
    await command.press('Enter')
  }
  const choosing = async (phrase, index) => {
    await send(phrase)
    await page.waitForFunction((i) => window.fixtureDecisions.length > i, index)
    const req = await page.evaluate((i) => window.fixtureDecisions[i].request, index)
    assert.equal(req.state, phrase)
    assert.doesNotMatch(JSON.stringify(req), /Two weeks in Japan|A newer draft/)
    await button('Stop choosing').waitFor()
    assert(await command.isEditable())
  }
  await choosing('inspect the nearby references', 0)
  await command.fill('A different idea')
  await button('Stop choosing').waitFor({ state: 'hidden' })
  assert.equal(await command.inputValue(), 'A different idea')
  assert(await page.evaluate(() => window.fixtureDecisions[0].signal.aborted))

  const question = 'Which checkboxes are unfinished in this text?'
  await choosing(question, 1)
  await voice
    .filter({ hasText: 'No suggestion in time. Edit your command or try again.' })
    .waitFor({ timeout: budgets.command + 3000 })
  assert(await page.evaluate(() => window.fixtureDecisions[1].signal.aborted))
  assert.equal(await command.inputValue(), question)
  assert(await command.isEditable())
  assert.equal(await button('Confirm').count(), 0)

  // The optional summary is available for review alongside the immediate reply.
  const beforeVoice = await saved()
  await send('summarize this note')
  await page.waitForFunction(() => window.fixtureCalls.length === 6)
  const immediate = await voice.innerText()
  assert.match(immediate, /Japan|Kyoto|camera|wandering/)
  const alternative = page.locator('.voice-summary')
  assert.equal(await alternative.count(), 0)
  await finish(5, improvement)
  await alternative.getByText('Review local AI summary', { exact: true }).click()
  assert.equal(await alternative.locator('p').innerText(), improvement)
  assert.equal(await voice.innerText(), immediate)
  assert.equal(await saved(), beforeVoice)
  assert.equal(await page.evaluate(() => window.fixtureDecisions.length), 2)
  await click('Workspace settings')
  await click('Models')
  await page.getByLabel('Improve quick actions with local AI').uncheck()
  await click('Close')
  await send('summarize this note')
  await voice.getByText(immediate, { exact: true }).waitFor()
  assert.equal(await alternative.count(), 0)
  assert.equal(await page.evaluate(() => window.fixtureCalls.length), 6)
  assert.deepEqual(errors, [])
  console.log(
    'Passed editor and voice deadlines, command recovery, stale result, scope and review checks with synthetic inference',
  )
} finally {
  await browser.close()
}
