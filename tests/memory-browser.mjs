// Disposable browser. No microphone, local model, real vault or network beyond
// static files from the app origin. Run with the Flow server on port 3000.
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
page.setDefaultTimeout(20000)
const failures = []
page.on('pageerror', (err) => failures.push(err.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const dialog = (name) => page.getByRole('dialog', { name, exact: true })
const input = page.getByRole('textbox', { name: 'Command', exact: true })
const command = async (text) => {
  await input.fill(text)
  await input.press('Enter')
}
const close = async (name) => {
  await dialog(name).getByTitle('Close', { exact: true }).click()
  await dialog(name).waitFor({ state: 'hidden' })
}
const stored = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key)
const memory = () => stored('dayleaf-command-vocabulary-v1')
const notes = () => stored('dayleaf-personal-v1')
const profile = () => stored('dayleaf-profile-v1')
const phrase = 'what is on my plate'
const typo = 'what is on my plat'
const entry = (uses) => [{ phrase, target: 'open tasks', uses }]

try {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined })
  })
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && new URL(req.url()).origin === app.origin) return route.continue()
    failures.push('Unexpected request ' + req.method() + ' ' + req.url())
    return route.abort()
  })
  // July 1 in Los Angeles, July 2 UTC. Reminder dates must use local time.
  await page.clock.setFixedTime(new Date('2031-07-02T04:59:00Z'))
  await page.goto(app.href)
  const textFirst = page.getByLabel('Text first', { exact: true })
  await textFirst.waitFor({ state: 'attached' })
  assert(await textFirst.isChecked(), 'Text first should be suggested without a microphone API')
  await click('Continue')
  await click('Choose myself')
  assert(!(await page.getByLabel('Spoken replies').isChecked()))
  await click('Continue')
  await click('Open Flow')
  await input.waitFor()
  const original = await notes()
  const preference = await profile()
  assert.equal(preference.voice, false)
  assert(original?.length)
  await page.reload()
  await input.waitFor()
  assert.deepEqual(await profile(), preference)
  assert.equal(await button('Skip setup').count(), 0)
  await click('Drop a thought')
  await page
    .getByText(/Microphone unavailable/)
    .first()
    .waitFor()
  assert(await input.isEditable())
  await click('Dismiss answer')
  await click('Voice profile')
  assert(await textFirst.isChecked())
  await click('Cancel')
  await input.waitFor()

  // Suggestions require review. Neither declining nor ordinary confirmation
  // teaches an alias. Only the explicit remember action should store one.
  await command(phrase)
  await button('Confirm and remember').waitFor()
  assert.equal(await memory(), null)
  await click('Cancel')
  await command(phrase)
  await click('Confirm')
  await dialog('Tasks').waitFor()
  assert.equal(await memory(), null)
  await close('Tasks')
  await command(phrase)
  await click('Confirm and remember')
  await dialog('Tasks').waitFor()
  assert.deepEqual(await memory(), entry(1))
  await page.reload()
  await input.waitFor()
  await command(typo)
  await page.getByText(/From your command memory/).waitFor()
  assert.equal(await button('Confirm and remember').count(), 0)
  assert.deepEqual(await memory(), entry(1))
  await command('confirm')
  await dialog('Tasks').waitFor()
  assert.deepEqual(await memory(), entry(2))
  await close('Tasks')
  assert.deepEqual(await notes(), original)

  // Settings must preserve the canonical spelling and reject attempts to
  // teach a destructive phrase. Verify forget, undo and persistent deletion.
  await command('open command memory')
  const settings = dialog('Settings')
  await settings.waitFor()
  await settings.getByText('Open tasks · 2 uses', { exact: true }).waitFor()
  const alias = settings.getByRole('textbox', { name: 'Your phrase' })
  await alias.fill('Delete all my notes')
  await click('Remember phrase')
  await settings.getByRole('alert').waitFor()
  assert.deepEqual(await memory(), entry(2))
  await click('Forget ' + phrase)
  assert.equal(await memory(), null)
  await settings.getByRole('button', { name: 'Undo', exact: true }).click()
  assert.deepEqual(await memory(), entry(2))
  await click('Forget ' + phrase)
  await alias.fill('connect the dots')
  await settings.getByRole('combobox', { name: 'Command' }).selectOption('open graph')
  await click('Remember phrase')
  await click('Edit connect the dots')
  await alias.fill('map the links')
  await click('Save changes')
  const edited = [{ phrase: 'map the links', target: 'open graph', uses: 1 }]
  assert.deepEqual(await memory(), edited)
  await click('Clear all')
  await settings.getByRole('button', { name: 'Cancel', exact: true }).click()
  assert.deepEqual(await memory(), edited)
  await click('Clear all')
  await click('Yes, clear all')
  await close('Settings')
  await page.reload()
  await input.waitFor()
  assert.equal(await memory(), null)
  await command(phrase)
  await button('Confirm and remember').waitFor()
  await command('cancel')
  await button('Confirm').waitFor({ state: 'hidden' })

  // Neither an unsupported destructive request nor a cancelled edit should
  // touch a note or enter command memory.
  await command('Delete all my notes')
  await page.locator('.voice-result').waitFor()
  assert.equal(await button('Confirm').count(), 0)
  await command('New note called Cancelled idea')
  await button('Confirm').waitFor()
  assert.equal(await button('Confirm and remember').count(), 0)
  await click('Cancel')
  assert.deepEqual(await notes(), original)

  const task = 'order jasmine tea tomorrow at 4 pm'
  await command('Remind me to ' + task)
  await page.getByText(/Reminder set for/).waitFor()
  assert.deepEqual(await notes(), original)
  assert.equal(await button('Confirm and remember').count(), 0)
  await click('Confirm')
  await page.locator('.title').waitFor()
  await page.waitForFunction(
    (text) =>
      JSON.parse(localStorage.getItem('dayleaf-personal-v1')).some((n) => n.body.includes(text)),
    task,
  )
  const updated = await notes()
  assert.equal(updated.length, original.length)
  assert.equal(updated.filter((n) => n.body.includes(task)).length, 1)
  assert(updated.some((n) => n.body.includes('- [ ] ' + task + ' 📅 2031-07-02')))
  await command('show tasks')
  const row = dialog('Tasks').locator('.task').filter({ hasText: task })
  await row.getByTitle('Set reminder').click()
  assert.equal(await row.getByLabel('Remind at').inputValue(), '2031-07-02T16:00')
  assert.equal(await memory(), null)
  assert.deepEqual(failures, [])
  console.log(
    'Passed text fallback, profile persistence, command memory approval, typo matching, forget and local reminders.',
  )
} catch (error) {
  await page.screenshot({ path: '/tmp/dayleaf-memory-browser-failure.png' })
  if (failures.length) console.error(failures)
  throw error
} finally {
  await browser.close()
}
