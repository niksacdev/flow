// Exercise the packaged-app screens with a synthetic IPC bridge. No downloads.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const app = new URL(process.env.APP_URL || 'http://127.0.0.1:3000')
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
const page = await browser.newPage({
  viewport: { width: 1260, height: 842 },
  serviceWorkers: 'block',
})
const errors = []
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const update = (state) => page.evaluate((next) => window.emit(next), state)
const choices = () => page.evaluate(() => window.choices)
const progress = page.getByRole('progressbar', { name: 'Model setup progress' })
const shot = async (name) => {
  if (!process.env.FLOW_SHOTS) return
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: process.env.FLOW_SHOTS + '/Flow-' + name + '.png',
    animations: 'disabled',
  })
}
page.setDefaultTimeout(12000)
page.on('pageerror', (e) => errors.push(e.name))
try {
  await page.route('**/*', (route) => {
    const request = route.request()
    if (request.method() === 'GET' && new URL(request.url()).origin === app.origin)
      return route.continue()
    errors.push('Unexpected network request')
    return route.abort()
  })
  await page.addInitScript(() => {
    const initial = { mode: 'ensemble', stage: 'choose' }
    const listeners = new Set()
    window.emit = (state) => listeners.forEach((update) => update(state))
    window.choices = []
    window.flowDesktop = {
      status: async () => {
        if (location.hash === '#returning') {
          // A newer event arrived while the initial IPC read was pending.
          window.emit({ mode: 'omni', stage: 'ready' })
        }
        return initial
      },
      subscribe: (callback) => {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
      choose: async (mode) => {
        window.choices.push(mode)
        window.emit({ mode, stage: mode === 'off' ? 'off' : 'checking' })
      },
      cancel: async () => {
        window.choices.push('cancel')
        window.emit(initial)
      },
    }
    navigator.mediaDevices.getUserMedia = async () => {
      window.choices.push('mic')
      throw new Error('Unexpected recording')
    }
  })
  await page.goto(app.href)
  const ensemble = page.getByRole('radio', { name: 'LFM3 Omni + d1' })
  await ensemble.waitFor()
  assert(await ensemble.isChecked())
  assert.deepEqual(await choices(), [])
  await shot('Choose')
  await ensemble.press('ArrowDown')
  await click('Download 1.4 GB')
  await progress.waitFor()
  assert.equal(await progress.getAttribute('value'), null)
  await click('Cancel setup')
  assert.deepEqual(await choices(), ['omni', 'cancel'])
  await page.getByRole('radio', { name: 'LFM3 Omni + d1' }).check()
  await click('Download 2.5 GB')
  const downloading = {
    mode: 'ensemble',
    stage: 'downloading',
    file: 'LFM3 Omni',
    completed: 925000000,
    total: 2500000000,
  }
  await update(downloading)
  await page.locator('progress[value="37"]').waitFor()
  await shot('Downloading')
  await update({ mode: 'ensemble', stage: 'error', error: 'Not enough space.' })
  await page.getByRole('alert').filter({ hasText: 'Not enough space.' }).waitFor()
  await click('Try again')
  assert.deepEqual(await choices(), ['omni', 'cancel', 'ensemble', 'ensemble'])
  await update({ mode: 'ensemble', stage: 'error', error: 'd1 is unavailable.' })
  await click('Use Omni only')
  assert.equal((await choices()).at(-1), 'omni')
  await click('Cancel setup')
  await ensemble.check()
  await click('Download 2.5 GB')
  await click('Continue in background')
  await click('Skip setup')
  await click('Model setup')
  await update({ ...downloading, completed: 1900000000 })
  await page.locator('progress[value="76"]').waitFor()
  await shot('Models')
  await click('Close')
  await click('Brain dump')
  const book = page.getByRole('textbox', { name: 'Captured thought' })
  const line = 'Remember the sound of that first train.'
  await book.fill(line)
  await click('Record dictation')
  await page.getByText(/Your models are getting ready/).waitFor()
  assert(!(await choices()).includes('mic'))
  await update({ ...downloading, stage: 'verifying' })
  await update({ mode: 'ensemble', stage: 'starting' })
  await update({ mode: 'ensemble', stage: 'ready' })
  assert.equal(await book.innerText(), line)
  await click('Dismiss answer')
  await click('Discard')
  const models = async () => {
    await click('Workspace settings')
    await click('Models')
  }
  await models()
  const decisions = page.getByRole('checkbox', { name: 'Use d1' })
  const quick = page.getByRole('checkbox', { name: 'Improve quick actions with local AI' })
  assert(await decisions.isChecked())
  assert(await quick.isChecked())
  await decisions.uncheck()
  await quick.uncheck()
  await click('Use Omni only')
  await update({ mode: 'omni', stage: 'ready' })
  await click('Add d1 · 1.1 GB')
  await update({ mode: 'ensemble', stage: 'ready' })
  await button('Use Omni only').waitFor()
  assert(!(await decisions.isChecked()))
  assert(!(await quick.isChecked()))
  await click('Stop Flow models')
  await button('Download 2.5 GB').waitFor()
  // Small windows can skip model setup entirely and keep using the editor.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await ensemble.waitFor()
  await shot('MacNarrow')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('Write without AI')
  await button('Brain dump').waitFor()
  assert.deepEqual(await choices(), ['off'])
  await page.goto(app.href + '#returning')
  await page.reload()
  await button('Brain dump').waitFor()
  await models()
  await button('Add d1 · 1.1 GB').waitFor()
  assert.deepEqual(await choices(), [])
  assert.deepEqual(errors, [])
  console.log(
    'Passed Mac setup preferences, progress, cancellation, retry, background editing and offline startup.',
  )
} finally {
  await browser.close()
}
