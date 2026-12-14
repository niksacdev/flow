import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import type { DesktopMode, DesktopState } from '../src/desktop.ts'
import { ensureModels } from './models.ts'
import { startRuntime } from './runtime.ts'

export function isMode(mode: unknown): mode is DesktopMode {
  return mode === 'ensemble' || mode === 'omni' || mode === 'off'
}

const firstRun: DesktopState = { stage: 'choose', mode: 'ensemble' }

type Options = {
  directory: string
  binary: string
  profile: string
  publish: (state: DesktopState) => void
  ensure?: typeof ensureModels
  launch?: typeof startRuntime
}

// One job owns the cache, subprocesses and session key. A replacement aborts
// its predecessor immediately, but waits for cleanup before using the ports.
export class Setup {
  private readonly options: Options
  private readonly choiceFile: string
  private current: DesktopState = firstRun
  private active?: AbortController
  private stopped?: () => Promise<void>
  private token?: string
  private pending = Promise.resolve()

  constructor(options: Options) {
    this.options = options
    this.choiceFile = join(options.profile, 'local-ai-mode')
  }

  get state() {
    return this.current
  }

  credential(port: number) {
    if (this.current.stage !== 'ready') return
    if (port === 8080 || (port === 8087 && this.current.mode === 'ensemble')) return this.token
  }

  restore() {
    let mode
    try {
      mode = readFileSync(this.choiceFile, 'utf8')
    } catch {
      return
    }
    // Restoring a preference must never authorize a network transfer.
    if (isMode(mode)) this.replace(mode, true)
  }

  private save(mode: DesktopMode | undefined) {
    if (!mode) {
      rmSync(this.choiceFile, { force: true })
      return
    }
    const temp = this.choiceFile + '-' + randomBytes(12).toString('hex')
    writeFileSync(temp, mode, { flag: 'wx', mode: 0o600 })
    renameSync(temp, this.choiceFile)
  }

  private update(state: DesktopState) {
    this.current = state
    this.options.publish(state)
  }

  choose(mode: DesktopMode) {
    if (!isMode(mode)) throw Error('Unknown model choice.')
    this.replace(mode, false)
  }

  cancel() {
    this.replace(undefined, false)
  }

  private replace(mode: DesktopMode | undefined, offline: boolean) {
    this.active?.abort()
    this.token = undefined
    const task = new AbortController()
    this.active = task
    this.update(!mode ? firstRun : { mode, stage: mode === 'off' ? 'off' : 'checking' })
    this.pending = this.pending
      .then(async () => {
        await this.stop()
        if (task.signal.aborted) return
        if (!offline) this.save(mode === 'off' ? mode : undefined)
        if (!mode || mode === 'off') return
        await this.install(task, mode, offline)
      })
      .catch(async () => {
        if (!task.signal.aborted) {
          this.update({
            stage: 'error',
            mode: mode ?? 'off',
            error: 'Flow could not save the setup choice. Check available storage and retry.',
          })
          this.token = undefined
          await this.stop()
        }
      })
  }

  private async install(
    task: AbortController,
    mode: Exclude<DesktopMode, 'off'>,
    offline: boolean,
  ) {
    const { signal } = task
    const { directory, binary, ensure = ensureModels, launch = startRuntime } = this.options
    const fail = (error: string) => {
      if (signal.aborted) return
      this.token = undefined
      this.update({ stage: 'error', mode, error })
      task.abort()
    }
    try {
      await ensure(directory, mode, {
        offline,
        signal,
        onProgress: (progress) => {
          if (!signal.aborted) this.update({ mode, ...progress })
        },
      })
    } catch (error) {
      // ensureModels only returns display-safe errors without URLs or paths.
      fail(error instanceof Error ? error.message : 'Could not prepare the model files.')
      return
    }
    if (signal.aborted) return
    this.update({ mode, stage: 'starting' })
    const token = randomBytes(32).toString('hex')
    try {
      this.stopped = await launch({
        binary,
        directory,
        mode,
        signal,
        token,
        onExit: () =>
          fail('Local AI stopped. Your writing is safe. Choose Try again to restart it.'),
      })
    } catch (error) {
      const conflict =
        error instanceof Error && /^Port (8080|8087) is unavailable/.exec(error.message)
      fail(
        conflict
          ? 'Port ' + conflict[1] + ' is in use. Close the other local model server and try again.'
          : 'Could not start local AI. Check available memory or try Omni only.',
      )
      return
    }
    if (signal.aborted) return
    if (!offline) this.save(mode)
    this.token = token
    this.update({ mode, stage: 'ready' })
  }

  private async stop() {
    const stop = this.stopped
    this.stopped = undefined
    await stop?.()
  }

  async shutdown() {
    this.active?.abort()
    this.token = undefined
    await this.pending
    await this.stop()
  }
}
