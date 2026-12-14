import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, statfs, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'

export type ModelMode = 'omni' | 'ensemble'
export type ModelProgress = {
  stage: 'checking' | 'downloading' | 'verifying'
  file: string
  completed: number
  total: number
}
type Options = {
  signal: AbortSignal
  offline: boolean
  onProgress: (progress: ModelProgress) => void
}
type ModelFile = {
  name: 'model.gguf' | 'mmproj.gguf' | 'd1-2B-Q4_K_M.gguf'
  label: string
  url: string
  bytes: number
  sha256: string
}

// These revision, size and digest pins are part of the application. Never accept
// a URL, path or integrity value from a renderer or from a download response.
const omni =
  'https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF/resolve/d508b88f08a5b4286f2d2805a6a8d69a0ff44c72/'
const files: readonly ModelFile[] = [
  {
    name: 'model.gguf',
    label: 'LFM3 Omni',
    url: omni + 'LFM3-Omni-2B-Q4_K_M.gguf',
    bytes: 1_099_630_080,
    sha256: '9f8d30e9d4fd7a9349d586e077988229b3ca0a0e4ad730897563d1eccc9893e2',
  },
  {
    name: 'mmproj.gguf',
    label: 'Audio and vision',
    url: omni + 'mmproj-LFM3-Omni-2B-Q4_K_M.gguf',
    bytes: 291_586_720,
    sha256: '0a746c0794782a16d4456b230c2a0b5888a2d94a6677211edbed7d7a4177a39a',
  },
  {
    name: 'd1-2B-Q4_K_M.gguf',
    label: 'd1',
    url: 'https://huggingface.co/LiquidAI/d1-2B-GGUF/resolve/4a181094d1b6addfaa3a0956f78e7ab2aa406a0c/d1-2B-Q4_K_M.gguf',
    bytes: 1_099_629_888,
    sha256: 'adca5789ad30ae6027e8e936749bb9f19673097492ab26fa1c5b69643ca50b4b',
  },
]

class SetupError extends Error {}
const spaceError = 'Free up space on your Mac and try again.'
const pathError = 'Flow needs a regular Models folder and model files without links.'

async function entry(path: string) {
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new SetupError(pathError)
    return info
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

// Hash both existing models and staged files from disk, in bounded chunks.
async function verified(path: string, model: ModelFile, signal: AbortSignal) {
  const info = await entry(path)
  if (!info) return false
  if (!info.isFile()) throw new SetupError(pathError)
  if (info.size !== model.bytes) return false
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const opened = await handle.stat()
    if (opened.dev !== info.dev || opened.ino !== info.ino) throw new SetupError(pathError)
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(256 * 1024)
    let read = 0
    while (read < model.bytes) {
      signal.throwIfAborted()
      const { bytesRead } = await handle.read(buffer)
      if (!bytesRead) return false
      read += bytesRead
      hash.update(buffer.subarray(0, bytesRead))
    }
    const current = await entry(path)
    return (
      current?.ino === info.ino &&
      current.size === model.bytes &&
      hash.digest('hex') === model.sha256
    )
  } finally {
    await handle.close()
  }
}

async function fetchModel(request: typeof fetch, model: ModelFile, signal: AbortSignal) {
  let url = new URL(model.url)
  for (let hop = 0; hop <= 5; hop++) {
    const host = url.hostname
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !(
        host === 'huggingface.co' ||
        host.endsWith('.cdn.hf.co') ||
        host === 'cas-bridge.xethub.hf.co' ||
        /^cdn-lfs(?:-[a-z]+-\d+)?\.(hf|huggingface)\.co$/.test(host)
      )
    )
      break
    signal.throwIfAborted()
    const response = await request(url, {
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Accept-Encoding': 'identity' },
      signal,
    })
    const size = response.headers.get('content-length')
    if (response.status === 200 && response.body && (size === null || Number(size) === model.bytes))
      return response.body
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) break
    url = new URL(location, url)
  }
  throw new SetupError('The model download was unavailable or unexpected. Try again later.')
}

