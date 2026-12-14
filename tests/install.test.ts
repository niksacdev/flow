import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  mkdtempSync,
  openSync,
  closeSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
  copyFileSync,
  renameSync,
  statSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

test('Mac launchers parse in Bash', { skip: process.platform === 'win32' }, () => {
  for (const file of [
    'Open-Flow.command',
    'Start-Flow.command',
    'Verify-Apple-Silicon.command',
    'scripts/install-mac.sh',
    'scripts/Start-Flow-AI.command',
    'scripts/Start-Flow-D1.command',
  ])
    execFileSync('/bin/bash', ['-n', file], { stdio: 'inherit' })
})

test(
  'Mac ZIP opens offline without Node, requests AI once and checks optional downloads and settings',
  { skip: process.platform === 'win32' },
  (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'Flow fixture '))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const launch = (file: string, args: string[] = [], input = '') => {
      const stdin = join(cwd, 'input')
      const output = join(cwd, 'output')
      writeFileSync(stdin, input)
      const src = openSync(stdin, 'r')
      const dest = openSync(output, 'w')
      try {
        execFileSync('/bin/bash', [file, ...args], {
          cwd,
          env: { HOME: cwd, PATH: '/usr/bin:/bin' },
          stdio: [src, dest, dest],
        })
      } catch (err) {
        throw new Error(readFileSync(output, 'utf8'), { cause: err })
      } finally {
        closeSync(src)
        closeSync(dest)
      }
      return readFileSync(output, 'utf8')
    }
    const dir = join(cwd, 'Library/Application Support/Flow')
    const digest = (file: string) =>
      createHash('sha256')
        .update(readFileSync(join(cwd, file)))
        .digest('hex')
    const fixture = (name: string, text: string) =>
      writeFileSync(join(cwd, name), text, { mode: 0o700 })
    mkdirSync(join(cwd, 'scripts'))
    mkdirSync(join(cwd, 'dist'))
    mkdirSync(join(cwd, 'bin'))
    fixture('dist/index.html', 'Editor')
    copyFileSync('Open-Flow.command', join(cwd, 'Open-Flow.command'))
    copyFileSync('Start-Flow.command', join(cwd, 'Start-Flow.command'))
    const ai = 'scripts/Start-Flow-AI.command'
    const decision = 'scripts/Start-Flow-D1.command'
    copyFileSync(ai, join(cwd, ai))
    copyFileSync(decision, join(cwd, decision))
    mkdirSync(join(cwd, 'llama-b13171'))
    fixture('llama-b13171/llama-server', '#!/bin/bash\necho "Launched $*"\n')
    execFileSync('tar', ['-czf', 'llama.tar.gz', 'llama-b13171'], { cwd, stdio: 'inherit' })
    fixture('model', 'sample')
    fixture('projector', 'media')
    fixture('decision', 'tiny decision fixture')

    // Replace only the platform probe, network transport and checksums in a
    // disposable copy. No real AI, network, Mac binaries or vaults are used.
    const helper = readFileSync('scripts/install-mac.sh', 'utf8')
      .replace(/^llama_sha=.*$/m, 'llama_sha=' + digest('llama.tar.gz'))
      .replace(/^model_sha=.*$/m, 'model_sha=' + digest('model'))
      .replace(/^projector_sha=.*$/m, 'projector_sha=' + digest('projector'))
      .replace(/^d1_sha=.*$/m, 'd1_sha=' + digest('decision'))
    fixture(
      'scripts/install-mac.sh',
      helper +
        `
uname() { if [[ "$1" = -s ]]; then echo Darwin; else echo arm64; fi; }
curl() {
  until [[ "$1" = --output ]]; do shift; done
  echo "$3" >> "$HOME/requests"
  case "$3" in
    https://github.com/ggml-org/llama.cpp/*) cp llama.tar.gz "$2" ;;
    https://huggingface.co/LiquidAI/*/mmproj-*) cp projector "$2" ;;
    https://huggingface.co/LiquidAI/*/LFM3-*) cp model "$2" ;;
    https://huggingface.co/LiquidAI/d1-2B-GGUF/*/d1-2B-Q4_K_M.gguf) cp decision "$2" ;;
    *) return 1 ;;
  esac
}
`,
    )
    const open = (args?: string[], input?: string) => launch('Open-Flow.command', args, input)
    const downloads = () => readFileSync(join(cwd, 'requests'), 'utf8').trim().split('\n')
    const launcher = 'bin/flow-darwin-arm64'
    assert.throws(() => open(['--ensemble']), /native Flow launcher is missing/)
    assert.throws(() => launch('Start-Flow.command'), /build-launcher\.sh/)
    fixture(launcher, '#!/bin/bash\necho "Native Flow $*"\n')
    chmodSync(join(cwd, launcher), 0o600)
    assert.throws(() => open(['--with-ai']), /not executable/)
    assert(!existsSync(dir))
    chmodSync(join(cwd, launcher), 0o700)
    const first = open([], 'n\n')
    assert.match(first, /offline with no downloads/)
    assert.match(first, /Native Flow --open\n$/)
    const saved = join(dir, 'start-mode')
    const originalModeFile = statSync(saved)
    assert.equal(open(), 'Native Flow --open\n')
    assert.equal(statSync(saved).ino, originalModeFile.ino)
    writeFileSync(saved, 'editor --with-ai')
    assert.throws(() => open(), /Invalid saved choice/)
    assert.equal(launch('Start-Flow.command'), 'Native Flow --open\n')
    assert(!existsSync(join(cwd, 'requests')))
    fixture('projector', 'bad download')
    assert.match(open(['--with-ai']), /AI installation failed/)
    assert.equal(existsSync(join(dir, 'Models/mmproj.gguf')), false)
    assert.equal(downloads().length, 3)
    fixture('projector', 'media')
    assert.match(open(['--with-ai']), /Native Flow --open --with-ai/)
    assert.equal(open(), 'Native Flow --open --with-ai\n')
    assert.equal(downloads().length, 4)
    assert.match(
      launch(ai, ['--managed']),
      /--host 127.0.0.1 --port 8080 .*--offline --no-agent --no-ui .* -c 8192/,
    )
    assert.throws(() => launch(decision, ['--managed']), /Local d1 is unavailable/)
    const d1Model = join(dir, 'Models/d1-2B-Q4_K_M.gguf')
    assert.equal(existsSync(d1Model), false)
    fixture('decision', 'bad download')
    const fallback = open(['--ensemble'])
    assert.match(fallback, /d1 installation failed/)
    assert.match(fallback, /Native Flow --open --with-ai/)
    assert.equal(existsSync(d1Model), false)
    assert.equal(open(), 'Native Flow --open --with-ai\n')
    assert.equal(downloads().length, 5)
    fixture('decision', 'tiny decision fixture')
    rmSync(join(dir, 'start-mode'))
    const ensemble = /Native Flow --open --ensemble/
    assert.match(open([], 'e\n'), ensemble)
    assert.equal(launch('Start-Flow.command'), 'Native Flow --open\n')
    assert.match(open(), ensemble)
    assert.match(open(['--ensemble']), ensemble)
    assert.equal(downloads().length, 6)
    const command = launch(decision, ['--managed'])
    assert.match(command, /--host 127.0.0.1 --port 8087 --alias d1-2b/)
    assert.match(command, /--offline --no-agent --no-ui --cors-origins http:\/\/127.0.0.1:4173/)
    assert.match(command, /--parallel 1 --cache-ram 0 -b 8192 -ub 8192 -t 4 -c 8192 -lv 2/)
    rmSync(join(dir, 'start-mode'))
    assert.match(open([], 'y\n'), /Native Flow --open --with-ai/)
    assert.doesNotMatch(open(), /--ensemble/)
    const settings = join(dir, 'runtime.env')
    writeFileSync(settings, 'CONTEXT=16384\nTHREADS=8')
    assert.match(launch(ai, ['--managed']), /-c 16384 -lv 2 -t 8/)
    assert.match(launch(decision, ['--managed']), /-t 8 -c 8192/)

    // Simulate an existing installation from before the rename. Both model
    // launchers and setup must use the same files without moving them.
    const legacy = join(cwd, 'Library/Application Support/Dayleaf')
    renameSync(dir, legacy)
    assert.equal(open(), 'Native Flow --open --with-ai\n')
    assert.match(open(['--ensemble']), ensemble)
    assert.match(launch(ai, ['--managed']), /-c 16384 -lv 2 -t 8/)
    assert.match(launch(decision, ['--managed']), /-t 8 -c 8192/)
    assert.equal(downloads().length, 6)
    assert(!existsSync(dir))

    // A new Flow directory takes precedence without mixing model paths.
    mkdirSync(dir)
    writeFileSync(saved, 'editor\n')
    assert.equal(open(), 'Native Flow --open\n')
    assert.throws(() => launch(decision, ['--managed']), /Local d1 is unavailable/)
    assert.equal(readFileSync(join(legacy, 'start-mode'), 'utf8'), 'ensemble\n')
    renameSync(dir, join(cwd, 'fresh install'))
    renameSync(legacy, dir)

    writeFileSync(settings, 'THREADS=$(touch "$HOME/unsafe")\n')
    assert.throws(() => launch(ai, ['--managed']), /Invalid setting/)
    assert.throws(() => launch(decision, ['--managed']), /Invalid setting/)
    assert.equal(existsSync(join(cwd, 'unsafe')), false)
    writeFileSync(join(dir, 'Models/model.gguf'), 'local change')
    assert.throws(() => launch(ai, ['--managed']), /Unexpected SHA-256/)
    writeFileSync(settings, '')
    writeFileSync(d1Model, 'local change')
    assert.throws(() => launch(decision, ['--managed']), /Unexpected SHA-256/)
    assert.equal(open(['--editor-only']), 'Native Flow --open\n')
    // Simulate unavailable and compatible developer installations without
    // starting a real server or depending on this machine's Node version.
    const verify = 'Verify-Apple-Silicon.command'
    fixture(
      verify,
      readFileSync(verify, 'utf8').replace(/^export PATH=.*$/m, 'export PATH="$HOME/bin:$PATH"'),
    )
    fixture('bin/node', '#!/bin/bash\nexit 1\n')
    assert.throws(
      () => launch(verify),
      /optional developer verification needs native Apple Silicon Node\.js 24/,
    )
    assert.equal(open(), 'Native Flow --open\n')
    fixture('bin/node', '#!/bin/bash\nif [[ "$1" != -e ]]; then echo "Developer $*"; fi\n')
    assert.equal(launch(verify), 'Developer scripts/verify-ai.mjs\n')
    assert.equal(downloads().length, 6)
    assert(downloads().every((url) => /^https:\/\/(github\.com|huggingface\.co)\//.test(url)))
  },
)
