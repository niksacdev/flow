import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useDeferredValue,
  useSyncExternalStore,
  lazy,
  Suspense,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileDown,
  Folder,
  FolderOpen,
  FolderPlus,
  Image,
  ListTodo,
  LockKeyhole,
  Network,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  Upload,
  X,
  Code2,
  PencilLine,
  Save,
  Copy,
  Trash2,
  Tags,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource/lora/latin-600.css'
import './style.css'
import type { Note } from './types'
import { demo, Glyph, tagLine } from './demo'
import { related, tags, tasks, resolveLink } from './context'
import { openVault, type Vault } from './vault'
import { type Panel } from './LocalSettings'
import { preferenceKey, readPreferences, decisionRoute, type Run } from './local'
import { defaultObsidian, revokeObsidian } from './obsidian'
import EditorView from './Editor'
import Voice from './Voice'
import type { PageOptions } from './Notebook'
import ProfileSetup, { loadProfile, profileKey } from './Profile'
import { readVocabulary, saveVocabulary, type Vocabulary } from './vocabulary'
import type { VoiceCommand } from './voiceCommands'
import Assistant, { Graph } from './Assistant'
import { Modal, Settings as SettingsPanel, SearchBox, TaskList, taskKey } from './Tools'
import { DesktopSetup } from './DesktopModels'
import { observeDesktop, readyMode } from './desktopSession'
const Publish = lazy(() => import('./Publish'))
const key = 'dayleaf-personal-v1'
function load(): Note[] {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') || demo
  } catch {
    return demo
  }
}
const blank = (title = '', folder = '', body = ''): Note => ({
  id: crypto.randomUUID(),
  title,
  folder,
  body,
  icon: 'file',
})
const phone = () => window.innerWidth < 800
const compact = () => window.innerWidth < 1100
const initial = load()
function App() {
  // Recompute model defaults only when availability changes. Keep the editor
  // and explicit preferences intact throughout background installation.
  useSyncExternalStore(observeDesktop, readyMode)
  const [profile, setProfile] = useState(loadProfile)
  const [onboard, setOnboard] = useState(false)
  const [home, setHome] = useState(true)
  const [vocab, setVocab] = useState(readVocabulary)
  const [mount, setMount] = useState<HTMLDivElement | null>(null)
  const [dock, setDock] = useState<HTMLDivElement | null>(null)
  function updateVocab(v: Vocabulary) {
    setVocab(v)
    if (!saveVocabulary(v)) setMessage('Commands will last for this session only.')
  }
  function openProfile() {
    setDialog('')
    setOnboard(true)
  }
  const [notes, setNotes] = useState<Note[]>(initial)
  const [id, setId] = useState(initial[0].id)
  const note = notes.find((n) => n.id === id)!
  const [vault, setVault] = useState<Vault>()
  const [opening, setOpening] = useState(false)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<Note>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [left, setLeft] = useState(!phone())
  const [right, setRight] = useState(!compact())
  useEffect(() => {
    const small = matchMedia('(max-width:799px)'),
      narrow = matchMedia('(max-width:1099px)')
    const sidebar = () => setLeft(!small.matches)
    const assist = () => setRight(!narrow.matches)
    small.addEventListener('change', sidebar)
    narrow.addEventListener('change', assist)
    return () => {
      small.removeEventListener('change', sidebar)
      narrow.removeEventListener('change', assist)
    }
  }, [])
  const [folders, setFolders] = useState<string[]>([])
  const [session, setSession] = useState(0)
  const [opened, setOpened] = useState<string[]>([])
  const [dialog, setDialog] = useState('')
  const [menu, setMenu] = useState(false)
  const [query, setQuery] = useState('')
  const [undo, setUndo] = useState<{ before: Note; after: string }>()
  function append(text: string) {
    const body = note.body + '\n\n' + text
    setUndo({ before: note, after: body })
    edit({ body })
    setMessage('Added to ' + (note.title || 'note'))
  }
  const [selection, setSelection] = useState('')
  const [config, setConfig] = useState(readPreferences)
  const [obsidian, setObsidian] = useState(defaultObsidian)
  const [panel, setPanel] = useState<Panel>('Workspace')
  const [runs, setRuns] = useState<Run[]>([])
  const activeSession = useRef(session)
  activeSession.current = session
  const recording = useRef(config.geek)
  recording.current = config.geek
  const runEpoch = useRef(0)
  function clearHistory() {
    runEpoch.current++
    setRuns([])
  }
  const epoch = runEpoch.current
  function trace(run: Run) {
    if (!recording.current || epoch !== runEpoch.current || activeSession.current !== session)
      return
    setRuns((prev) => [run, ...prev.filter((item) => item.id !== run.id)].slice(0, 12))
  }
  useEffect(() => {
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(config))
    } catch {
      setMessage('Model preferences will last for this session only.')
    }
  }, [config])
  const [raw, setRaw] = useState(false)
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('dayleaf-covers') || '[]')
    } catch {
      return []
    }
  })
  useEffect(() => {
    if (!vault)
      try {
        localStorage.setItem('dayleaf-covers', JSON.stringify(hidden))
      } catch {}
  }, [hidden, vault])
  const [history, setHistory] = useState([id])
  const [index, setIndex] = useState(0)
  const [notifications, setNotifications] = useState(false)
  const [reminder, setReminder] = useState(false)
  const seen = useRef(new Set<string>())
  const later = useDeferredValue(notes)
  const deferred =
    later.length === notes.length && !later.some((n, i) => n.id !== notes[i].id) ? later : notes
  const allTasks = useMemo(() => deferred.flatMap(tasks), [deferred])
  const [snapshot, setSnapshot] = useState({ id, notes, vault })
  useEffect(() => {
    if (snapshot.id !== id || snapshot.vault !== vault) {
      setSnapshot({ id, notes, vault })
      return
    }
    const timer = setTimeout(() => setSnapshot({ id, notes, vault }), 220)
    return () => clearTimeout(timer)
  }, [notes, id, vault])
  const connections = useMemo(
    () =>
      snapshot.id === id && snapshot.vault === vault
        ? related(
            snapshot.notes.find((n) => n.id === id)!,
            snapshot.notes,
          )
        : [],
    [snapshot, id, vault],
  )
  // Group once instead of filtering the entire vault for every open folder.
  const { starred, byFolder, groups } = useMemo(() => {
    const byFolder = new Map<string, Note[]>()
    const starred: Note[] = []
    for (const n of deferred) {
      const group = byFolder.get(n.folder)
      if (group) group.push(n)
      else byFolder.set(n.folder, [n])
      if (n.favorite) starred.push(n)
    }
    return {
      starred,
      byFolder,
      groups: [...new Set([...folders, ...byFolder.keys()])].filter(Boolean).sort(),
    }
  }, [deferred, folders])
  const [limits, showMore] = useState<Record<string, number>>({})
  function rows(list: Note[], group: string) {
    const count = limits[group] || 100
    return (
      <>
        {list.slice(0, count).map(row)}
        {list.length > count && (
          <button className="link" onClick={() => showMore({ ...limits, [group]: count + 100 })}>
            Show more ({list.length - count} left)
          </button>
        )}
      </>
    )
  }
  const cover = !hidden.includes(id) && (id === 'japan' || hidden.includes('+' + id))
  useEffect(() => {
    if (vault) return
    try {
      localStorage.setItem(key, JSON.stringify(notes))
      setError('')
    } catch {
      setError('Local storage full or unavailable. Download your note before leaving.')
    }
  }, [notes, vault])
  useEffect(() => {
    const t = setTimeout(() => setMessage(''), 4500)
    return () => clearTimeout(t)
  }, [message])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.size || error) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, error])
  useEffect(() => {
    const check = () => {
      const due = allTasks.filter(
        (t) =>
          !t.done &&
          t.remindAt &&
          new Date(t.remindAt).getTime() <= Date.now() &&
          !seen.current.has(taskKey(t) + t.remindAt),
      )
      if (due.length) {
        due.forEach((t) => seen.current.add(taskKey(t) + t.remindAt))
        setReminder(true)
        if (notifications && Notification.permission === 'granted')
          try {
            new Notification('Flow', { body: 'You have a task reminder.' })
          } catch {
            setMessage('Desktop notifications unavailable.')
          }
      }
    }
    check()
    const timer = setInterval(check, 15000)
    return () => clearInterval(timer)
  }, [allTasks, notifications])
  function modal(name: string, section: Panel = 'Workspace') {
    if (name === 'Settings') setPanel(section)
    setDialog(name)
    setMenu(false)
    if (phone()) setLeft(false)
    if (compact()) setRight(false)
    if (name === 'Tasks') setReminder(false)
  }
  function search(q = '') {
    setQuery(q)
    modal('Search notes')
  }
  function go(n: Note, pos?: number) {
    setHome(false)
    if (n.id !== id) {
      setSelection('')
      setRaw(!!vault && n.id.startsWith('vault:'))
    }
    setId(n.id)
    modal('')
    if (pos !== undefined) setIndex(pos)
    else if (id !== n.id) {
      setHistory([...history.slice(0, index + 1), n.id])
      setIndex(index + 1)
    }
    document.querySelector('.canvas')?.scrollTo(0, 0)
  }
  function back(step: number) {
    const n = notes.find((n) => n.id === history[index + step])
    if (n) go(n, index + step)
  }
  function touch(n: Note) {
    if (vault) setDirty((d) => new Set(d).add(n.id))
  }
  function edit(patch: Partial<Note>, n = note) {
    setNotes((old) => old.map((x) => (x.id === n.id ? { ...x, ...patch } : x)))
    if (!('favorite' in patch)) touch(n)
    else if (vault) setMessage('Favorites last for this vault session.')
  }
  function create(n = blank()) {
    setNotes((old) => [n, ...old])
    touch(n)
    go(n)
    if (n.folder && !opened.includes(n.folder)) setOpened([...opened, n.folder])
  }
  function daily() {
    let title = new Date().toLocaleDateString('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const n = notes.find((n) => n.title === title && n.folder === 'Daily')
    if (n) go(n)
    else create({ ...blank(title, 'Daily', '## Today\n\n'), icon: 'pen' })
  }
  function saveCapture(text: string, kind: 'note' | 'journal' | 'blog', page?: PageOptions) {
    if (!text.trim()) return
    const inline = tags(text)
    const labels = (page?.tags || (kind === 'blog' ? ['draft', 'blog'] : []))
      .filter((t) => !inline.includes(t))
      .map((t) => '#' + t)
      .join(' ')
    const header = labels ? labels + '\n\n' : ''
    if (kind === 'journal') {
      const d = new Date()
      const today = [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
      ].join('-')
      const entry =
        '## ' +
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) +
        (page?.title?.trim() ? ' · ' + page.title.trim() : '') +
        '\n\n' +
        header +
        text
      const daily = notes.find((n) => n.title === today && n.folder === 'Daily')
      if (!daily) create({ ...blank(today, 'Daily', entry), icon: 'pen' })
      else {
        const body = daily.body + '\n\n' + entry
        edit({ body }, daily)
        setUndo({ before: daily, after: body })
        go(daily)
        setMessage('Added to ' + today)
      }
      return
    }
    const blog = kind === 'blog'
    const heading = blog && !page ? /^#\s+([^\n]+)\n+/.exec(text) : null
    const title =
      (page?.title?.trim() || (heading ? heading[1] : text.split(/\s+/).slice(0, 7).join(' ')))
        .replace(/[\\/:*?"<>|#]/g, '')
        .slice(0, 88)
        .trim() || 'New thought'
    const body = header + text.slice(heading?.[0].length || 0)
    create({ ...blank(title, blog ? 'Writing' : '', body), icon: blog ? 'write' : 'file' })
  }
  function toggleCover() {
    setHidden((old) => [...old.filter((x) => x !== id && x !== '+' + id), cover ? id : '+' + id])
    setMenu(false)
  }
  function addTag(t: string) {
    const tag = t.trim().replace(/^#/, '').replace(/\s+/g, '-').toLowerCase()
    if (tags(note.body).includes(tag)) {
      setMessage('Already tagged')
      return
    }
    if (!tag || !tags('#' + tag).includes(tag)) {
      setMessage('Use letters, digits, underscores, slashes or hyphens.')
      return
    }
    const { header, content } = tagLine(note.body)
    edit({ body: [header.trim(), '#' + tag].filter(Boolean).join(' ') + '\n\n' + content })
    setDialog('')
  }
  async function save() {
    if (!vault) {
      setMessage(error || (window.flowDesktop ? 'Saved on this Mac' : 'Saved in this browser'))
      return
    }
    if (saving || !dirty.size) return
    setSaving(true)
    try {
      for (const n of notes.filter((n) => dirty.has(n.id))) {
        try {
          await vault.save(n)
        } catch (e) {
          setFailed(n)
          go(n)
          throw e
        }

        if (latest.current.find((x) => x.id === n.id) === n)
          setDirty((d) => {
            const next = new Set(d)
            next.delete(n.id)
            return next
          })
      }
      setFailed(undefined)
      setError('')
      setMessage('Saved to vault')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const latest = useRef(notes)
  latest.current = notes
  async function workspace(useVault: boolean) {
    if (dirty.size || error) {
      setMessage('Save changes or resolve the storage error first.')
      return
    }
    try {
      if (opening) return
      setOpening(true)
      const v = useVault ? await openVault() : undefined
      if (latest.current !== notes) {
        setMessage('Notes changed while opening. Please try again.')
        return
      }
      const list = v ? (v.notes.length ? v.notes : [blank()]) : load()
      clearHistory()
      revokeObsidian(obsidian)
      setObsidian(defaultObsidian)
      setSession((k) => k + 1)
      setNotes(list)
      setId(list[0].id)
      setHistory([list[0].id])
      setIndex(0)
      setOpened([])
      setFolders([])
      showMore({})
      setSelection('')
      setRaw(!!v?.notes.length)
      setHome(false)
      setVault(v)
      setUndo(undefined)
      setDialog('')
      setHidden(v ? [] : JSON.parse(localStorage.getItem('dayleaf-covers') || '[]'))
      setNotifications(false)
      seen.current.clear()
      setReminder(false)
      if (v?.skipped.length) setMessage('Skipped ' + v.skipped.length + ' files outside UTF-8.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage((e as Error).message)
    } finally {
      setOpening(false)
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(['# ' + (note.title || 'Untitled') + '\n\n' + note.body], { type: 'text/markdown' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = (note.title || 'Untitled') + '.md'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    setMenu(false)
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (!profile || onboard) return
      if (e.key === 'Escape') {
        setMenu(false)
        if (phone()) setLeft(false)
        if (compact()) setRight(false)
      }
      if (!(e.metaKey || e.ctrlKey) || dialog) return
      switch (e.key.toLowerCase()) {
        case 'k':
          e.preventDefault()
          search()
          break
        case 's':
          e.preventDefault()
          save()
          break
        case 'j':
          e.preventDefault()
          setHome(false)
          setRight((r) => !r)
          break
        case 'o':
          e.preventDefault()
          modal('Settings')
          break
        case 'enter':
          if (e.shiftKey) {
            e.preventDefault()
            create()
          }
          break
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  function row(n: Note) {
    return (
      <button
        className={'nav note' + (id === n.id ? ' active' : '')}
        key={n.id}
        onClick={() => go(n)}
      >
        <Glyph note={n} />
        <span>{n.title || 'Untitled'}</span>
        {dirty.has(n.id) && ' •'}
      </button>
    )
  }
  const graph = { note, connections, go, openTag: (t: string) => search('#' + t) }
  if (!profile || onboard)
    return (
      <ProfileSetup
        route={decisionRoute(config)}
        trace={config.geek ? trace : undefined}
        initial={profile ? { ...profile, geek: config.geek } : null}
        close={() => setOnboard(false)}
        finish={(p) => {
          try {
            localStorage.setItem(profileKey, JSON.stringify(p))
          } catch {
            setMessage('Profile will last for this session only.')
          }
          setConfig({ ...config, geek: p.geek })
          if (!p.geek) clearHistory()
          setProfile(p)
          setOnboard(false)
        }}
      />
    )
  function command({ action, value }: VoiceCommand) {
    const hide = value === 'hide'
    modal('')
    if (hide && ['graph', 'settings', 'geek', 'tasks', 'search'].includes(action)) return
    switch (action) {
      case 'settings':
        modal('Settings', (value || 'Workspace') as Panel)
        return
      case 'vault':
        modal('Settings')
        return
      case 'geek':
        modal('Settings', 'Geek mode')
        return
      case 'graph':
        modal('Knowledge graph')
        return
      case 'tasks':
        modal('Tasks')
        return
      case 'search':
        search()
        return
      case 'publish':
        modal('Publish')
        return
      case 'home':
        setHome(true)
        return
    }
    setHome(false)
    switch (action) {
      case 'notes':
      case 'sidebar':
        setLeft(!hide)
        break
      case 'assistant':
        setRight(!hide)
        break
      case 'back':
        back(-1)
        break
      case 'forward':
        back(1)
        break
      case 'focus':
        setRight(hide && !compact())
        setLeft(hide && !phone())
        break
      case 'daily':
        daily()
        break
      case 'new':
        create(blank(value))
        break
      case 'capture':
        create(
          blank(
            value
              .split(/\s+/)
              .slice(0, 7)
              .join(' ')
              .replace(/[\\/:*?"<>|]/g, '')
              .slice(0, 80) || 'Voice note',
            '',
            value,
          ),
        )
        break
      case 'append':
      case 'task':
      case 'remind':
        append(value)
        break
      case 'tag':
        addTag(value)
        break
      case 'favorite':
        edit({ favorite: !hide })
        break
      case 'source':
        setRaw(true)
        break
      case 'rich':
        if (vault) modal('Use rich editing?')
        else setRaw(false)
        break
      case 'save':
        void save()
        break
    }
  }
  return (
    <div
      className={'app' + (left ? ' left' : '') + (right ? ' right' : '')}
      onClick={() => menu && setMenu(false)}
    >
      <Voice
        key={session}
        saveCapture={saveCapture}
        home={home}
        canForward={index + 1 < history.length}
        profile={profile}
        settings={openProfile}
        note={note}
        notes={notes}
        recent={history.slice(0, index + 1).reverse()}
        mount={mount}
        dock={dock}
        dialog={dialog}
        go={go}
        run={command}
        config={config}
        trace={trace}
        reminder={reminder}
        vocab={vocab}
        updateVocab={updateVocab}
        vault={!!vault}
        error={error}
        dirty={dirty.size}
      />
      {!home && (
        <>
          {(left || right) && (
            <div
              className="overlay"
              onClick={() => {
                if (phone()) setLeft(false)
                if (compact()) setRight(false)
              }}
            />
          )}
          {left && (
            <aside className="sidebar">
              <header>
                <img src="/logo.svg" width="30" alt="" />
                <strong>Flow</strong>
                <div className="flex" />
                <button title="Hide sidebar" onClick={() => setLeft(false)}>
                  <PanelLeft size={18} />
                </button>
              </header>
              <div className="navtop">
                <button className="new primary" onClick={() => create()}>
                  <Plus size={18} />
                  New note
                </button>
                <button className="nav" onClick={() => search()}>
                  <Search />
                  Search
                  <div className="flex" />
                  <kbd>⌘ K</kbd>
                </button>
                <button className="nav" onClick={daily}>
                  <CalendarDays />
                  Daily note
                </button>
                <button className="nav" onClick={() => modal('Tasks')}>
                  <ListTodo />
                  Tasks
                  <div className="flex" />
                  {reminder && <Bell />}
                  <span className="badge">{allTasks.filter((t) => !t.done).length}</span>
                </button>
                <button className="nav" onClick={() => modal('Knowledge graph')}>
                  <Network />
                  Graph view
                </button>
              </div>
              <div className="navscroll">
                {starred.length > 0 && (
                  <>
                    <div className="label">Favorites</div>
                    {rows(starred, ':favorites')}
                  </>
                )}
                <div className="label">
                  Folders
                  <div className="flex" />
                  <button title="New folder" onClick={() => modal('New folder')}>
                    <FolderPlus size={16} />
                  </button>
                </div>
                {groups.map((f) => {
                  const isOpen = opened.includes(f)
                  return (
                    <div className="folder" key={f}>
                      <div className="line">
                        <button
                          className="nav"
                          onClick={() =>
                            setOpened(isOpen ? opened.filter((x) => x !== f) : [...opened, f])
                          }
                        >
                          {isOpen ? <FolderOpen /> : <Folder />}
                          <span>{f}</span>
                          <div className="flex" />
                          {isOpen ? <ChevronDown /> : <ChevronRight />}
                        </button>
                        <button
                          className="folderplus"
                          title={'New note in ' + f}
                          onClick={() => create(blank('', f))}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                      {isOpen && (
                        <div className="children">
                          {rows(byFolder.get(f) || [], 'folder:' + f)}
                          {!byFolder.has(f) && (
                            <button className="nav" onClick={() => create(blank('', f))}>
                              <Plus />
                              New note
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                {byFolder.has('') && <div className="label">Notes</div>}
                {rows(byFolder.get('') || [], ':root')}
              </div>
              <div className="navbottom">
                <button className="nav" onClick={() => modal('Settings')}>
                  <Settings />
                  Settings
                </button>
                <button
                  className="vault"
                  title="Workspace settings"
                  onClick={() => modal('Settings')}
                >
                  <div className="avatar">{(vault?.name || 'Personal')[0].toUpperCase()}</div>
                  <div>
                    <b>{vault?.name || 'Personal'}</b>
                    <small>
                      <LockKeyhole size={11} />
                      {vault ? 'Local vault' : 'Local workspace'}
                    </small>
                  </div>
                  <div className="flex" />
                  <ChevronDown size={15} />
                </button>
              </div>
            </aside>
          )}
          <main>
            <header className="topbar">
              {!left && (
                <button
                  title="Show sidebar"
                  onClick={() => {
                    setLeft(true)
                    if (phone()) setRight(false)
                  }}
                >
                  <PanelLeft size={18} />
                </button>
              )}
              <button className="arrows" title="Back" disabled={!index} onClick={() => back(-1)}>
                <ChevronLeft size={18} />
              </button>
              <button
                className="arrows"
                title="Forward"
                disabled={index === history.length - 1}
                onClick={() => back(1)}
              >
                <ChevronRight size={18} />
              </button>
              <div className="crumb">
                <span>{note.folder || 'Notes'}</span>
                <ChevronRight size={13} />
                <span>{note.title || 'Untitled'}</span>
              </div>
              <div className="flex" />
              {vault && dirty.size ? (
                <button className="primary" onClick={save} disabled={saving}>
                  <Save size={15} />
                  {saving ? 'Saving' : 'Save ' + dirty.size}
                </button>
              ) : (
                <div className="saved">
                  {error ? (
                    'Unsaved'
                  ) : (
                    <>
                      <Check size={14} />
                      Saved locally
                    </>
                  )}
                </div>
              )}
              <button
                title={note.favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => edit({ favorite: !note.favorite })}
              >
                <Star
                  size={18}
                  fill={note.favorite ? '#eeb755' : 'none'}
                  color={note.favorite ? '#db9c2d' : 'currentColor'}
                />
              </button>
              <button
                className="publishbutton"
                onClick={() => modal('Publish')}
                aria-label="Publish"
              >
                <Upload size={15} />
                <span>Publish</span>
              </button>
              <button title="Note options" onClick={() => setMenu(!menu)}>
                <Ellipsis size={19} />
              </button>
              {!right && (
                <button
                  title="Open assistant"
                  onClick={() => {
                    setRight(true)
                    if (phone()) setLeft(false)
                  }}
                >
                  <Sparkles size={18} color="var(--green)" />
                </button>
              )}
              {menu && (
                <div className="pop options">
                  <button
                    onClick={() => (raw && vault ? modal('Use rich editing?') : setRaw(!raw))}
                  >
                    {raw ? <PencilLine /> : <Code2 />}
                    {raw ? 'Rich editor' : 'Markdown source'}
                  </button>
                  <button onClick={toggleCover}>
                    <Image />
                    {cover ? 'Remove' : 'Add'} cover
                  </button>
                  <button onClick={() => modal('Add tag')}>
                    <Tags />
                    Add tag
                  </button>
                  <button
                    onClick={() =>
                      create({
                        ...blank(note.title + ' copy', note.folder, note.body),
                        icon: note.icon,
                      })
                    }
                  >
                    <Copy />
                    Duplicate
                  </button>
                  <button onClick={download}>
                    <FileDown />
                    Download Markdown
                  </button>
                  {!vault && (
                    <button onClick={() => modal('Delete note?')}>
                      <Trash2 />
                      Delete note
                    </button>
                  )}
                </div>
              )}
            </header>
            {error && (
              <div className="error">
                {error} <button onClick={download}>Download current note</button>
                {failed && vault && (
                  <button
                    onClick={() => {
                      const n = notes.find((n) => n.id === failed.id)!
                      go(n)
                      modal('Keep a separate copy?')
                    }}
                  >
                    Resolve
                  </button>
                )}
              </div>
            )}
            {reminder && (
              <button className="reminder" onClick={() => modal('Tasks')}>
                <Bell size={16} />
                Task reminder · Review tasks
              </button>
            )}
            <div className="canvas">
              <EditorView
                key={session + id}
                note={note}
                raw={raw}
                rich={() => (vault ? modal('Use rich editing?') : setRaw(false))}
                edit={edit}
                addTag={() => modal('Add tag')}
                searchTag={graph.openTag}
                cover={cover}
                hideCover={toggleCover}
                ask={(text) => {
                  setSelection(text)
                  setRight(true)
                }}
                follow={(target) => {
                  const n = resolveLink(note, notes, target)
                  if (n) go(n)
                  else search(target.split(/[|#]/)[0])
                }}
              />
            </div>
            <div ref={setDock} className="deck-mount" />
          </main>
          {right && (
            <Assistant
              key={session + id}
              {...graph}
              defaultTools={profile.tools}
              config={config}
              obsidian={obsidian}
              trace={trace}
              recent={runs[0]}
              diagnostics={() => modal('Settings', 'Geek mode')}
              selection={selection}
              clear={() => setSelection('')}
              addTag={addTag}
              append={append}
              close={() => {
                setRight(false)
                setSelection('')
              }}
              settings={() => modal('Settings', 'Models')}
              graph={() => modal('Knowledge graph')}
              showTasks={() => modal('Tasks')}
            />
          )}
        </>
      )}
      {dialog === 'Publish' ? (
        <Suspense fallback={<div className="toast">Preparing preview…</div>}>
          <Publish mount={setMount} note={note} onClose={() => setDialog('')} />
        </Suspense>
      ) : (
        dialog && (
          <Modal title={dialog} close={() => setDialog('')}>
            {dialog === 'Keep a separate copy?' && failed && (
              <>
                <p>
                  The original file will stay unchanged. The next save will write your local version
                  as a new Markdown note with a unique name. Only the title and body will be copied.
                  Reopen your vault afterwards to load the external version.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    const replacement = blank(
                      (note.title || 'Untitled') + ' local copy',
                      note.folder,
                      note.body,
                    )
                    setNotes(notes.map((n) => (n.id === note.id ? replacement : n)))
                    const next = new Set(dirty)
                    next.delete(note.id)
                    next.add(replacement.id)
                    setDirty(next)
                    setId(replacement.id)
                    setHistory([replacement.id])
                    setIndex(0)
                    setSelection('')
                    setFailed(undefined)
                    setError('')
                    setDialog('')
                    setRaw(true)
                  }}
                >
                  Keep as new note
                </button>
              </>
            )}
            {dialog === 'Settings' && (
              <SettingsPanel
                config={config}
                setConfig={setConfig}
                initial={panel}
                key={panel}
                profile={openProfile}
                vocab={vocab}
                updateVocab={updateVocab}
                clear={clearHistory}
                runs={runs}
                obsidian={obsidian}
                setObsidian={setObsidian}
                openVault={() => workspace(true)}
                local={() => workspace(false)}
                connect={!!vault}
              />
            )}
            {dialog === 'Search notes' && <SearchBox notes={notes} initial={query} go={go} />}
            {dialog === 'Tasks' && (
              <TaskList
                notes={notes}
                current={note}
                go={go}
                change={(n, body) => edit({ body }, n)}
                notifications={notifications}
                toggle={async () => {
                  if (notifications) setNotifications(false)
                  else if (
                    'Notification' in window &&
                    (await Notification.requestPermission()) === 'granted'
                  )
                    setNotifications(true)
                  else
                    setMessage(
                      'Notifications are unavailable. Check your notification permissions.',
                    )
                }}
              />
            )}
            {dialog === 'Knowledge graph' && (
              <>
                <h3>{note.title || 'Untitled'}</h3>
                <Graph {...graph} big />
                <small>
                  Up to eight neighboring notes. Solid lines show links, dashed lines show shared
                  context. Small dots are tags.
                </small>
                {connections.map((c) => (
                  <button key={c.note.id} className="result" onClick={() => go(c.note)}>
                    <Glyph note={c.note} />
                    <span>{c.note.title}</span>
                    <div className="flex" />
                    <small>{c.reasons.join(' · ')}</small>
                  </button>
                ))}
                {!connections.length && (
                  <p>Use #tags and [[links]] in your notes to build a graph.</p>
                )}
              </>
            )}
            {['Add tag', 'New folder'].includes(dialog) && (
              <form
                className="line"
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = String(new FormData(e.currentTarget).get('value')).trim()
                  if (!value) return
                  if (dialog === 'Add tag') addTag(value)
                  else if (value.startsWith('.') || /[\\/:*?"<>|]/.test(value))
                    setMessage('Use a simple folder name.')
                  else {
                    setFolders([...folders, value])
                    create(blank('', value))
                  }
                }}
              >
                <input
                  className="field"
                  data-focus
                  required
                  name="value"
                  placeholder={dialog === 'Add tag' ? 'Tag name' : 'Folder name'}
                />
                <button className="primary">{dialog === 'Add tag' ? 'Add' : 'Create note'}</button>
              </form>
            )}
            {dialog === 'Use rich editing?' && (
              <>
                <p>
                  Rich editing can reformat Markdown and drop unsupported features such as embedded
                  files or tables. The source editor preserves them. Keep a backup if you switch.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    setRaw(false)
                    setDialog('')
                  }}
                >
                  Use rich editor
                </button>
              </>
            )}
            {dialog === 'Delete note?' && (
              <>
                <p>
                  Remove “{note.title || 'Untitled'}” from your personal notes? This cannot be
                  undone.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    const rest = notes.filter((n) => n.id !== id)
                    if (!rest.length) rest.push(blank())
                    setNotes(rest)
                    setId(rest[0].id)
                    setRaw(false)
                    setSelection('')
                    setUndo(undefined)
                    setHistory([rest[0].id])
                    setIndex(0)
                    setDialog('')
                  }}
                >
                  Delete note
                </button>
              </>
            )}
            {opening && <p role="status">Opening vault…</p>}
            {message && <p role="status">{message}</p>}
            <div className="voice-mount" ref={setMount} />
          </Modal>
        )
      )}
      {message && !dialog && (
        <div className="toast" role="status">
          {message}
          {undo?.before.id === id && message.startsWith('Added to') && undo.after === note.body && (
            <button
              onClick={() => {
                edit({ body: undo.before.body })
                setUndo(undefined)
                setMessage('')
              }}
            >
              Undo
            </button>
          )}
          <button onClick={() => setMessage('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  window.flowDesktop ? (
    <DesktopSetup>
      <App />
    </DesktopSetup>
  ) : (
    <App />
  ),
)
