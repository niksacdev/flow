import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListChecks,
  Quote,
  Sparkles,
  Plus,
  Check,
  Code2,
  Link2,
  ImageOff,
} from 'lucide-react'
import { tags, restoreWiki } from './context'
import type { Note } from './types'
import { tagLine } from './demo'
type Props = {
  note: Note
  edit: (patch: Partial<Note>) => void
  raw: boolean
  rich: () => void
  addTag: () => void
  searchTag: (t: string) => void
  ask: (text: string) => void
  cover: boolean
  hideCover: () => void
  follow: (target: string) => void
}
export default function EditorView(p: Props) {
  const { note, raw, edit } = p
  const title = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!note.title) title.current?.focus()
  }, [note.id])
  const { header, content } = tagLine(note.body)
  return (
    <article className={'page' + (!p.cover ? ' plain' : '')}>
      {p.cover && (
        <div className="cover">
          <button onClick={p.hideCover}>
            <ImageOff size={14} />
            Remove cover
          </button>
        </div>
      )}
      <input
        className="title"
        ref={title}
        aria-label="Note title"
        placeholder="Untitled"
        value={note.title}
        onChange={(e) => edit({ title: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') document.querySelector<HTMLElement>('.ProseMirror,.raw')?.focus()
        }}
      />
      <div className="chips">
        {tags(note.body).map((tag, i) => (
          <button className={'chip shade' + (i % 4)} key={tag} onClick={() => p.searchTag(tag)}>
            <span>#</span>
            {tag}
          </button>
        ))}
        <button className="tiny" title="Add tag" aria-label="Add tag" onClick={p.addTag}>
          <Plus size={15} />
        </button>
      </div>
      {raw ? (
        <>
          <div className="hint">
            <Code2 size={15} /> Markdown source
            <div className="flex" />
            <button className="link" onClick={p.rich}>
              Rich editor
            </button>
          </div>
          <textarea
            aria-label="Markdown source"
            className="raw"
            onKeyDown={(e) => {
              if (
                (e.metaKey || e.ctrlKey) &&
                e.key.toLowerCase() === 'j' &&
                e.currentTarget.selectionEnd > e.currentTarget.selectionStart
              ) {
                e.preventDefault()
                e.stopPropagation()
                p.ask(note.body.slice(e.currentTarget.selectionStart, e.currentTarget.selectionEnd))
              }
            }}
            value={note.body}
            onChange={(e) => edit({ body: e.target.value })}
          />
        </>
      ) : (
        <Rich
          body={content}
          change={(body) => edit({ body: header + body })}
          ask={p.ask}
          follow={p.follow}
        />
      )}
    </article>
  )
}
export const actions = [
  { name: 'Bold', icon: Bold, run: (e: Editor) => e.chain().focus().toggleBold().run() },
  { name: 'Italic', icon: Italic, run: (e: Editor) => e.chain().focus().toggleItalic().run() },
  {
    name: 'Heading',
    icon: Heading2,
    run: (e: Editor) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    name: 'Bullet list',
    icon: List,
    run: (e: Editor) => e.chain().focus().toggleBulletList().run(),
  },
  {
    name: 'Checklist',
    icon: ListChecks,
    run: (e: Editor) => e.chain().focus().toggleTaskList().run(),
  },
  { name: 'Quote', icon: Quote, run: (e: Editor) => e.chain().focus().toggleBlockquote().run() },
  {
    name: 'Note link',
    icon: Link2,
    run: (e: Editor) => {
      const { from, to } = e.state.selection
      e.chain()
        .focus()
        .insertContent('[[' + e.state.doc.textBetween(from, to) + ']]')
        .run()
    },
  },
]
function Rich({
  body,
  change,
  ask,
  follow,
}: {
  body: string
  change: (s: string) => void
  ask: (s: string) => void
  follow: (s: string) => void
}) {
  const update = useRef(change)
  update.current = change
  const current = useRef(body)
  const [slash, setSlash] = useState(false)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false, linkOnPaste: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown,
      Placeholder.configure({ placeholder: 'Start writing, or type / for commands…' }),
    ],
    content: body,
    contentType: 'markdown',
    editorProps: {
      attributes: { 'aria-label': 'Note body', role: 'textbox', 'aria-multiline': 'true' },
      handleKeyDown(_, e) {
        if (e.key === 'Escape') setSlash(false)
      },
    },
    onUpdate({ editor }) {
      const text = restoreWiki(editor.getMarkdown())
      current.current = text
      update.current(text)
      setSlash(editor.state.selection.$from.parent.textContent === '/')
    },
    onBlur() {
      setSlash(false)
    },
  })
  useEffect(() => {
    if (editor && current.current !== body) {
      current.current = body
      editor.commands.setContent(body, { contentType: 'markdown', emitUpdate: false })
    }
  }, [editor, body])
  if (!editor) return null
  const select = () => {
    const { from, to } = editor.state.selection
    ask(editor.state.doc.textBetween(from, to, '\n'))
  }
  return (
    <div
      className="rich"
      onClick={(e) => {
        if (
          !(e.target instanceof HTMLElement) ||
          !e.target.closest('.ProseMirror') ||
          !editor.state.selection.empty
        )
          return
        const pos = editor.view.posAtCoords({ left: e.clientX, top: e.clientY })
        if (!pos || pos.pos > editor.state.doc.content.size) return
        const at = editor.state.doc.resolve(pos.pos)
        for (const m of at.parent.textContent.matchAll(/\[\[([^\]]+)\]\]/g)) {
          if (m.index <= at.parentOffset && at.parentOffset < m.index + m[0].length) {
            follow(m[1])
            break
          }
        }
      }}
    >
      <BubbleMenu editor={editor} className="bubble">
        {actions.map((a) => (
          <button key={a.name} title={a.name} aria-label={a.name} onClick={() => a.run(editor)}>
            <a.icon size={16} />
          </button>
        ))}
        <button title="Ask about selection" onClick={select}>
          <Sparkles size={16} />
          Ask
        </button>
      </BubbleMenu>
      <EditorContent editor={editor} />
      {slash && (
        <div className="slash pop" onMouseDown={(e) => e.preventDefault()}>
          {actions.slice(2).map((a) => (
            <button
              key={a.name}
              onClick={() => {
                editor.commands.deleteRange({
                  from: editor.state.selection.from - 1,
                  to: editor.state.selection.from,
                })
                a.run(editor)
                setSlash(false)
              }}
            >
              <a.icon size={16} />
              {a.name}
            </button>
          ))}
          <button onClick={() => setSlash(false)}>
            <Check size={16} />
            Keep slash
          </button>
        </div>
      )}
    </div>
  )
}
