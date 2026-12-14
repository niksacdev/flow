import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { ensureModels, installModelFiles, type ModelProgress } from '../desktop/models.ts'

const files = (['model.gguf', 'mmproj.gguf', 'd1-2B-Q4_K_M.gguf'] as const).map((name) => ({
  name,
  label: name,
  url: 'https://huggingface.co/sample/' + name,
  bytes: name.length,
  sha256: createHash('sha256').update(name).digest('hex'),
}))
const [omni, media, d1] = files

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'Flow model test '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'Models')
  const progress: ModelProgress[] = []
  const controller = new AbortController()
  const options = {
    offline: false,
    signal: controller.signal,
    onProgress: (event: ModelProgress) => {
      progress.push(event)
    },
  }
  const run = (request: typeof fetch, list = files) =>
    installModelFiles(directory, list, options, request)
  const file = (model: typeof omni) => join(directory, model.name)
  return { root, directory, progress, controller, options, run, file }
}

test('desktop setup counts the pinned files for the chosen mode and never installs on offline launch', async (t) => {
  const { directory, progress, options, root } = await fixture(t)
  options.offline = true
  await assert.rejects(ensureModels(directory, 'omni', options), /download or repair/)
  assert.equal(progress.at(-1)?.total, 1_391_216_800)
  await assert.rejects(ensureModels(directory, 'ensemble', options), /download or repair/)
  assert.equal(progress.at(-1)?.total, 2_490_846_688)
  assert(progress.every((p) => p.stage === 'checking' && p.completed === 0))
  assert.deepEqual(await readdir(root), [])
})

test('downloads follow approved HTTPS redirects and report real, cumulative bytes', async (t) => {
  const { run, directory, file, progress, options } = await fixture(t)
  const requests: string[] = []
  const transport: typeof fetch = async (input, init) => {
    assert.equal(init?.redirect, 'manual')
    assert.equal(init?.credentials, 'omit')
    assert.equal(init?.referrerPolicy, 'no-referrer')
    const url = new URL(String(input))
    requests.push(url.host)
    const name = url.pathname.split('/').at(-1)!
    if (url.host === 'huggingface.co') return Response.redirect('https://us.aws.cdn.hf.co/' + name)
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(Buffer.from(name.slice(0, 2)))
          controller.enqueue(Buffer.from(name.slice(2)))
          controller.close()
        },
      }),
      { headers: { 'content-length': String(name.length) } },
    )
  }
  await run(transport)
  assert.deepEqual(
    requests,
    files.flatMap(() => ['huggingface.co', 'us.aws.cdn.hf.co']),
  )
  const total = files.reduce((n, m) => n + m.bytes, 0)
  assert(
    progress.every(
      (p, i) => p.total === total && p.completed <= (progress[i + 1]?.completed ?? total),
    ),
  )
  assert(progress.some((p) => p.stage === 'downloading' && p.completed === 2))
  assert(progress.some((p) => p.stage === 'downloading' && p.completed === omni.bytes + 2))
  assert.deepEqual(progress.at(-1), { stage: 'verifying', file: d1.label, completed: total, total })
  for (const model of files) {
    assert.equal(await readFile(file(model), 'utf8'), model.name)
    assert.equal((await stat(file(model))).mode & 0o077, 0)
  }
  assert.deepEqual((await readdir(directory)).sort(), files.map((m) => m.name).sort())
  progress.length = 0
  options.offline = true
  await run(transport)
  assert.equal(requests.length, 6)
  assert(progress.every((p) => p.stage === 'checking'))
  assert.equal(progress.at(-1)?.completed, total)
})

test('a failed checksum preserves existing files and retry fetches only the unverified model', async (t) => {
  const { directory, file, run, options } = await fixture(t)
  await mkdir(directory)
  const corrupt = 'x'.repeat(media.bytes)
  await writeFile(file(media), corrupt)
  await writeFile(file(d1), d1.name)
  const downloads: string[] = []
  const transport: typeof fetch = async (input) => {
    downloads.push(String(input))
    return new Response(String(input) === omni.url ? omni.name : corrupt)
  }
  await assert.rejects(run(transport), /failed verification/)
  assert.equal(await readFile(file(omni), 'utf8'), omni.name)
  assert.equal(await readFile(file(media), 'utf8'), corrupt)
  assert.equal((await readdir(directory)).length, 3)
  options.offline = true
  await assert.rejects(run(transport), /download or repair/)
  assert.deepEqual(downloads, [omni.url, media.url])
  options.offline = false
  await run(async (url) => {
    assert.equal(String(url), media.url)
    return new Response(media.name)
  })
  assert.equal(await readFile(file(media), 'utf8'), media.name)
})

test('cancelling an active transfer or verification discards the staging file and stops the queue', async (t) => {
  for (const stage of ['downloading', 'verifying']) {
    const { directory, options, run, controller } = await fixture(t)
    let requests = 0
    options.onProgress = (p) => {
      if (p.stage === stage && p.completed > 0) controller.abort()
    }
    await assert.rejects(
      run(async () => {
        requests++
        if (stage === 'verifying') return new Response(omni.name)
        // This source will never finish unless cancellation interrupts the pipe.
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(Buffer.from('part'))
            },
          }),
        )
      }),
      { name: 'AbortError' },
    )
    assert.equal(requests, 1)
    assert.deepEqual(await readdir(directory), [])
  }
})

test('redirects cannot send download requests to unapproved origins, credentials or ports', async (t) => {
  const { run, directory } = await fixture(t)
  for (const target of [
    'http://huggingface.co',
    'https://127.0.0.1',
    'https://huggingface.co.invalid',
    'https://cdn.hf.co.invalid',
    'https://us.aws.cdn.hf.co:8888',
    'https://user@huggingface.co',
  ]) {
    let requests = 0
    await assert.rejects(
      run(async () => {
        requests++
        return Response.redirect(target)
      }),
      /unavailable/,
    )
    assert.equal(requests, 1)
  }
  let count = 0
  await assert.rejects(
    run(async () => {
      count++
      return Response.redirect(omni.url)
    }),
    /unavailable/,
  )
  assert.equal(count, 6)
  assert.deepEqual(await readdir(directory), [])
})

test('truncated, oversized and failed downloads expose no private URL or partial file', async (t) => {
  const { run, directory } = await fixture(t)
  for (const response of [
    new Response('short'),
    new Response('too many bytes'),
    new Response(omni.name, { headers: { 'content-length': '400' } }),
    new Response('rejected', { status: 403 }),
  ])
    await assert.rejects(
      run(async () => response),
      /interrupted|too large|unexpected/,
    )
  await assert.rejects(
    run(async () => {
      throw new Error('private signed URL')
    }),
    { message: 'Could not prepare the model files. Check your connection and try again.' },
  )
  assert.deepEqual(await readdir(directory), [])
})

test('model setup rejects symlinks and low disk space before fetching', async (t) => {
  let requests = 0
  const fetchFixture = async () => {
    requests++
    return new Response(omni.name)
  }
  const { run, file, directory, root } = await fixture(t)
  await assert.rejects(
    run(fetchFixture, [{ ...omni, bytes: Number.MAX_SAFE_INTEGER }]),
    /Free up space/,
  )
  const target = join(root, 'unrelated')
  await writeFile(target, omni.name)
  await symlink(target, file(omni))
  await assert.rejects(run(fetchFixture), /without links/)
  assert.equal(await readFile(target, 'utf8'), omni.name)
  const other = await fixture(t)
  await symlink(directory, other.directory, 'dir')
  await assert.rejects(other.run(fetchFixture), /without links/)
  assert.equal(requests, 0)
})
