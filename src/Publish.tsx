import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import DOMPurify from 'dompurify'
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  LockKeyhole,
  Newspaper,
  X,
} from 'lucide-react'
import type { Note } from './types'
import { jekyllPost, localDate, privateDefaults, renderPost, slugFor } from './publication'
import './publish.css'

type Props = { mount: (n: HTMLDivElement | null) => void; note: Note; onClose: () => void }

const options = [
  ['wiki', 'Linked lines'],
  ['tags', 'Tags'],
  ['tasks', 'Task lines'],
  ['links', 'Web links'],
] as const

export default function Publish({ mount, note, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const [github, setGithub] = useState(false)
  const [headline, setHeadline] = useState(note.title)
  const [draft, setDraft] = useState(note.body)
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(localDate)
  const [slug, setSlug] = useState<string | null>(null)
  const [include, setInclude] = useState(privateDefaults)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    setSuccess('')
    setError('')
  }, [github, headline, date, slug, include, draft])

  const html = useMemo(
    () =>
      DOMPurify.sanitize(renderPost(draft, include), {
        ALLOWED_TAGS: [
          'p',
          'br',
          'hr',
          'a',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'strong',
          'em',
          'del',
          'code',
          'pre',
          'ol',
          'ul',
          'li',
          'blockquote',
          'table',
          'thead',
          'tbody',
          'tr',
          'th',
          'td',
        ],
        ALLOWED_ATTR: ['href'],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      }),
    [draft, include],
  )
  const hasBody = /\S/.test(html.replace(/<[^>]+>/g, ''))
  const base = slug ?? (slugFor(headline) || 'post')
  const ready =
    !editing && !busy && hasBody && !!headline.trim() && (!github || (!!date && !!slugFor(base)))

  async function copy(titleOnly: boolean) {
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      if (titleOnly) await navigator.clipboard.writeText(headline.trim())
      else
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([preview.current!.innerText], { type: 'text/plain' }),
          }),
        ])
      setSuccess(titleOnly ? 'Headline copied' : 'Body copied. Paste into a Substack draft.')
    } catch {
      if (titleOnly) dialog.current?.querySelector('input')?.select()
      else if (preview.current) {
        const selection = window.getSelection()
        const range = document.createRange()
        range.selectNodeContents(preview.current!)
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setError('Clipboard unavailable. Copy the selection manually.')
    } finally {
      setBusy(false)
    }
  }

  function download() {
    setError('')
    setSuccess('')
    try {
      const post = jekyllPost(headline, html, date, base)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(
        new Blob([post.content], { type: 'text/markdown;charset=utf-8' }),
      )
      link.download = post.filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      setSuccess('Add the downloaded post to your _posts folder.')
    } catch {
      setError('Check the headline, date and filename.')
    }
  }

  return createPortal(
    <dialog
      className="hl-publish"
      ref={dialog}
      aria-labelledby="hl-publish-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className="hl-publish-wrap">
        <header>
          <h2 id="hl-publish-title">Prepare to publish</h2>
          <button className="hl-publish-icon" aria-label="Close publish dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="hl-publish-scroll">
          <div role="group" aria-label="Destination" className="hl-publish-modes">
            <button aria-pressed={!github} onClick={() => setGithub(false)}>
              <Newspaper size={16} /> Substack
            </button>
            <button aria-pressed={github} onClick={() => setGithub(true)}>
              <BookOpen size={16} /> GitHub Pages
            </button>
          </div>
          <p className="hl-publish-hint">
            {github
              ? 'Download a Jekyll post and add it to the _posts folder in your site repository.'
              : 'Copy the headline and formatted body separately into your Substack draft.'}
          </p>
          <div className="hl-publish-fields">
            <label>
              Headline
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Post title"
              />
            </label>
            {!github && (
              <button
                className="hl-publish-icon"
                disabled={!headline.trim() || busy}
                aria-label="Copy headline"
                title="Copy headline"
                onClick={() => copy(true)}
              >
                {success.startsWith('Headline') ? <Check size={16} /> : <Copy size={16} />}
              </button>
            )}
          </div>
          {github && (
            <div className="hl-publish-fields hl-publish-date">
              <label>
                Post date
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                Slug
                <input
                  value={base}
                  onChange={(e) => setSlug(e.target.value)}
                  onBlur={() => setSlug(slugFor(base) || null)}
                />
              </label>
            </div>
          )}
          <details className="hl-publish-options">
            <summary>
              <LockKeyhole size={14} />
              {Object.values(include).some(Boolean)
                ? 'Review included details'
                : 'Privacy filters on'}
              <ChevronDown size={15} />
            </summary>
            <p>
              Check for sensitive text. Lines with note links are hidden unless included, then only
              the labels appear. Embeds and frontmatter are omitted.
            </p>
            <div>
              {options.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={include[key]}
                    onChange={(e) => setInclude({ ...include, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </details>
          <div className="hl-publish-caption">
            {editing ? 'Draft before filters' : 'Body preview'}
            <button onClick={() => setEditing(!editing)}>
              {editing ? 'Preview' : 'Edit draft'}
            </button>
          </div>
          {editing ? (
            <>
              <textarea
                aria-label="Draft before filters"
                rows={10}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <p className="hl-publish-hint">
                These edits only affect this export. Closing discards the draft.
              </p>
            </>
          ) : (
            <div
              className="hl-publish-preview"
              ref={preview}
              onClick={(e) => e.preventDefault()}
              onAuxClick={(e) => e.preventDefault()}
              dangerouslySetInnerHTML={{
                __html: hasBody ? html : '<p>No text left to export. Review your filters.</p>',
              }}
            />
          )}
        </div>
        <footer>
          <span role="status" className={error ? 'hl-publish-error' : ''}>
            {error || success || 'Nothing is posted online.'}
          </span>
          {editing ? (
            <button className="hl-publish-action" onClick={() => setEditing(false)}>
              Review post
            </button>
          ) : (
            <button
              disabled={!ready}
              className="hl-publish-action"
              onClick={() => (github ? download() : copy(false))}
            >
              {github ? (
                <>
                  <Download size={16} /> Download post
                </>
              ) : (
                <>
                  <Copy size={16} /> Copy body
                </>
              )}
            </button>
          )}
        </footer>
        <div className="voice-mount" ref={mount} />
      </div>
    </dialog>,
    document.body,
  )
}
