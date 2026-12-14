export type DesktopMode = 'omni' | 'ensemble' | 'off'

export type DesktopState = {
  stage:
    'choose' | 'checking' | 'downloading' | 'verifying' | 'starting' | 'ready' | 'error' | 'off'
  mode: DesktopMode
  file?: string
  completed?: number
  total?: number
  error?: string
}

export type DesktopBridge = {
  status(): Promise<DesktopState>
  choose(mode: DesktopMode): Promise<void>
  cancel(): Promise<void>
  subscribe(callback: (state: DesktopState) => void): () => void
}

declare global {
  interface Window {
    flowDesktop?: DesktopBridge
  }
}
