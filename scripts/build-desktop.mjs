import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const app = join(root, '.desktop/app')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
// Never package a source checkout, a local profile or a stale build.
rmSync(app, { recursive: true, force: true })
mkdirSync(app, { recursive: true })
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', 'desktop/tsconfig.json'], {
  cwd: root,
  stdio: 'inherit',
})
cpSync(join(root, 'dist'), join(app, 'dist'), { recursive: true })
cpSync(join(root, 'LICENSE'), join(app, 'LICENSE'))
cpSync(join(root, 'docs/THIRD-PARTY.txt'), join(app, 'THIRD-PARTY.txt'))
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify({
    name: 'flow',
    productName: 'Flow',
    version,
    type: 'module',
    main: 'desktop/main.js',
  }),
)
