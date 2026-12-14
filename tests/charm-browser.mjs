// The profile belongs to this browser. No network, account or microphone
// access is required to pick a charm or change writing preferences.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
const base = process.env.APP_URL || 'http://127.0.0.1:3000'
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).origin === base) return route.continue()
    errors.push(req.url())
    return route.abort()
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const activeMotions = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a.playState === 'running' && /^(ch|ds)-/.test(a.animationName)).length,
    )
  const checkStillHero = async (paused) => {
    await page.getByRole('button', { name: 'Drop a thought' }).waitFor()
    assert.equal(await page.locator('.voice-home .aura').getAttribute('data-expression'), 'resting')
    const still = await page.evaluate(
      () => JSON.parse(localStorage.getItem('dayleaf-profile-v1')).still,
    )
    assert.equal(still, paused)
    assert.equal(await activeMotions(), 0)
  }
  const checkFit = async () => {
    assert(
      await page.evaluate(
        () => document.querySelector('.voice-world').scrollWidth <= innerWidth + 1,
      ),
    )
  }
  await page.goto(base)
  await checkFit()
  await click('Continue')
  await click('Choose myself')
  await checkFit()
  const picker = page.getByRole('radiogroup', { name: 'Choose a charm' })
  const choices = picker.getByRole('radio')
  const face = page.getByRole('button', { name: 'Face', exact: true })
  const checkFace = async (enabled) => {
    assert.equal(await face.getAttribute('aria-pressed'), String(enabled))
    const charms = picker.locator('.dayleaf-charm')
    assert.equal(await charms.count(), 5)
    for (const charm of await charms.all()) {
      const group = charm.locator('g.charm-eyes')
      assert.equal(await group.count(), enabled ? 1 : 0)
      if (!enabled) continue
      const eyes = group.locator('.ch-eye')
      const smile = group.locator('.ch-smile')
      assert.equal(await eyes.count(), 2)
      assert.equal(await smile.count(), 1)
      await Promise.all([eyes.first().waitFor(), eyes.last().waitFor(), smile.waitFor()])
    }
  }
  const storedEyes = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('dayleaf-profile-v1')).eyes)
  assert.equal(await choices.count(), 5)
  await checkFace(true)
  await face.click()
  await checkFace(false)
  await face.click()
  await checkFace(true)
  const names = new Set()
  for (const choice of await choices.all()) {
    await choice.check()
    assert(await choice.isChecked())
    names.add(await page.locator('.picked svg').first().getAttribute('data-charm'))
  }
  assert.equal(names.size, 5)
  await page.getByRole('radio', { name: 'Orbit' }).check()
  await page.getByLabel('Writing style').selectOption('Reflective')
  assert((await activeMotions()) > 0)
  await click('Silver')
  await click('Pause motion')
  await checkFace(true)
  assert.equal(await activeMotions(), 0)
  await page.screenshot({ path: '/tmp/dayleaf-choices-phone.png', animations: 'disabled' })
  await click('Continue')
  await checkFit()
  await click('Open Flow')
  await page.reload()
  await checkStillHero(true)
  assert.equal(await page.locator('.voice-home.silver').count(), 1)
  assert.equal(await storedEyes(), true)
  assert.equal(await page.locator('.voice-home .dayleaf-charm g.charm-eyes').count(), 1)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.screenshot({ path: '/tmp/dayleaf-silver-home.png', animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.locator('.dayleaf-charm').getAttribute('data-charm'), 'planet')
  await click('Open editor')
  await page.locator('.voice-dock').waitFor()
  assert.equal(await page.locator('.mini-orb .dayleaf-charm').getAttribute('data-charm'), 'planet')
  assert.equal(await page.locator('.mini-orb .dayleaf-charm g.charm-eyes').count(), 1)
  await click('Voice home')
  await click('Voice profile')
  await click('Continue')
  assert.equal(await page.getByLabel('Writing style').inputValue(), 'Reflective')
  assert(await page.getByRole('radio', { name: 'Orbit' }).isChecked())
  await checkFace(true)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.screenshot({ path: '/tmp/dayleaf-silver-choices.png', animations: 'disabled' })
  await click('Resume motion')
  assert((await activeMotions()) > 0)
  const blinking = await picker
    .locator('.dayleaf-charm')
    .evaluateAll((charms) =>
      charms
        .filter((charm) =>
          charm
            .getAnimations({ subtree: true })
            .some((a) => a.animationName === 'ch-blink' && a.playState === 'running'),
        )
        .map((charm) => charm.getAttribute('data-charm')),
    )
  assert.deepEqual(blinking, ['planet'], 'Only the selected Orbit charm should blink')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await activeMotions(), 0)
  await page.setViewportSize({ width: 320, height: 700 })
  await checkFit()
  // Exercise OS reduced motion independently of the saved Pause motion choice.
  await click('Continue')
  await click('Save profile')
  await checkStillHero(false)
  await click('Voice profile')
  await click('Continue')
  await face.click()
  await checkFace(false)
  await click('Continue')
  await click('Save profile')
  await page.getByRole('button', { name: 'Drop a thought' }).waitFor()
  assert.equal(await storedEyes(), false)
  await page.reload()
  await page.getByRole('button', { name: 'Drop a thought' }).waitFor()
  assert.equal(await storedEyes(), false)
  assert.equal(await page.locator('.voice-home.silver .dayleaf-charm').count(), 1)
  assert.equal(await page.locator('.charm-eyes').count(), 0)
  // Profiles saved before the eyes setting was introduced keep their original appearance.
  await page.evaluate(() => {
    const key = 'dayleaf-profile-v1'
    const profile = JSON.parse(localStorage.getItem(key))
    delete profile.eyes
    localStorage.setItem(key, JSON.stringify(profile))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Drop a thought' }).waitFor()
  assert.equal(await page.locator('.voice-home.silver .dayleaf-charm').count(), 1)
  assert.equal(await page.locator('.charm-eyes').count(), 0)
  await click('Voice profile')
  await click('Continue')
  await checkFace(false)
  await click('Cancel')
  await click('Type a command')
  const field = page.getByRole('textbox', { name: 'Command', exact: true })
  await field.fill('Lock in')
  await field.press('Enter')
  await page.locator('.title').waitFor()
  assert.equal(await page.locator('.sidebar,.assistant').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Passed five charm choices, optional faces, legacy profiles, persistence, typing style, motion preferences, phone and focus mode.',
  )
} finally {
  await browser.close()
}