async function download(
  request: typeof fetch,
  model: ModelFile,
  path: string,
  signal: AbortSignal,
  progress: (bytes: number) => void,
) {
  const transfer = new AbortController()
  const timer = setTimeout(() => transfer.abort(), 90_000).unref()
  const active = AbortSignal.any([signal, transfer.signal])
  try {
    const body = await fetchModel(request, model, active)
    const handle = await open(path, 'wx', 0o600)
    try {
      let received = 0
      let lastReport = -Infinity
      await body.pipeTo(
        new WritableStream({
          async write(chunk) {
            active.throwIfAborted()
            received += chunk.byteLength
            if (received > model.bytes) throw new SetupError('The model download was too large.')
            await handle.writeFile(chunk, { signal: active })
            timer.refresh()
            const now = performance.now()
            if (now - lastReport >= 100 || received === model.bytes) {
              progress(received)
              lastReport = now
            }
          },
        }),
        { signal: active },
      )
      if (received !== model.bytes) throw new SetupError('The download was interrupted. Try again.')
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (transfer.signal.aborted)
      throw new SetupError('Download stalled. Check your connection and retry.')
    throw error
  } finally {
    clearTimeout(timer)
    // Release any pending response, including if opening the staging file failed.
    transfer.abort()
  }
}

// Separate the transfer engine so tests can use tiny fixtures without any traffic.
export async function installModelFiles(
  directory: string,
  models: readonly ModelFile[],
  options: Options,
  request: typeof fetch,
) {
  const timeout = AbortSignal.timeout(2 * 60 * 60 * 1000)
  const signal = AbortSignal.any([options.signal, timeout])
  const total = models.reduce((sum, item) => sum + item.bytes, 0)
  let completed = 0
  function report(stage: ModelProgress['stage'], file: string, bytes = 0) {
    signal.throwIfAborted()
    options.onProgress({ stage, file, completed: completed + bytes, total })
    signal.throwIfAborted()
  }
  try {
    signal.throwIfAborted()
    if (!isAbsolute(directory)) throw new SetupError(pathError)
    await entry(dirname(directory))
    const folder = await entry(directory)
    if (folder && !folder.isDirectory()) throw new SetupError(pathError)
    const missing: ModelFile[] = []
    for (const model of models) {
      report('checking', model.label)
      if (await verified(join(directory, model.name), model, signal)) {
        completed += model.bytes
        report('checking', model.label)
      } else {
        missing.push(model)
      }
    }
    if (!missing.length) return
    if (options.offline)
      throw new SetupError('Local models need a download or repair. Run setup to reconnect.')
    if (!folder) await mkdir(directory, { recursive: true, mode: 0o700 })
    const { bavail, bsize } = await statfs(directory)
    if (bavail * bsize < total - completed) throw new SetupError(spaceError)
    for (const model of missing) {
      const path = join(directory, model.name)
      const partial = join(directory, '.' + randomUUID() + '.part')
      try {
        report('downloading', model.label)
        await download(request, model, partial, signal, (bytes) =>
          report('downloading', model.label, bytes),
        )
        completed += model.bytes
        report('verifying', model.label)
        if (!(await verified(partial, model, signal)))
          throw new SetupError('The model failed verification. Retry the download.')
        await entry(path)
        signal.throwIfAborted()
        await rename(partial, path)
      } finally {
        await unlink(partial).catch(() => {})
      }
    }
  } catch (error) {
    if (options.signal.aborted) throw new DOMException('Model setup cancelled.', 'AbortError')
    if (timeout.aborted) throw new SetupError('Setup took too long. Retry the download.')
    if (error instanceof SetupError) throw error
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'ENOSPC' || code === 'EDQUOT') throw new SetupError(spaceError)
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS')
      throw new SetupError('Flow cannot access the Models folder. Check its permissions and retry.')
    // A network or filesystem error may contain signed URLs or personal paths.
    throw new SetupError('Could not prepare the model files. Check your connection and try again.')
  }
}

export async function ensureModels(
  directory: string,
  mode: ModelMode,
  options: Options,
): Promise<void> {
  if (mode !== 'omni' && mode !== 'ensemble') throw new SetupError('Choose an available model.')
  return installModelFiles(
    directory,
    mode === 'ensemble' ? files : files.slice(0, 2),
    options,
    fetch,
  )
}
