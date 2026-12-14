// Use a disposable profile and Chromium's synthetic microphone. No physical
// microphone or model server is needed. Only the transcript response is mocked.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const speech = fileURLToPath(new URL('./fixtures/speech.wav', import.meta.url))
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: [
    '--no-sandbox',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + speech,
  ],
})
const desktop = { width: 1440, height: 960 }
const page = await browser.newPage({
  viewport: desktop,
  serviceWorkers: 'block',
  permissions: ['microphone'],
})
page.setDefaultTimeout(20000)
const failures = []
const transcripts = []
const query = 'show my post that we were writing about liquid model'
const title = 'Liquid models, explained'
page.on('pageerror', (error) => failures.push(error.message))
try {
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices
    const media = (window.fixtureMedia = { starts: 0, reject: false, tracks: [] })
    const capture = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (constraints) => {
      media.starts++
      if (constraints.video || !constraints.audio) throw Error('Unexpected device')
      if (media.reject) throw new DOMException('Test denial', 'NotAllowedError')
      const stream = await capture(constraints)
      media.tracks.push(...stream.getTracks())
      return stream
    }
  })
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'GET' && url.origin === app.origin) return route.continue()
    if (url.href === 'http://127.0.0.1:8080/v1/chat/completions') {
      const headers = {
        'Access-Control-Allow-Origin': app.origin,
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (request.method() === 'POST') {
        transcripts.push(request.postDataJSON())
        return route.fulfill({
          headers,
          json: {
            model: 'lfm3-omni',
            choices: [{ message: { role: 'assistant', content: query }, finish_reason: 'stop' }],
          },
        })
      }
    }
    failures.push('Unexpected request ' + request.method() + ' ' + url)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const textbox = page.getByRole('textbox', { name: 'Command', exact: true })
  const command = async (text) => {
    if (!(await textbox.isVisible())) await click('Type a command')
    await textbox.fill(text)
    await textbox.press('Enter')
  }
  const shot = async (name) => {
    await page.mouse.move(1, 1)
    await page.screenshot({
      path: (process.env.FLOW_SHOTS || '/tmp') + '/voice-' + name + '.png',
      animations: 'disabled',
    })
  }
  const matches = page.locator('.voice-result .voice-match')
  const checkHero = async (expression, state) => {
    const hero = page.locator('.voice-home .aura')
    assert.equal(await hero.getAttribute('data-expression'), expression)
    const face = hero.locator('g.charm-eyes')
    assert.equal(await face.count(), 1)
    const eyes = face.locator('.ch-eye')
    assert.equal(await eyes.count(), 2)
    await Promise.all([
      eyes.first().waitFor(),
      eyes.last().waitFor(),
      face.locator('.ch-smile').waitFor(),
    ])
    const sparks = hero.locator('.dayleaf-sparks')
    if (!state) {
      assert.equal(await sparks.count(), 0)
      return
    }
    const badge = hero.locator('.dayleaf-sparks.is-badge')
    await badge.waitFor()
    assert.equal(await badge.getAttribute('data-state'), state)
    const clear = await hero.evaluate((node) => {
      const bounds = node.getBoundingClientRect()
      const badge = node.querySelector('.is-badge').getBoundingClientRect()
      const x = bounds.left + bounds.width / 2
      const y = bounds.top + bounds.height / 2
      return (
        badge.width < bounds.width / 2 &&
        badge.height < bounds.height / 2 &&
        (x < badge.left || x > badge.right || y < badge.top || y > badge.bottom)
      )
    })
    assert(clear, 'The small status badge should leave the center of the charm visible')
  }
  const checkMatches = async () => {
    await matches.nth(2).waitFor()
    assert.equal(await matches.count(), 3)
    assert((await matches.first().innerText()).includes(title))
    await checkHero('pleased', 'matches')
  }
  const starts = () => page.evaluate(() => window.fixtureMedia.starts)
  const notes = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('dayleaf-personal-v1') || '[]'))
  const layoutFits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

  await page.goto(app.href)
  await button('Skip setup').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await shot('setup')
  const voiceFirst = page.getByLabel('Voice first', { exact: true })
  await page.locator('label').filter({ has: voiceFirst }).click()
  assert(await voiceFirst.isChecked())
  await click('Continue')
  await click('Choose myself')
  const followUp = page.getByLabel('Listen for follow-ups', { exact: true })
  assert(!(await followUp.isChecked()))
  const waitForMe = page.getByLabel('Wait through pauses', { exact: true })
  assert(!(await waitForMe.isChecked()))
  await page.locator('label').filter({ has: waitForMe }).click()
  assert(await waitForMe.isChecked())
  const replies = page.getByLabel('Spoken replies', { exact: true })
  if (await replies.isChecked()) await page.locator('label').filter({ has: replies }).click()
  await shot('setup-2')
  assert.equal(await button('Face').getAttribute('aria-pressed'), 'true')
  await click('Continue')
  await shot('setup-3')
  await click('Open Flow')
  await button('Drop a thought').waitFor()
  assert.equal(await starts(), 0)
  await page.reload()
  await button('Drop a thought').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const original = await notes()
  await checkHero('resting')
  await shot('home')
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await layoutFits())
  await shot('phone')
  await page.setViewportSize(desktop)
  assert.equal(await starts(), 0)
  assert.equal(transcripts.length, 0)

  // A denied request must leave the keyboard workflow usable.
  await page.evaluate(() => {
    window.fixtureMedia.reject = true
  })
  await click('Drop a thought')
  await page
    .getByText(/Microphone unavailable/)
    .first()
    .waitFor()
  assert.equal(await starts(), 1)
  await command(query)
  await checkMatches()
  await shot('matches')
  await command('the first one')
  await page.locator('.title').waitFor()
  assert.equal(await page.locator('.title').inputValue(), title)
  assert.deepEqual(await notes(), original)
  assert.equal(transcripts.length, 0)

  // Record synthetic speech through the real MediaRecorder and WAV converter.
  await click('Voice home')
  await page.evaluate(() => {
    window.fixtureMedia.reject = false
    // A short burst followed by silence should not end a manually timed turn.
    let frames = 0
    AnalyserNode.prototype.getFloatTimeDomainData = (samples) =>
      samples.fill(++frames <= 6 ? 0.25 : 0)
  })
  await click('Drop a thought')
  await button('Stop recording').waitFor()
  await checkHero('attentive', 'listening')
  assert.equal(await starts(), 2)
  await page.waitForTimeout(2850)
  assert(await button('Stop recording').isVisible())
  await shot('recording')
  assert.equal(transcripts.length, 0)
  await click('Stop recording')
  await checkMatches()
  assert.equal(transcripts.length, 1)
  const { model, tools, messages } = transcripts[0]
  assert.equal(model, 'lfm3-omni')
  assert.equal(tools, undefined)
  assert.deepEqual(
    messages.map((message) => message.role),
    ['system', 'user'],
  )
  const parts = messages.at(-1).content
  assert.equal(parts.length, 1)
  const audio = parts.find((part) => part.type === 'input_audio').input_audio
  assert.equal(audio.format, 'wav')
  const wav = Buffer.from(audio.data, 'base64')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert(wav.length > 44)
  assert.equal(messages[0].content, 'Perform ASR.')
  assert.doesNotMatch(
    JSON.stringify(messages),
    /Reference text|Japan field notes|Liquid models, explained/i,
  )
  assert.deepEqual(
    await page.evaluate(() => window.fixtureMedia.tracks.map((track) => track.readyState)),
    ['ended'],
  )
  assert.deepEqual(await notes(), original)
  await click('Dismiss answer')
  await checkHero('resting')

  // Commands that write a note need explicit approval, unlike search.
  await command('new note called Matcha')
  await button('Confirm').waitFor()
  assert.deepEqual(await notes(), original)
  await shot('review')
  await command('confirm')
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem('dayleaf-personal-v1') || '[]').some(
      (note) => note.title === 'Matcha',
    ),
  )
  const saved = await notes()
  assert.equal(saved.length, original.length + 1)
  assert.equal(saved.filter((note) => note.title === 'Matcha').length, 1)
  assert.equal(await starts(), 2)
  assert.equal(transcripts.length, 1)
  assert.deepEqual(failures, [])
  console.log(
    'Passed voice home, typed fallback, synthetic microphone, scoped transcription and approval checks',
  )
} catch (error) {
  await page.screenshot({ path: '/tmp/voice-failure.png' })
  if (failures.length) console.error(failures)
  throw error
} finally {
  await browser.close()
}
