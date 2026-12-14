// Electron's sandboxed preload supports only its restricted CommonJS loader.
import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge, DesktopState } from '../src/desktop.ts'

const bridge: DesktopBridge = {
  status: () => ipcRenderer.invoke('setup:status'),
  choose: (mode) => ipcRenderer.invoke('setup:choose', mode),
  cancel: () => ipcRenderer.invoke('setup:cancel'),
  subscribe(callback) {
    const onEvent = (_: unknown, value: DesktopState) => callback(value)
    ipcRenderer.on('setup:change', onEvent)
    return () => ipcRenderer.removeListener('setup:change', onEvent)
  },
}
contextBridge.exposeInMainWorld('flowDesktop', bridge)
