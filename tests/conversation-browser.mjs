// Integrated UI, Chromium's synthetic microphone, deterministic local voices and transcripts.
// APP_URL=http://127.0.0.1:3000 node tests/conversation-browser.mjs
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const wav = fileURLToPath(new URL('./fixtures/speech.wav', import.meta.url))
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  permissions: ['microphone'],
  serviceWorkers: 'block',
})
page.setDefaultTimeout(8000)
const errors = []
const query = 'show my post that we were writing about liquid model'
page.on('pageerror', (e) => errors.push(e.message))
try {
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).origin === app.origin) return route.continue()
    errors.push('Unexpected request ' + req.url())
    return route.abort()
  })
  await page.addInitScript(() => {
    const fixture = (window.conversationTest = {
      tracks: [],
      speakers: [],
      cancellations: 0,
      phases: [],
      requests: 0,
      playing: null,
    })
    const devices = navigator.mediaDevices
    const capture = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (constraints) => {
      if (!constraints.audio || constraints.video || fixture.playing)
        throw new Error('Unexpected capture or capture during playback')
      const stream = await capture(constraints)
      fixture.tracks.push(...stream.getTracks())
      return stream
    }
    const offline = { name: 'Offline', lang: navigator.language, localService: true }
    const remote = { name: 'Cloud', lang: navigator.language, localService: false, default: true }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(text) {
          this.text = text
        }
      },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [remote, offline],
        speak(utterance) {
          fixture.speakers.push({ voice: utterance.voice?.name, text: utterance.text })
          fixture.playing = utterance
        },
        cancel() {
          fixture.playing = null
          fixture.cancellations++
        },
      },
    })
    // Hold each response until the test has inspected the busy state.
    const original = window.fetch
    window.fetch = async (url, options) => {
      if (String(url) !== 'http://127.0.0.1:8080/v1/chat/completions') return original(url, options)
      const body = JSON.parse(options.body)
      if (body.tools || body.messages.at(-1).content[0].type !== 'input_audio')
        throw new Error('Expected a single transcription request')
      fixture.requests++
      return new Promise((resolve) => {
        fixture.respond = (text) => {
          fixture.respond = null
          resolve(
            text === null
              ? new Response('', { status: 503 })
              : Response.json({
                  choices: [
                    { finish_reason: 'stop', message: { role: 'assistant', content: text } },
                  ],
                }),
          )
        }
      })
    }
    new MutationObserver(() => {
      const state = document.querySelector('.dayleaf-sparks')?.dataset.state ?? 'idle'
      if (fixture.phases.at(-1) !== state) fixture.phases.push(state)
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-state'],
    })
  })

  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const phase = (name) => page.locator('.dayleaf-sparks[data-state="' + name + '"]').waitFor()
  const matches = page.locator('.voice-match b')
  const typed = async (text) => {
    const input = page.getByLabel('Command', { exact: true })
    if (!(await input.isVisible())) await click('Type a command')
    await input.fill(text)
    await input.press('Enter')
  }
  const inspect = () =>
    page.evaluate(() => {
      const { tracks, speakers, cancellations, phases, requests } = window.conversationTest
      return { tracks: tracks.map((t) => t.readyState), speakers, cancellations, phases, requests }
    })
  const finishSpeech = () =>
    page.evaluate(() => {
      const fixture = window.conversationTest
      const playing = fixture.playing
      fixture.playing = null
      playing.onend()
    })
  const hear = async (text) => {
    await button('Stop recording').waitFor()
    await phase('listening')
    // Wait for the real audio meter to register a voiced frame before stopping.
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('.ds-level')).some(
        (bar) => Number(bar.style.getPropertyValue('--peak')) > 7,
      ),
    )
    await click('Stop recording')
    await phase('transcribing')
    await page.waitForFunction(() => !!window.conversationTest.respond)
    assert((await inspect()).tracks.every((t) => t === 'ended'))
    await page.evaluate((text) => window.conversationTest.respond(text), text)
  }

  await page.goto(app.href)
  await click('Skip setup')
  await typed(query)
  await phase('matches')
  assert.equal(await matches.count(), 3)
  assert.deepEqual((await inspect()).speakers, [])
  assert.deepEqual((await inspect()).tracks, [])
  await click('Dismiss answer')
  await typed('new note called A draft')
  await phase('review')
  await click('Cancel')

  // Explicitly enable both local playback and the separate follow-up preference.
  await click('Voice profile')
  await click('Continue')
  for (const name of ['Spoken replies', 'Listen for follow-ups']) {
    const option = page.getByLabel(name, { exact: true })
    assert(!(await option.isChecked()))
    await page.locator('label').filter({ has: option }).click()
    assert(await option.isChecked())
  }
  await click('Continue')
  await click('Save profile')

  // A typed query may be read out, but must never open the microphone.
  await typed(query)
  await phase('speaking')
  assert.equal(await page.locator('.ds-voice').count(), 3)
  await finishSpeech()
  await phase('matches')
  assert.deepEqual((await inspect()).tracks, [])
  await click('Dismiss answer')

  // Failure and cancelled playback must each terminate the turn.
  await click('Drop a thought')
  await hear(null)
  await page.getByText(/Transcription unavailable/).waitFor()
  await button('Drop a thought').waitFor()
  assert.deepEqual((await inspect()).tracks, ['ended'])
  await click('Dismiss answer')
  await click('Drop a thought')
  await hear(query)
  await phase('speaking')
  await click('Stop speaking')
  await phase('matches')
  assert.equal((await inspect()).cancellations, 1)
  assert.deepEqual((await inspect()).tracks, ['ended', 'ended'])
  await click('Dismiss answer')

  // No second mic click. The reply starts only when local speech has finished.
  await click('Drop a thought')
  await hear(query)
  await phase('speaking')
  const ordered = await matches.allInnerTexts()
  assert.equal(ordered.length, 3)
  const spoken = await inspect()
  assert.deepEqual(spoken.tracks, ['ended', 'ended', 'ended'])
  assert.equal(spoken.speakers.length, 3)
  for (const reply of spoken.speakers) {
    assert.equal(reply.voice, 'Offline')
    assert(reply.text.includes('2. ' + ordered[1]))
  }
  await page.screenshot({ path: '/tmp/conversation-speaking.png' })
  await finishSpeech()
  await button('Stop recording').waitFor()
  assert.match(await button('Stop recording').innerText(), /Listening for a reply/)
  assert.deepEqual((await inspect()).tracks, ['ended', 'ended', 'ended', 'live'])
  await page.screenshot({ path: '/tmp/conversation-listening.png' })
  await hear('the second one')
  await page.locator('.title').waitFor()
  assert.equal(await page.locator('.title').inputValue(), ordered[1])
  const complete = await inspect()
  assert.deepEqual(complete.tracks, ['ended', 'ended', 'ended', 'ended'])
  assert.equal(complete.requests, 4)
  for (const state of ['searching', 'matches', 'review', 'listening', 'transcribing', 'speaking'])
    assert(complete.phases.includes(state), 'Expected spark state ' + state)
  assert.deepEqual(errors, [])
  console.log(
    'Passed profile, spoken reply, automatic follow-up, ordinal choice, animation and microphone release checks',
  )
} catch (error) {
  await page.screenshot({ path: '/tmp/conversation-failure.png' })
  if (errors.length) console.error(errors)
  throw error
} finally {
  await browser.close()
}
