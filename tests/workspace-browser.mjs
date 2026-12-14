// APP_URL=http://127.0.0.1:3000 node tests/workspace-browser.mjs
// Use a disposable profile and an in-page d1 fixture. No model server is contacted.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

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
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const editor = page.getByRole('textbox', { name: 'Captured thought', exact: true })
const tags = page.locator('.nb-tags')
const aid = (name) => page.getByRole('region', { name, exact: true })
const storage = (key) => page.evaluate((key) => localStorage.getItem(key), key)
const notes = () => storage('dayleaf-personal-v1')
const layout = () => storage('dayleaf-writing-layout-v1-note')
const selection = () => page.evaluate(() => window.getSelection().toString())
const command = async (words) => {
  await click('Writing commands')
  const field = page.getByLabel('Writing command', { exact: true })
  await field.fill(words)
  await field.press('Enter')
  await field.waitFor({ state: 'hidden' })
}
const discard = async () => {
  await click('Dismiss answer')
  await click('Discard')
  await editor.waitFor({ state: 'hidden' })
}

try {
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).origin === app.origin) return route.continue()
    errors.push('Unexpected network request to ' + new URL(req.url()).origin)
    return route.abort()
  })
  await page.addInitScript(() => {
    localStorage.setItem(
      'dayleaf-profile-v1',
      JSON.stringify({
        voice: false,
        eyes: true,
        replies: false,
        conversation: false,
        geek: false,
        tools: true,
      }),
    )
    const key = 'dayleaf-model-preferences-v1'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ quickAI: false }))
    const calls = (window.decisions = [])
    const original = window.fetch
    window.fetch = async (url, init) => {
      if (String(url) === 'http://127.0.0.1:18432/v1/models')
        return Response.json({ data: [{ id: 'd1-2b' }] })
      if (String(url) !== 'http://127.0.0.1:18432/v1/systemone') return original(url, init)
      // Resolve by hand, even if the consumer aborts the request.
      const request = JSON.parse(init.body)
      return new Promise((resolve) => {
        calls.push({
          request,
          started: performance.now(),
          signal: init.signal,
          finish() {
            const probabilities = Object.fromEntries(
              Object.keys(request.questions.route.criteria).map((id) => [
                id,
                id === 'format' ? 1 : 0,
              ]),
            )
            const route = { type: 'choice', choice: 'format', probabilities }
            resolve(Response.json({ answers: { route } }))
          },
        })
      })
    }
  })
  await page.goto(app.href)
  await click('Brain dump')
  const initial = await notes()
  assert(initial)

  // Show both panels without rebuilding the page or losing the editor's selected range.
  const heading = 'Stargazing'
  const commitment = 'I need to pack binoculars.'
  await editor.fill(heading)
  await editor.press('End')
  await editor.press('ControlOrMeta+Alt+2')
  await editor.press('Enter')
  await page.keyboard.insertText(commitment)
  // Select the heading itself. Home and End depend on the OS keymap and
  // visual line layout, neither of which is part of the panel behavior.
  await editor.getByRole('heading', { name: heading, exact: true }).selectText()
  assert.equal(await selection(), heading)
  const before = await editor.innerHTML()
  await command('show outline and tasks')
  await aid('Outline').getByRole('button', { name: heading }).waitFor()
  const suggested = aid('Tasks').getByTitle('Make this a task')
  assert.equal(await suggested.innerText(), commitment)
  assert(await tags.isVisible())
  await command('hide tags')
  assert(!(await tags.isVisible()))
  assert.equal(await layout(), null)
  await command('remember this layout')
  const preference = await layout()
  const saved = JSON.parse(preference)
  saved.hide.sort()
  assert.deepEqual(saved, {
    show: ['outline', 'tasks'],
    hide: ['connections', 'format', 'review', 'tags'],
  })
  assert.equal(await editor.innerHTML(), before)
  await editor.focus()
  // ProseMirror synchronizes the DOM range asynchronously after focus.
  // Observe the restored selection without selecting the heading again.
  await page.waitForFunction((text) => window.getSelection()?.toString() === text, heading, {
    timeout: 1000,
  })
  assert.equal(await selection(), heading)
  assert.equal(await editor.getByRole('checkbox').count(), 0)
  await suggested.click()
  const checkbox = editor.getByRole('checkbox')
  await checkbox.waitFor()
  assert(!(await checkbox.isChecked()))
  await aid('Tasks').getByTitle('Toggle task').click()
  assert(await checkbox.isChecked())
  assert.equal(await editor.getByRole('heading').innerText(), heading)
  assert.equal(await notes(), initial)
  await discard()

  // A saved arrangement belongs only to the chosen writing view. Focus is temporary.
  await click('Blog post')
  await tags.waitFor()
  assert.equal(await page.locator('.nb-aids').count(), 0)
  await click('Dismiss answer')
  await click('Brain dump')
  await aid('Outline').waitFor()
  await aid('Tasks').waitFor()
  assert(!(await tags.isVisible()))
  const passage = 'There were three moons in the telescope.'
  await editor.fill(passage)
  await command('just my words')
  assert(!(await tags.isVisible()))
  assert.equal(await page.locator('.nb-footer').count(), 0)
  assert.equal(await layout(), preference)
  assert.equal(await editor.innerText(), passage)
  await command('forget this layout')
  assert.equal(await layout(), null)
  await tags.waitFor()
  assert.equal(await page.locator('.nb-aids').count(), 0)
  assert.equal(await editor.innerText(), passage)
  assert.equal(await notes(), initial)
  await discard()

  // The definition stays out of the card until the writer chooses to reveal it.
  await click('Brain dump')
  const definition = 'Osmosis: Water moving across a membrane.'
  await editor.fill(definition)
  await command('quiz me')
  const quiz = page.locator('.nb-cards')
  const hiddenAnswer = async () => {
    await quiz.getByText(/Osmosis/).waitFor()
    assert(!(await editor.isVisible()))
    assert(!(await page.getByLabel('Page title').isVisible()))
    assert.doesNotMatch(
      await page.locator('.nb-book').innerText(),
      /Water moving across a membrane/i,
    )
    assert.doesNotMatch(await quiz.textContent(), /Water moving across a membrane/i)
  }
  await hiddenAnswer()
  if (process.env.FLOW_SHOTS) {
    await page.mouse.move(1, 1)
    await page.screenshot({
      path: process.env.FLOW_SHOTS + '/Flow-Study.png',
      animations: 'disabled',
    })
  }
  await quiz.getByRole('button', { name: 'Reveal answer', exact: true }).click()
  await quiz.getByText(/Water moving across a membrane/i).waitFor()
  await click('Start again')
  await hiddenAnswer()
  await click('Hide Study cards')
  // A second pinned panel must not expose the source, even on a small screen.
  await page.setViewportSize({ width: 390, height: 844 })
  await command('show outline and study cards')
  await hiddenAnswer()
  assert(!(await aid('Outline').isVisible()))
  await click('Hide Study cards')
  await aid('Outline').waitFor()
  assert.equal(await editor.innerText(), definition)
  assert.equal(await notes(), initial)
  await discard()

  // Pinning a card panel on an empty page must leave a writable editor.
  // Adding the first definition does not silently start a future quiz.
  await click('Brain dump')
  await command('quiz me')
  const hint = aid('Study cards').getByText(/Write a term/)
  await hint.waitFor()
  assert(await editor.isVisible())
  await editor.fill(definition)
  await button('Start review').waitFor()
  assert(await editor.isVisible())
  await command('hide tags')
  await command('remember this layout')
  assert.deepEqual(JSON.parse(await layout()).show, ['review'])
  await discard()
  await click('Brain dump')
  await hint.waitFor()
  assert(await editor.isEditable())
  await editor.fill(definition)
  await click('Start review')
  await hiddenAnswer()
  await command('back to writing')
  assert.equal(await editor.innerText(), definition)
  await command('forget this layout')
  assert.equal(await layout(), null)
  assert.equal(await notes(), initial)
  await discard()
  await page.setViewportSize({ width: 1440, height: 960 })
  assert.equal(await page.evaluate(() => window.decisions.length), 0)

  // Enable the verified d1 route, keeping the user's explicit Note choice.
  await page.evaluate(() =>
    localStorage.setItem(
      'dayleaf-model-preferences-v1',
      JSON.stringify({ quickAI: true, decision: { port: 18432, model: 'd1-2b', tools: false } }),
    ),
  )
  await page.reload()
  const begin = async (index, hide = false) => {
    await click('Brain dump')
    if (hide) await command('hide formatting')
    const start = await page.evaluate(() => performance.now())
    await editor.fill(passage)
    await editor.press('ControlOrMeta+a')
    assert.equal(await selection(), passage)
    await page.waitForFunction((i) => window.decisions.length > i, index)
    const { request, started } = await page.evaluate((i) => {
      const { request, started } = window.decisions[i]
      return { request, started }
    }, index)
    assert(started - start >= 1200, 'The editor should wait for a pause before asking d1')
    assert.equal(request.state, passage)
    assert.equal(request.questions.route.type, 'choice')
    assert('format' in request.questions.route.criteria)
    assert.equal(await aid('Formatting').count(), 0)
  }
  const finish = (index) =>
    page.evaluate(async (i) => {
      window.decisions[i].finish()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, index)
  const aborted = (index) => page.waitForFunction((i) => window.decisions[i].signal.aborted, index)
  await begin(0)
  assert.equal(await selection(), passage)
  await finish(0)
  await aid('Formatting').getByRole('button', { name: 'Bold' }).waitFor()
  assert.equal(await selection(), passage)
  assert.equal(await editor.innerText(), passage)
  await discard()

  // A hidden panel stays hidden even when the current model suggests it.
  await begin(1, true)
  await finish(1)
  assert.equal(await aid('Formatting').count(), 0)
  await discard()

  // A late answer may neither overrule a manual choice nor change an edited page.
  await begin(2)
  await command('hide formatting')
  await aborted(2)
  await finish(2)
  assert.equal(await aid('Formatting').count(), 0)
  await discard()
  await begin(3)
  const correction = 'A corrected sentence.'
  await editor.fill(correction)
  await aborted(3)
  await finish(3)
  assert.equal(await aid('Formatting').count(), 0)
  assert.equal(await editor.innerText(), correction)
  assert.equal(await notes(), initial)
  assert.equal(await layout(), null)
  assert.deepEqual(errors, [])
  console.log(
    'Passed layout commands, selection, task acceptance, study cards, preferences and delayed d1',
  )
} finally {
  await browser.close()
}
