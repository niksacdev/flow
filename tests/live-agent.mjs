// Real local model, no mocks. Use a disposable browser profile and synthetic text.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const port = Number(process.env.LFM3_TEST_PORT || 8080)
const origin = process.env.APP_URL || 'http://127.0.0.1:4173'
if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535
)
  throw Error('Use local ports.')
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: 'block',
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const reports = []
  page.on('response', (r) => {
    if (r.url().endsWith('/v1/chat/completions')) reports.push(r)
  })
  await page.goto(origin)
  await click('Skip setup')
  await click('Open editor')
  await click('Settings')
  if (port !== 8080) {
    await click('Models')
    await page.getByLabel('Use LFM3 default').uncheck()
    await page.getByLabel('Port', { exact: true }).fill(String(port))
    await click('Save model')
  }
  await click('Geek mode')
  await page.getByRole('checkbox', { name: 'Geek mode' }).check()
  await click('Close')
  await page.getByLabel('Ask assistant').fill('Use list_tasks to list any open tasks.')
  await click('Send to local model')
  await page
    .locator('.output')
    .getByRole('button', { name: 'Append to note' })
    .waitFor({ timeout: 130000 })
  assert.equal(reports.length, 2)
  const first = await reports[0].json(),
    last = await reports[1].json()
  assert.equal(first.choices[0].message.tool_calls[0].function.name, 'list_tasks')
  const usage = first.usage.total_tokens + last.usage.total_tokens
  assert(usage > 0)
  await click('Settings')
  await click('Geek mode')
  const trace = page.locator('.trace').first()
  const text = await trace.innerText()
  assert(text.includes(usage.toLocaleString('en-US') + ' tokens'))
  assert(text.includes('list_tasks'))
  console.log(text)
  // The voice dock has a continuous animation, so waiting for all animations never resolves.
  await page.screenshot({ path: '/tmp/dayleaf-real-trace.png', animations: 'disabled' })
} finally {
  await browser.close()
}
