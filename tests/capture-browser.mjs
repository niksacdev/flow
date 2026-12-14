// Exercise freeform capture in a fresh Personal workspace. Inference is mocked.
// Run with APP_URL=http://127.0.0.1:3000 node tests/capture-browser.mjs.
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
  timezoneId: 'America/Los_Angeles',
  serviceWorkers: 'block',
})
page.setDefaultTimeout(7500)
const errors = []
const requests = []
const thought = 'Today I watched the fog lift over the park.'
const revised = thought + ' The library clock rang nine.'
const another = 'Later I heard the fountain start up again.'
const generated = 'I watched the fog unravel, one branch at a time.'
const blog = '# A morning walk\n\n' + generated
let unavailable = true
page.on('pageerror', (error) => errors.push(error.message))

const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const textbox = (name) => page.getByRole('textbox', { name, exact: true })
const captured = textbox('Captured thought')
const command = textbox('Command')
const notes = () => page.evaluate(() => JSON.parse(localStorage.getItem('dayleaf-personal-v1')))
const enter = async (text) => {
  if (!(await command.isVisible())) await click('Type a command')
  await command.fill(text)
  await command.press('Enter')
  await captured.waitFor()
  assert.equal(await captured.innerText(), text)
}
const view = async (label) => {
  if ((await button('Writing view').innerText()) === label) return
  await click('Writing view')
  await click(label)
}
const saved = async (text) => {
  await page.waitForFunction((needle) => {
    const all = JSON.parse(localStorage.getItem('dayleaf-personal-v1'))
    return all.some((n) => n.body.includes(needle))
  }, text)
  const all = await notes()
  const matches = all.filter((note) => note.body.includes(text))
  assert.equal(matches.length, 1)
  return matches[0]
}
const home = async () => {
  await page.locator('.title').waitFor()
  await click('Voice home')
  await button('Drop a thought').waitFor()
}
const shot = async (name) => {
  await page.mouse.move(1, 1)
  await page.screenshot({ path: '/tmp/capture-' + name + '.png', animations: 'disabled' })
}

try {
  await page.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET' && url.origin === app.origin) return route.continue()
    if (url.href === 'http://127.0.0.1:8080/v1/chat/completions') {
      const headers = {
        'Access-Control-Allow-Origin': app.origin,
        'Access-Control-Allow-Methods': 'OPTIONS, POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
      if (req.method() === 'POST') {
        requests.push(req.postDataJSON())
        if (unavailable) return route.fulfill({ headers, status: 503 })
        return route.fulfill({
          headers,
          json: {
            model: 'lfm3-omni',
            choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: blog } }],
          },
        })
      }
    }
    errors.push('Unexpected request to ' + req.url())
    return route.abort()
  })

  // Local date is July 1 even though the UTC date is July 2.
  await page.clock.setFixedTime(new Date('2031-07-02T04:59:00Z'))
  await page.goto(app.href)
  await click('Skip setup')
  await button('Drop a thought').waitFor()
  const initial = await notes()
  assert(initial.length > 0)
  await enter(thought)
  assert.equal(await button('Writing view').innerText(), 'Journal')
  assert(await button('Add to journal').isEnabled())
  await view('Note')
  for (const label of ['Save note', 'Draft blog post']) assert(await button(label).isEnabled())
  await shot('thought')
  await captured.fill(revised)
  await click('Dismiss answer')
  await click('Discard')
  await captured.waitFor({ state: 'hidden' })
  assert.deepEqual(await notes(), initial)
  assert.equal(requests.length, 0)

  // A journal entry is an append on the local day, never a new file per thought.
  await enter(thought)
  await captured.fill(revised)
  await click('Add to journal')
  const journal = await saved(revised)
  assert.equal(journal.folder, 'Daily')
  assert.equal(journal.title, '2031-07-01')
  await home()
  await enter(another)
  await view('Journal')
  await click('Add to journal')
  const updated = await saved(another)
  assert.equal(updated.id, journal.id)
  assert(updated.body.startsWith(journal.body.trimEnd()))
  assert.equal(updated.body.split(revised).length, 2)
  assert.equal((await notes()).length, initial.length + 1)
  await home()
  assert.equal(requests.length, 0)

  // An unavailable model must preserve the editable thought and offline save action.
  await enter(thought)
  await view('Note')
  await click('Draft blog post')
  await page
    .getByText(/busy|unavailable|couldn’t draft/i)
    .first()
    .waitFor()
  assert.equal(await captured.innerText(), thought)
  assert.equal(requests.length, 1)
  assert.equal((await notes()).length, initial.length + 1)
  const offline = thought + ' A crow landed on the steps.'
  await captured.fill(offline)
  await click('Save note')
  const note = await saved(offline)
  assert.notEqual(note.id, journal.id)
  await home()

  // Only the entered text belongs in a blog prompt. Saving needs separate approval.
  unavailable = false
  const before = await notes()
  await enter(thought)
  await view('Note')
  await click('Draft blog post')
  await button('Save draft').waitFor()
  // The blog layout can appear before the editor has received the final text.
  await captured.filter({ hasText: generated }).waitFor()
  assert.equal(await captured.innerText(), generated)
  assert.equal(requests.length, 2)
  for (const body of requests) {
    assert.equal(body.model, 'lfm3-omni')
    assert.equal(body.tools, undefined)
    assert.deepEqual(
      body.messages.map((m) => m.role),
      ['system', 'user'],
    )
    const text = JSON.stringify(body.messages)
    assert(text.includes(thought))
    assert.doesNotMatch(text, /A crow landed|library clock|Japan field notes|fountain start/)
  }
  await shot('draft')
  assert.deepEqual(await notes(), before)
  const revision = 'I went back the next morning.'
  assert.equal(await textbox('Page title').inputValue(), 'A morning walk')
  await captured.fill(generated + '\n\n' + revision)
  await click('Save draft')
  const draft = await saved(generated)
  assert.equal(draft.folder, 'Writing')
  assert.equal(draft.title, 'A morning walk')
  assert(draft.body.includes(revision))
  assert(!draft.body.includes('# A morning walk'))
  assert.equal((await notes()).length, before.length + 1)
  assert.deepEqual(
    (await notes()).filter((n) => n.id !== draft.id),
    before,
  )
  assert.equal(requests.length, 2)
  assert.deepEqual(errors, [])
  console.log(
    'Passed freeform capture, cancellation, daily append, offline save, isolated blog prompt and draft approval',
  )
} catch (error) {
  await shot('failure')
  if (errors.length) console.error(errors)
  throw error
} finally {
  await browser.close()
}
