import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { packager } from '@electron/packager'
import { flipFuses, FuseV1Options as Fuse, FuseVersion } from '@electron/fuses'

const work = process.argv[2]
const { version } = JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8'))
const [output] = await packager({
  dir: '.desktop/app',
  name: 'Flow',
  out: work,
  platform: 'darwin',
  arch: 'arm64',
  appBundleId: 'io.github.niksacdev.flow',
  appCategoryType: 'public.app-category.productivity',
  electronVersion: version,
  electronZipDir: work,
  icon: join(work, 'Flow.icns'),
  extendInfo: {
    LSMinimumSystemVersion: '13.5',
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    NSMicrophoneUsageDescription:
      'Flow uses the microphone when you choose to dictate or give a voice command.',
  },
  // The build already bundles all application code. Ship only that tree.
  prune: false,
  asar: true,
  asarIntegrityDigest: true,
})

// Sign only after modifying the framework and installing the runtime.
await flipFuses(join(output, 'Flow.app'), {
  version: FuseVersion.V1,
  [Fuse.RunAsNode]: false,
  [Fuse.EnableNodeOptionsEnvironmentVariable]: false,
  [Fuse.EnableNodeCliInspectArguments]: false,
  [Fuse.EnableEmbeddedAsarIntegrityValidation]: true,
  [Fuse.OnlyLoadAppFromAsar]: true,
  [Fuse.GrantFileProtocolExtraPrivileges]: false,
})
