// Run the real Electron main + sandboxed preload without accessing a real vault,
// microphone or model. The profile is disposable and isolated across launches.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const home = await mkdtemp(join(tmpdir(), 'flow-desktop-'))
const linux = process.platform === 'linux'
async function launch() {
  const client = await electron.launch({
    executablePath: process.env.FLOW_TEST_ELECTRON,
    args: [
      ...(linux ? ['--ozone-platform=headless', '--disable-gpu'] : []),
      '--user-data-dir=' + join(home, 'user'),
      resolve('.desktop/app'),
    ],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home },
    timeout: 30000,
  })
  try {
    const page = await client.firstWindow({ timeout: 20000 })
    page.setDefaultTimeout(12000)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
    assert.equal(await page.evaluate(() => typeof window.showDirectoryPicker), 'function')
    return { client, page, button, click }
  } catch (error) {
    await client.close()
    throw error
  }
}
async function checkTransport(page) {
  // Test a real loopback POST through the packaged renderer transport.
  const fixture = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ body, authorized: !!req.headers.authorization }))
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  try {
    const result = await page.evaluate(async (port) => {
      const response = await fetch('http://127.0.0.1:' + port + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        redirect: 'error',
        credentials: 'omit',
      })
      return response.json()
    }, fixture.address().port)
    assert.deepEqual(result, { body: '{}', authorized: false })
  } finally {
    fixture.close()
  }
}

try {
  {
    const { client, page, click, button } = await launch()
    try {
      await button('Write without AI').waitFor()
      await page.evaluate(() => document.fonts.ready)
      if (process.env.FLOW_SHOTS)
        await page.screenshot({
          path: join(process.env.FLOW_SHOTS, 'Flow-Mac-Setup.png'),
          animations: 'disabled',
        })
      assert.deepEqual(await page.evaluate(() => Object.keys(window.flowDesktop).sort()), [
        'cancel',
        'choose',
        'status',
        'subscribe',
      ])
      await assert.rejects(page.evaluate(() => window.flowDesktop.choose('invalid')))
      assert.equal(
        await page.evaluate(async () => (await window.flowDesktop.status()).stage),
        'choose',
      )
      await checkTransport(page)
      await click('Write without AI')
      await click('Skip setup')
      await click('Brain dump')
      await page
        .getByRole('textbox', { name: 'Captured thought' })
        .fill('A line from the Mac preview.')
      await click('Save note')
      await page.locator('.title').waitFor()
      assert.equal(
        await page.evaluate(async () => (await window.flowDesktop.status()).stage),
        'off',
      )
    } finally {
      await client.close()
    }
  }
  {
    const { client, page, click, button } = await launch()
    try {
      await button('Open editor').or(page.locator('.ProseMirror')).first().waitFor()
      if (await button('Open editor').isVisible()) await click('Open editor')
      assert.match(
        await page.locator('.ProseMirror').first().innerText(),
        /A line from the Mac preview/,
      )
      assert.equal(
        await page.evaluate(async () => (await window.flowDesktop.status()).stage),
        'off',
      )
    } finally {
      await client.close()
    }
  }
  console.log('Passed Electron onboarding, isolated bridge, offline editing and restart.')
} finally {
  await rm(home, { recursive: true, force: true })
}
