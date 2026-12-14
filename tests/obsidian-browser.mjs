import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 920 } })
  p.setDefaultTimeout(4500)
  let requests = 0,
    model = 0,
    approvals = 0,
    allow = false
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', async (d) => {
    approvals++
    assert.ok(d.message().includes('Projects/Test.md'))
    await (allow ? d.accept() : d.dismiss())
  })
  await p.route('**/*', (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (u.origin === 'http://127.0.0.1:4173' && /^\/(?:assets\/)?[\w.-]*$/.test(u.pathname))
      return route.fulfill({
        path: 'dist/' + (u.pathname === '/' ? 'index.html' : u.pathname.slice(1)),
      })
    const headers = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (u.href === 'http://127.0.0.1:27123/mcp/') {
      requests++
      assert.equal(req.postDataJSON().params.name, 'vault_get_document_map')
      return route.fulfill({
        headers,
        json: {
          jsonrpc: '2.0',
          id: 1,
          result: {
            resultType: 'complete',
            content: [{ type: 'text', text: '{"headings":{"A heading":{}}}' }],
          },
        },
      })
    }
    if (u.href === 'http://127.0.0.1:8080/v1/chat/completions') {
      model++
      const msg =
        model === 1
          ? {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'q1',
                  type: 'function',
                  function: { name: 'obsidian_note_outline', arguments: '{}' },
                },
              ],
            }
          : { role: 'assistant', content: 'Verified outline.' }
      assert.ok(
        !req.postData().includes('Projects/Test.md') && !req.postData().includes('fixture-key'),
      )
      if (model === 2) assert.equal(req.postDataJSON().messages.at(-1).content, '# A heading')
      return route.fulfill({
        headers,
        json: {
          model: 'lfm3-omni',
          choices: [{ message: msg, finish_reason: model === 1 ? 'tool_calls' : 'stop' }],
        },
      })
    }
    errors.push(u.href)
    return route.abort()
  })
  await p.goto('http://127.0.0.1:4173/')
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await click('Skip setup')
  await click('Open editor')
  await click('Settings')
  await click('Obsidian')
  await p.getByRole('checkbox', { name: 'Allow read requests for one note' }).check()
  await p.getByLabel('Plugin API key').fill('fixture-key')
  await p.getByLabel('Note in vault').fill('Projects/Test.md')
  assert.equal(requests, 0)
  await click('Preview headings in Settings')
  await p.getByText('Obsidian read declined.').waitFor()
  assert.equal(requests, 0)
  allow = true
  await click('Preview headings in Settings')
  await p.locator('.obsidian-settings pre').waitFor()
  assert.equal(requests, 1)
  await p.setViewportSize({ width: 390, height: 800 })
  assert.ok(
    await p.locator('.obsidian-settings').evaluate((x) => x.scrollWidth <= x.clientWidth + 1),
  )
  await p.setViewportSize({ width: 1440, height: 920 })
  await click('Close')
  await p.getByLabel('Ask assistant').fill('Outline this.')
  await click('Send to local model')
  await p.getByText('Verified outline.').waitFor()
  assert.equal(requests, 2)
  assert.equal(approvals, 3)
  assert.ok(!JSON.stringify(await p.evaluate(() => localStorage)).includes('fixture-key'))
  assert.deepEqual(errors, [])
  console.log('Passed settings, preview, denial, tool call, secret, and narrow layout checks')
} finally {
  await b.close()
}
