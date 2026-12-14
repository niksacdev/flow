import { app, BrowserWindow, dialog, ipcMain, Menu, session, systemPreferences } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Setup, isMode } from './setup.ts'
import { editorAssets, origin, transport } from './transport.ts'

const page = origin + '/'
const trusted = (url?: string) => url === page || url === origin

// The application owns the renderer origin, even when another app is
// listening on 4173. There is no separate browser or server to keep open.
async function openFlow() {
  const profile = app.getPath('userData')
  const current = join(profile, 'Models')
  const legacy = join(app.getPath('appData'), 'Dayleaf', 'Models')
  const win = new BrowserWindow({
    title: 'Flow',
    width: 1260,
    height: 842,
    minWidth: 760,
    minHeight: 560,
    show: false,
    backgroundColor: '#100f1b',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
      webviewTag: false,
    },
  })
  const web = win.webContents
  const models = new Setup({
    directory: !existsSync(current) && existsSync(legacy) ? legacy : current,
    binary: join(process.resourcesPath, 'llama', 'llama-server'),
    profile,
    publish(state) {
      if (win.isDestroyed()) return
      win.setProgressBar(
        state.stage === 'downloading' && state.total ? (state.completed ?? 0) / state.total : -1,
      )
      if (trusted(web.getURL())) web.send('setup:change', state)
    },
  })
  const ses = session.defaultSession
  const assets = editorAssets(join(app.getAppPath(), 'dist'))
  ses.protocol.handle(
    'http',
    transport(assets, (port) => models.credential(port)),
  )
  ses.protocol.handle('https', () => new Response(null, { status: 403 }))
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (e) => e.preventDefault())
  web.on('will-attach-webview', (e) => e.preventDefault())
  web.on('will-prevent-unload', (event) => {
    const result = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Keep writing', 'Discard and quit'],
      defaultId: 0,
      cancelId: 0,
      message: 'There are unsaved changes.',
      detail: 'Return to your page to save them before quitting Flow.',
    })
    if (result === 1) event.preventDefault()
  })

  const permitted = new Set([
    'fileSystem',
    'clipboard-sanitized-write',
    'notifications',
    'loopback-network',
  ])
  ses.setPermissionCheckHandler((contents, permission, requesting, details) => {
    if (contents !== web || !trusted(requesting) || !trusted(web.getURL())) return false
    if (permission === 'media') return details.mediaType === 'audio'
    return permitted.has(permission)
  })
  ses.setPermissionRequestHandler((contents, permission, allow, details) => {
    if (contents !== web || !trusted(details.requestingUrl) || !trusted(web.getURL()))
      return allow(false)
    if (permission === 'media') {
      if (
        !('mediaTypes' in details) ||
        details.mediaTypes?.length !== 1 ||
        details.mediaTypes[0] !== 'audio'
      )
        return allow(false)
      if (process.platform === 'darwin') {
        void systemPreferences.askForMediaAccess('microphone').then(allow, () => allow(false))
        return
      }
      return allow(true)
    }
    allow(permitted.has(permission))
  })
  // Do not delegate URLs, file paths, arguments or general IPC to the page.
  const actions = {
    status: () => models.state,
    choose: (value: unknown) => {
      if (!isMode(value)) throw Error('Choose a supported model.')
      models.choose(value)
    },
    cancel: () => models.cancel(),
  }
  for (const [name, action] of Object.entries(actions)) {
    ipcMain.handle('setup:' + name, (event, arg: unknown) => {
      if (event.sender !== web || event.senderFrame !== web.mainFrame || !trusted(web.getURL()))
        throw Error('Untrusted setup request.')
      return action(arg)
    })
  }
  app.on('second-instance', () => {
    if (!win.isDestroyed()) {
      win.restore()
      win.show()
      win.focus()
    }
  })
  app.on('activate', () => {
    if (!win.isDestroyed()) win.show()
  })
  app.on('window-all-closed', () => app.quit())
  let shuttingDown = false
  app.on('will-quit', (event) => {
    if (shuttingDown) return
    event.preventDefault()
    shuttingDown = true
    void models.shutdown().finally(() => setImmediate(() => app.quit()))
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Flow',
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  )
  models.restore()
  await win.loadURL(page)
  win.show()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  void app
    .whenReady()
    .then(openFlow)
    .catch(() => {
      dialog.showErrorBox(
        'Flow could not start',
        'Check that Flow was copied into Applications and reopen it.',
      )
      app.quit()
    })
}
