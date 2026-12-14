import { useEffect, useRef, useState } from 'react'
import {
  defaultObsidian,
  previewOutline,
  revokeObsidian,
  scopeIssue,
  type ObsidianConfig,
} from './obsidian'
import './obsidian.css'

type Props = { config: ObsidianConfig; setConfig: (c: ObsidianConfig) => void }
export default function ObsidianSettings({ config: c, setConfig }: Props) {
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  function update(change: Partial<ObsidianConfig>) {
    revokeObsidian(c)
    pending.current?.abort()
    setBusy(false)
    setPreview('')
    setError('')
    setConfig(change.enabled === false ? { ...defaultObsidian } : { ...c, ...change })
  }
  async function check() {
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setPreview('')
    setError('')
    try {
      const text = await previewOutline(c, controller.signal)
      if (!controller.signal.aborted) setPreview(text)
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const issue = scopeIssue(c)
  return (
    <section className="settings obsidian-settings" aria-label="Obsidian MCP">
      <div className="sectionhead">Obsidian MCP</div>
      <label>
        <input
          type="checkbox"
          checked={c.enabled}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
        Allow read requests for one note
      </label>
      {!c.enabled ? (
        <p>Off. Opening a vault works independently.</p>
      ) : (
        <>
          <p>
            Use Obsidian’s Local REST API plugin with HTTP enabled on this Mac. Check the port
            before entering a key. The plugin key may allow writes. Flow requests reads only.
          </p>
          <label>
            Port on 127.0.0.1
            <input
              type="number"
              className="field"
              min="1024"
              max="65535"
              value={c.port || ''}
              onChange={(e) => update({ port: +e.target.value })}
            />
          </label>
          <label>
            MCP path
            <input
              className="field"
              spellCheck={false}
              value={c.path}
              onChange={(e) => update({ path: e.target.value })}
            />
          </label>
          <label>
            Plugin API key
            <input
              className="field"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={c.token}
              onChange={(e) => update({ token: e.target.value })}
            />
          </label>
          <label>
            Note in vault
            <input
              className="field"
              autoComplete="off"
              spellCheck={false}
              value={c.note}
              placeholder="Projects/Launch.md"
              onChange={(e) => update({ note: e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={c.readBody}
              onChange={(e) => update({ readBody: e.target.checked })}
            />
            Include note text alongside headings
          </label>
          <p role="status">
            {issue || (
              <>
                Only <strong>{c.note}</strong> is available. Each read needs your approval. The
                local model may receive up to 6,000 characters of{' '}
                {c.readBody ? 'text or headings' : 'headings'} per request.
              </>
            )}
          </p>
          <button type="button" className="link" disabled={!!issue || busy} onClick={check}>
            {busy ? 'Reading…' : 'Preview headings in Settings'}
          </button>
          {error && <p role="alert">{error}</p>}
          {preview && <pre tabIndex={0}>{preview}</pre>}
          <p>
            Kept in memory for this tab. Switch off to clear the key and note path. Preview stays
            here.
          </p>
        </>
      )}
    </section>
  )
}
