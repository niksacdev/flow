// Scripted reactions must work offline, without ever opening the microphone.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
})
const errors = []
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const request = route.request()
    if (request.method() === 'GET' && new URL(request.url()).origin === app.origin)
      return route.continue()
    errors.push(request.url())
    return route.abort()
  })
  await page.addInitScript(() => {
    window.micRequests = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.micRequests++
      throw Error('Preview cannot use a microphone')
    }
  })
  await page.clock.install()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const trigger = button('Preview reactions')
  const dialog = page.getByRole('dialog', { name: 'Jelly preview' })
  const check = async (name, expression, badge) => {
    await dialog.getByRole('heading', { name, exact: true }).waitFor()
    assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
    assert.equal(await dialog.locator('.aura').getAttribute('data-expression'), expression)
    assert.equal(await dialog.locator('.dayleaf-charm').getAttribute('data-charm'), 'jelly')
    if (badge)
      assert.equal(
        await dialog.locator('.dayleaf-sparks.is-badge').getAttribute('data-state'),
        badge,
      )
    else assert.equal(await dialog.locator('.dayleaf-sparks').count(), 0)
  }
  const resting = () => check('Resting', 'resting')
  const listening = () => check('Listening', 'attentive', 'listening')
  const found = () => check('Found notes', 'pleased', 'matches')
  const noAnimations = async () => {
    const playing = await dialog.evaluate((node) =>
      node
        .getAnimations({ subtree: true })
        .filter((a) => a.playState === 'running' && a.animationName)
        .map((a) => a.animationName),
    )
    assert.deepEqual(playing, [])
  }
  const quietPreview = async () => {
    await trigger.click()
    await resting()
    assert.equal(await button('Replay').count(), 0)
    assert.equal(await button('Stop preview').count(), 0)
    await noAnimations()
    await page.clock.fastForward(4000)
    await resting()
    await click('Listening')
    await listening()
    await noAnimations()
    await click('Found notes')
    await found()
    await noAnimations()
    await page.clock.fastForward(4000)
    await found()
    await click('Close preview')
    await dialog.waitFor({ state: 'hidden' })
  }
  await page.goto(app.href)
  await click('Continue')
  await click('Choose myself')
  await page.getByRole('radio', { name: 'Jelly', exact: true }).check()
  await trigger.click()
  await resting()
  await dialog.getByText('Microphone off').waitFor()
  await button('Stop preview').waitFor()
  await page.clock.fastForward(3500)
  await listening()
  await click('Found notes')
  await found()
  // A search can finish while a blink is underway, or long after the
  // idle animation starts. Both eyes should show only the smiling lids.
  const layers = await dialog.evaluate((node) => {
    const face = node.querySelector('.charm-eyes')
    const animations = face.getAnimations({ subtree: true })
    for (const animation of animations) animation.pause()
    return [2340, 6700].map((idleTime) => {
      for (const animation of animations) {
        animation.currentTime = ['ch-blink', 'ch-close'].includes(animation.animationName)
          ? idleTime
          : 280
      }
      return [...face.querySelectorAll('.ch-eye')].map((eye) => {
        const layer = (selector) => getComputedStyle(eye.parentElement.querySelector(selector))
        const inset =
          getComputedStyle(eye)
            .clipPath.match(/-?[\d.]+/g)
            ?.map(Number) || []
        return {
          closed: inset[0] + inset[2] >= 100,
          ordinaryLid: layer('.ch-lid').opacity,
          smilingLid: layer('.ch-happy-lid').opacity,
        }
      })
    })
  })
  const smile = { closed: true, ordinaryLid: '0', smilingLid: '1' }
  assert.deepEqual(layers, [
    [smile, smile],
    [smile, smile],
  ])
  await button('Replay').waitFor()
  await page.clock.fastForward(4000)
  await found()
  await click('Replay')
  await resting()
  await page.clock.fastForward(3500)
  await listening()
  await click('Stop preview')
  await resting()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.locator('.preview-choice:focus').waitFor()
  assert(await trigger.evaluate((node) => node === document.activeElement))

  await page.setViewportSize({ width: 320, height: 700 })
  await trigger.click()
  await dialog.waitFor()
  assert(
    await dialog.evaluate((node) => {
      const rect = node.getBoundingClientRect()
      return (
        rect.left >= 0 &&
        rect.right <= innerWidth + 1 &&
        rect.top >= 0 &&
        rect.bottom <= innerHeight + 1 &&
        node.scrollWidth <= node.clientWidth + 1
      )
    }),
    'Reaction preview must fit a narrow phone without horizontal scrolling',
  )
  await click('Close preview')
  await click('Pause motion')
  await quietPreview()
  await click('Resume motion')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await quietPreview()
  assert.equal(await page.evaluate(() => window.micRequests), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Passed charm reaction cues, replay, focus, phone, pause, reduced motion and privacy checks',
  )
} finally {
  await browser.close()
}
