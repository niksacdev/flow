// Default runs exercise a synthetic d1 response and the no-model fallback.
// Set D1_LIVE=1 to use only a running local d1 server. No model replies are mocked in that mode.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const live = process.env.D1_LIVE === '1'
const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const port = Number(process.env.D1_TEST_PORT || 8087)
assert(Number.isInteger(port) && port >= 1024 && port <= 65535)
const server = 'http://127.0.0.1:' + port
const model = process.env.D1_TEST_MODEL || 'd1-2b'
const keys = ['bloom', 'star', 'jelly', 'planet', 'wave']
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
})

async function check(mode) {
  const fallback = mode === 'offline'
  const requests = []
  const errors = []
  let response
  const page = await browser.newPage({
    viewport: fallback ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && r.url() === server + '/v1/systemone') response = r
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const shot = async (name) => {
    await page.mouse.move(1, 1)
    await page.screenshot({ path: '/tmp/' + name + '.png', animations: 'disabled' })
  }
  try {
    await page.addInitScript(
      (decision) => {
        if (localStorage.getItem('dayleaf-model-preferences-v1')) return
        localStorage.setItem('dayleaf-model-preferences-v1', JSON.stringify({ decision }))
        localStorage.setItem(
          'dayleaf-personal-v1',
          JSON.stringify([
            {
              id: 'sample',
              title: 'Private title',
              body: 'Private paragraph',
              folder: 'Private directory',
              icon: 'file',
            },
          ]),
        )
      },
      fallback ? null : { model, port, tools: false },
    )
    await page.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === app.origin && request.method() === 'GET') return route.continue()
      const models = url.href === server + '/v1/models' && request.method() === 'GET'
      const decision = url.href === server + '/v1/systemone' && request.method() === 'POST'
      const options = url.href === server + '/v1/systemone' && request.method() === 'OPTIONS'
      if (fallback || !(models || decision || options)) {
        errors.push('Unexpected request ' + request.method() + ' ' + url)
        return route.abort()
      }
      if (decision) requests.push(request.postDataJSON())
      if (live) return route.continue()
      const headers = {
        'Access-Control-Allow-Origin': app.origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
      if (options) return route.fulfill({ headers, status: 204 })
      if (models) return route.fulfill({ headers, json: { data: [{ id: model }] } })
      return route.fulfill({
        headers,
        json: {
          answers: {
            charm: {
              type: 'choice',
              choice: 'planet',
              probabilities: { bloom: 0.01, star: 0.01, jelly: 0.01, planet: 0.96, wave: 0.01 },
            },
          },
        },
      })
    })
    await page.goto(app.href)
    const textFirst = page.getByLabel('Text first', { exact: true })
    await page.locator('label').filter({ has: textFirst }).click()
    await click('Continue')
    await page.getByRole('heading', { name: /What feels like you/ }).waitFor()
    await click('Study notes')
    await click('Focused')
    assert.equal(requests.length, 0)
    await page.evaluate(() => document.fonts.ready)
    await shot(fallback ? 'quiz-phone' : 'quiz')
    await click('Find my charm')
    await page.locator('.reveal-stage').waitFor()
    const picker = page.locator('.charm-choices')
    await picker.waitFor()
    const choices = picker.getByRole('radio')
    assert.equal(await choices.count(), keys.length)
    assert(await choices.first().isChecked())
    const winner = await picker.locator('[data-charm]').first().getAttribute('data-charm')
    assert(keys.includes(winner))
    assert.equal(await picker.locator('.picked [data-charm]').getAttribute('data-charm'), winner)
    assert.equal(requests.length, fallback ? 0 : 1)
    if (fallback) {
      await page
        .getByText(/Preference match/i)
        .first()
        .waitFor()
    } else {
      const [body] = requests
      assert.deepEqual(Object.keys(body.questions), ['charm'])
      assert.deepEqual(Object.keys(body.questions.charm.criteria).sort(), [...keys].sort())
      assert.equal(body.questions.charm.type, 'choice')
      assert.match(body.state, /text|keyboard/i)
      assert.match(body.state, /study/i)
      assert.match(body.state, /focused/i)
      assert.doesNotMatch(JSON.stringify(body), /Private title|Private paragraph|Private directory/)
      assert(response?.ok(), 'Expected a successful local d1 response')
      const answer = (await response.json()).answers.charm
      assert.equal(answer.choice, winner)
      if (!live) assert.equal(winner, 'planet')
      await page
        .getByText(/d1 match/i)
        .first()
        .waitFor()
    }
    await shot(fallback ? 'match-picked-phone' : 'match-picked')
    await picker.getByRole('radio', { name: 'Jelly', exact: true }).check()
    await click('Continue')
    await click('Open Flow')
    await page.locator('.voice-home').waitFor()
    await page.reload()
    await page.locator('.voice-home').waitFor()
    assert.equal(
      await page.locator('.voice-home .dayleaf-charm').getAttribute('data-charm'),
      'jelly',
    )
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('dayleaf-profile-v1')).charm),
      'jelly',
    )
    assert.equal(requests.length, fallback ? 0 : 1)
    assert.deepEqual(errors, [])
    console.log('Passed', mode, 'charm quiz, reveal, winner', winner, 'and saved Jelly override')
  } catch (error) {
    await shot('match-' + mode + '-failure')
    if (errors.length) console.error(errors)
    throw error
  } finally {
    await page.close()
  }
}

async function checkManualRetry() {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  try {
    await page.goto(app.href)
    await page
      .locator('label')
      .filter({ has: page.getByLabel('Text first', { exact: true }) })
      .click()
    await click('Continue')
    await click('Focused')
    await click('Find my charm')
    await click('Try again')
    await click('Playful')
    await click('Choose myself')
    await page.getByRole('radio', { name: 'Sunny', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Note tools', exact: true }).uncheck()
    await click('Skip setup')
    await page.locator('.voice-home').waitFor()
    const profile = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('dayleaf-profile-v1')),
    )
    assert.equal(profile.voice, false)
    assert.equal(profile.tools, false)
    assert.equal(profile.charm, 'star')
    assert.equal(profile.taste, undefined)
    console.log('Passed manual retry and skip with explicit preferences')
  } finally {
    await page.close()
  }
}

try {
  if (live) await check('live')
  else {
    await check('fixture')
    await check('offline')
    await checkManualRetry()
  }
} finally {
  await browser.close()
}
