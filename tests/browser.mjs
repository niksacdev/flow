import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const page = await b.newPage({ viewport: { width: 1440, height: 960 } })
  // Browser actionability on a cold macOS runner can take several seconds.
  // The latency suite measures application deadlines separately.
  page.setDefaultTimeout(15000)
  const failures = []
  page.on('pageerror', (e) => {
    console.log(e)
    failures.push(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  const url = process.env.APP_URL || 'http://127.0.0.1:3000'
  page.on('request', (r) => {
    if (!r.url().startsWith(url + '/') && !r.url().startsWith('blob:')) failures.push(r.url())
  })
  await page.goto(url)
  const click = async (name) => page.getByRole('button', { name, exact: true }).first().click()
  const el = (s) => page.locator(s).first()
  await click('Skip setup')
  await click('Open editor')
  await el('.ProseMirror').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: '/tmp/desktop.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.assistant').waitFor({ state: 'hidden' })
  await page.screenshot({ path: '/tmp/phone.png' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await click('Summarize note')
  await el('.output').waitFor()
  await click('Dismiss')
  await click('Explore graph')
  await click('Close')
  await page.locator('.ProseMirror input').nth(1).click()
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('dayleaf-personal-v1'))[0].body,
  )
  assert(saved.includes('[[Kyoto coffee guide]]'))
  assert(saved.includes('- [x] Reserve'))
  await page
    .getByRole('button', { name: /^Tasks/ })
    .first()
    .click()
  await page.getByLabel('New task').fill('Check idea')
  await click('Add task')
  await page.getByText('Check idea', { exact: true }).last().waitFor()
  await click('Close')
  await click('New note')
  await page.getByLabel('Note title').fill('Fieldwork')
  await el('.ProseMirror').fill('A text paragraph')
  await click('Add tag')
  await page.getByPlaceholder('Tag name').fill('test')
  await click('Add')
  await page.reload()
  const home = page.getByRole('button', { name: 'Open editor', exact: true })
  await home.or(page.locator('.ProseMirror')).first().waitFor()
  if (await home.isVisible()) await home.click()
  await el('.ProseMirror').waitFor()
  assert.equal(await el('.title').inputValue(), 'Fieldwork')
  assert.equal(await el('.ProseMirror').innerText(), 'A text paragraph')
  await click('Publish')
  await el('.hl-publish').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.hl-publish').waitFor({ state: 'hidden' })
  await click('Agents')
  await click('Writing coach')
  assert.match(
    await page.getByLabel('Ask assistant').inputValue(),
    /in my voice.*only the revised passage/,
  )
  // Replace only the loopback inference call. No local service receives test data.
  await page.evaluate(() => {
    const fetchOriginal = window.fetch
    window.fetch = async (input, init) => {
      if (String(input) !== 'http://127.0.0.1:8080/v1/chat/completions')
        return fetchOriginal(input, init)
      window.sampleRequest = init.body
      return Response.json({ choices: [{ message: { content: 'Edited passage.' } }] })
    }
  })
  await click('Send to local model')
  await page.getByText('Edited passage.', { exact: true }).waitFor()
  const request = await page.evaluate(() => window.sampleRequest)
  assert.match(
    JSON.parse(request).messages[0].content,
    /For writing and revision, return the requested copy alone/,
  )
  assert(request.includes('A text paragraph'))
  assert(!request.includes('Japan field notes'))
  assert.equal(await el('.ProseMirror').innerText(), 'A text paragraph')
  await click('Append to note')
  await el('.ProseMirror').getByText('Edited passage.').waitFor()
  await click('Undo')
  assert.equal(await el('.ProseMirror').innerText(), 'A text paragraph')
  await click('Settings')
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const f = await root.getFileHandle('Fixture.md', { create: true })
    const w = await f.createWritable()
    await w.write('---\nowner: test\n---\n# Vault fixture\n\nOriginal confidential content')
    await w.close()
    window.showDirectoryPicker = async () => root
  })
  await click('Open Obsidian vault')
  await page.getByLabel('Markdown source').fill('Updated confidential content')
  await click('Save 1')
  await page.getByText('Saved to vault').first().waitFor()
  assert.equal(
    await page.evaluate(async () =>
      (
        await (await (await navigator.storage.getDirectory()).getFileHandle('Fixture.md')).getFile()
      ).text(),
    ),
    '---\nowner: test\n---\n# Vault fixture\n\nUpdated confidential content',
  )
  assert.equal(
    await page.evaluate(() => JSON.stringify(localStorage).includes('confidential')),
    false,
  )
  await page.evaluate(async () => {
    const f = await (await navigator.storage.getDirectory()).getFileHandle('Fixture.md')
    const writer = await f.createWritable()
    await writer.write('External change')
    await writer.close()
  })
  await page.getByLabel('Markdown source').fill('My conflict draft')
  await click('Save 1')
  await click('Resolve')
  await click('Keep as new note')
  await click('Save 1')
  await page.locator('.saved').waitFor()
  const copies = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const read = async (name) => (await (await root.getFileHandle(name)).getFile()).text()
    return [await read('Fixture.md'), await read('Vault fixture local copy.md')]
  })
  assert.equal(copies[0], 'External change')
  assert(copies[1].includes('My conflict draft'))
  await click('Settings')
  await click('Leave vault')
  assert.equal(await el('.title').inputValue(), 'Fieldwork')
  assert.deepEqual(failures, [])
  console.log('Passed browser checks')
} finally {
  await b.close()
}
