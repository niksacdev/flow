// APP_URL=http://127.0.0.1:3000 node tests/notebook-browser.mjs
// A real browser recording and a synthetic, manually paced local SSE endpoint.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const audio = fileURLToPath(new URL('./fixtures/command.wav', import.meta.url))
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
  args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + audio],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: 'block',
  permissions: ['microphone'],
})
page.setDefaultTimeout(12000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const editor = page.getByRole('textbox', { name: 'Captured thought', exact: true })
// Select through the editor's keyboard handler so ProseMirror owns the selection
// when focus returns from a popover or a voice control.
const replaceText = async (text) => {
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
  assert.equal(await editor.innerText(), text)
}
const live = page.locator('.notebook-live')
const stored = () => page.evaluate(() => localStorage.getItem('dayleaf-personal-v1'))
const guarded = () =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
const review = page.getByRole('dialog', { name: 'Review save' })
const discard = page.getByRole('dialog', { name: 'Close notebook' })

try {
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).origin === app.origin) return route.continue()
    errors.push('Unexpected network request to ' + new URL(req.url()).origin)
    return route.abort()
  })
  await page.addInitScript(() => {
    localStorage.setItem(
      'dayleaf-model-preferences-v1',
      JSON.stringify({ quickAI: false, decision: null }),
    )
    const tracks = (window.fixtureTracks = [])
    const devices = navigator.mediaDevices
    const capture = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (constraints) => {
      const stream = await capture(constraints)
      tracks.push(...stream.getTracks())
      return stream
    }
    const calls = (window.fixtureStreams = [])
    const original = window.fetch
    window.fetch = async (url, init) => {
      if (String(url) !== 'http://127.0.0.1:8080/v1/chat/completions') return original(url, init)
      const request = await new Response(init.body).json()
      if (!request.stream) {
        calls.push({ request, signal: init.signal })
        return Response.json({
          choices: [{ message: { content: 'Save note' }, finish_reason: 'stop' }],
        })
      }
      const encoder = new TextEncoder()
      const stream = new ReadableStream({
        start(controller) {
          const send = (text) => controller.enqueue(encoder.encode(text))
          calls.push({
            request,
            signal: init.signal,
            chunk(content, done) {
              const choice = { delta: { content }, finish_reason: done ? 'stop' : null }
              send('data: ' + JSON.stringify({ choices: [choice] }) + '\n\n')
              if (done) {
                send('data: [DONE]\n\n')
                controller.close()
              }
            },
          })
        },
      })
      return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
    }
  })

  const request = async (index, streaming = true) => {
    await page.waitForFunction((i) => window.fixtureStreams.length > i, index)
    const data = await page.evaluate((i) => window.fixtureStreams[i].request, index)
    assert.equal(data.stream, streaming)
    assert.equal(data.tools, undefined)
    assert.deepEqual(
      data.messages.map((message) => message.role),
      ['system', 'user'],
    )
    return data.messages[1].content
  }
  const send = (index, text, done = false) =>
    page.evaluate(
      ([i, chunk, last]) => window.fixtureStreams[i].chunk(chunk, last),
      [index, text, done],
    )
  const aborted = (index) =>
    page.waitForFunction((i) => window.fixtureStreams[i].signal.aborted, index)

  await page.goto(app.href)
  await click('Skip setup')
  await click('Brain dump')
  const initial = await stored()
  assert(initial)
  assert.equal(await guarded(), false)
  // A page title alone is a user edit. Navigation needs confirmation and
  // the same protection should work even if focus is outside the editor.
  const pageTitle = page.getByLabel('Page title', { exact: true })
  await pageTitle.fill('Opening line')
  assert.equal(await guarded(), true)
  await page.keyboard.press('Meta+k')
  await discard.waitFor()
  await click('Keep writing')
  assert.equal(await pageTitle.inputValue(), 'Opening line')
  await editor.fill('Stay on this page.')
  for (const shortcut of ['Control+k', 'Control+o', 'Meta+j', 'Control+Shift+Enter']) {
    await editor.press(shortcut)
    await discard.waitFor()
    await click('Keep writing')
    assert.equal(await editor.innerText(), 'Stay on this page.')
    assert.equal(await stored(), initial)
  }
  await editor.press('ControlOrMeta+s')
  await review.waitFor()
  assert.equal(await stored(), initial)
  await click('Keep writing')
  await click('Dismiss answer')
  await click('Discard')
  await button('Brain dump').waitFor()
  assert.equal(await guarded(), false)
  await click('Brain dump')
  // Resolve a private wiki link off the typing path and drop its evidence on edit.
  await editor.fill('Revisit [[Reading list]]')
  const related = page.locator('.nb-related')
  await related.click()
  await page.locator('.nb-styles').getByText('Reading list').waitFor()
  await page.locator('.nb-styles').getByText('Linked from this note').waitFor()
  await related.click()
  await replaceText('Quasar')
  await related.waitFor({ state: 'hidden' })
  const remembered = () => page.evaluate(() => localStorage.getItem('dayleaf-writing-tone-v1-note'))
  await click('Writing commands')
  await click('Make it reflective')
  assert.equal(await remembered(), null)
  await click('Writing commands')
  await click('Remember this style')
  assert.equal(await remembered(), 'Reflective')
  const original = 'The train rolled into Kyoto just after dawn.'
  await replaceText(original)
  await click('Voice only')
  await editor.waitFor({ state: 'hidden' })
  await click('Show page')
  assert.equal(await editor.innerText(), original)
  await click('Draft blog post')
  assert((await request(0)).includes(original))
  await send(0, '# First light\n\nA provisional line')
  await live.filter({ hasText: 'A provisional line' }).waitFor()
  assert.equal(await stored(), initial)
  await click('Stop generating')
  await aborted(0)
  await live.waitFor({ state: 'hidden' })
  assert.equal(await editor.innerText(), original)

  // A later run starts from the writer's edits. The incomplete draft never becomes input.
  const revised = original + ' The doors opened.'
  await replaceText(revised)
  await click('Draft blog post')
  const prompt = await request(1)
  assert(prompt.includes(revised))
  assert.match(prompt, /reflective/i)
  assert(!prompt.includes('provisional line'))
  assert.doesNotMatch(prompt, /Reading list|Japan field notes|Kyoto coffee guide/)
  await send(1, '# Kyoto at dawn\n\nThe first light')
  await live.filter({ hasText: 'The first light' }).waitFor()
  const first = 'The first light fell on the platform.'
  const last = 'A train left the station in the early morning.'
  await send(1, ' fell on the platform.\n\n' + last, true)
  await button('Restore original').waitFor()
  assert.equal(await page.getByLabel('Page title', { exact: true }).inputValue(), 'Kyoto at dawn')
  assert.deepEqual(await editor.locator('p').allTextContents(), [first, last])
  await click('Revise writing')
  await page.getByLabel('Revision request').fill('Shorten the ending')
  await click('Revise on device')
  const revision = await request(2)
  assert(revision.includes('Shorten the ending'))
  assert(!revision.includes(first))
  assert(revision.includes(last))
  await send(2, 'A train left at 7.', true)
  await editor.filter({ hasText: 'A train left at 7.' }).waitFor()
  assert.deepEqual(await editor.locator('p').allTextContents(), [first, 'A train left at 7.'])
  assert.equal(await page.getByLabel('Page title', { exact: true }).inputValue(), 'Kyoto at dawn')
  await page.locator('.nb-original summary').filter({ hasText: 'Review possible changes' }).click()
  await page.locator('.nb-original').getByText(revised, { exact: true }).waitFor()
  await click('Revise writing')
  await click('Undo last revision')
  assert.deepEqual(await editor.locator('p').allTextContents(), [first, last])
  await click('Restore original')
  assert.equal(await editor.innerText(), revised)
  assert.equal(await stored(), initial)
  await click('Dismiss answer')
  await click('Discard')

  // Preview words can resemble a command. Only the final dictation belongs in the page.
  await click('Brain dump')
  await click('Reflective')
  await click('Forget this style')
  assert.equal(await remembered(), null)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => window.fixtureTracks.length), 0)
  await editor.fill('An old line.')
  await click('Record dictation')
  await button('Stop recording').waitFor()
  await page.keyboard.press('Control+k')
  await page.keyboard.press('Meta+s')
  assert(await button('Stop recording').isEnabled())
  assert.equal(await review.count(), 0)
  assert.equal(await discard.count(), 0)
  const checkAudio = async (i, streaming = true) => {
    const [clip, instruction] = await request(i, streaming)
    assert.equal(clip.type, 'input_audio')
    assert.equal(clip.input_audio.format, 'wav')
    assert(clip.input_audio.data.startsWith('UklG'))
    assert.equal(instruction, undefined)
  }
  await checkAudio(3)
  await send(3, 'Save note')
  await live.filter({ hasText: /Save note/i }).waitFor()
  assert(await button('Stop recording').isEnabled())
  assert.equal(await stored(), initial)
  await click('Stop recording')
  await aborted(3)
  await checkAudio(4)
  assert.deepEqual(await page.evaluate(() => window.fixtureTracks.map((t) => t.readyState)), [
    'ended',
  ])
  await send(4, 'A bell rang')
  await live.filter({ hasText: 'A bell rang' }).waitFor()
  await click('Edit page')
  const correction = 'I paused on the bridge.'
  await replaceText(correction)
  assert(await button('Save note').isDisabled())
  await send(4, ' in Kyoto.', true)
  const final = 'A bell rang in Kyoto.'
  await editor.filter({ hasText: final }).waitFor()
  assert.equal((await editor.innerText()).replace(/\s+/g, ' '), correction + ' ' + final)
  // Spoken corrections are literal text. A phrase resembling an action
  // cannot dispatch a command, and one undo restores the exact prior text.
  await editor.locator('p').filter({ hasText: correction }).first().selectText()
  assert.equal(await page.evaluate(() => window.getSelection().toString()), correction)
  await click('Formatting')
  await click('Replace selection by voice')
  await button('Stop recording').waitFor()
  await page.waitForTimeout(540)
  await click('Stop recording')
  await checkAudio(5, false)
  await page.getByRole('group', { name: 'Review voice correction' }).waitFor()
  assert((await editor.innerText()).startsWith(correction))
  await click('Replace selection')
  assert((await editor.innerText()).startsWith('Save note'))
  assert.equal(await stored(), initial)
  await editor.press('ControlOrMeta+z')
  await editor.filter({ hasText: correction }).waitFor()
  await click('Remove tag kyoto')
  const title = 'The sound of morning'
  await page.getByLabel('Page title', { exact: true }).fill(title)
  assert.equal(await button('Remove tag kyoto').count(), 0)
  assert.equal(await stored(), initial)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // A voice command is a proposal even on the dedicated command mic.
  await click('Voice command')
  await button('Stop recording').waitFor()
  await page.waitForTimeout(540)
  await click('Stop recording')
  await checkAudio(6, false)
  await review.waitFor()
  assert.equal(await stored(), initial)
  await click('Keep writing')
  assert.equal(await stored(), initial)
  await click('Writing commands')
  const saveCommand = page.getByLabel('Writing command', { exact: true })
  await saveCommand.fill('save note')
  await saveCommand.press('Enter')
  await review.waitFor()
  assert.equal(await stored(), initial)
  await click('Confirm save')
  await page.waitForFunction(
    (text) => localStorage.getItem('dayleaf-personal-v1').includes(text),
    final,
  )
  const saved = JSON.parse(await stored())
  assert.equal(saved.length, JSON.parse(initial).length + 1)
  const matches = saved.filter((note) => note.body.includes(final))
  assert.equal(matches.length, 1)
  assert.equal(matches[0].title, title)
  assert(matches[0].body.includes(correction))
  assert.doesNotMatch(matches[0].body, /#kyoto\b/i)
  assert.equal(await guarded(), false)
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('dialog', { name: 'Search notes' }).waitFor()
  assert.equal(await page.evaluate(() => window.fixtureStreams.length), 7)
  assert.deepEqual(errors, [])
  console.log('Passed live draft, cancellation, restore, microphone preview and final dictation')
} finally {
  await browser.close()
}
