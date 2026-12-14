import type { Note } from './types'

type Picker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
type Folder = FileSystemDirectoryHandle &
  AsyncIterable<[string, FileSystemDirectoryHandle | FileSystemFileHandle]>
type DiskNote = {
  handle: FileSystemFileHandle
  metadata: string
  heading: string
  title: string
  body: string
  eol: string
}

const extension = /\.(?:md|markdown)$/i
const lf = (s: string) => s.replace(/\r\n/g, '\n')

async function read(handle: FileSystemFileHandle) {
  const file = await handle.getFile()
  // Retain any BOM and never replace invalid bytes with U+FFFD on writeback.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
}

function parse(handle: FileSystemFileHandle, source: string): DiskNote {
  const eol = source.match(/\r?\n/)?.[0] ?? '\n'
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = source.slice(bom.length)
  const yaml = text.match(/^---[ \t]*\r?\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/)
  const metadata = bom + (yaml?.[0] ?? '')
  const rest = source.slice(metadata.length)
  const heading = rest.match(/^(?:[ \t]*\r?\n)*#[ \t]+([^\r\n]*)(?:\r?\n(?:[ \t]*\r?\n)*)?/)
  const title = heading?.[1]?.trim() || handle.name.replace(extension, '')
  const body = rest.slice(heading?.[0].length ?? 0)
  return { handle, title, heading: heading?.[0] ?? '', metadata, body, eol }
}

function content(disk: DiskNote) {
  return disk.metadata + disk.heading + disk.body
}

// Keep the original section boundaries during editing. Re-parsing after every
// save could mistake newly typed Markdown for a second title or YAML header.
function update(original: DiskNote, note: Note): DiskNote {
  const { handle, eol } = original
  let { metadata, heading } = original
  const title = note.title.replace(/[\r\n]+/g, ' ').trim() || 'Untitled'
  const body =
    lf(note.body) === lf(original.body) ? original.body : lf(note.body).replace(/\n/g, eol)
  if (title !== original.title) {
    heading = heading
      ? heading.replace(/#[ \t]+[^\r\n]*/, () => '# ' + title)
      : '# ' + title + eol + eol
  }
  if ((body || heading) && metadata && metadata !== '\uFEFF' && !metadata.endsWith('\n')) {
    metadata += eol
  }
  if (body && heading && !heading.endsWith('\n')) heading += eol + eol
  return { handle, metadata, heading, title, body, eol }
}

async function newFile(root: FileSystemDirectoryHandle, note: Note): Promise<DiskNote> {
  let directory = root
  if (note.folder) {
    const parts = note.folder.split('/')
    if (parts.some((p) => !p || p.startsWith('.') || /[\\\x00-\x1f]/.test(p))) {
      throw new Error('Choose a folder inside this vault.')
    }
    for (const part of parts) directory = await directory.getDirectoryHandle(part, { create: true })
  }
  const clean = note.title
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/^\.+/, '')
  const stem = Array.from(clean).slice(0, 56).join('').trim() || 'Untitled'
  for (let i = 1; ; i++) {
    const name = (i === 1 ? stem : stem + ' (' + i + ')') + '.md'
    try {
      await directory.getFileHandle(name)
      continue
    } catch (err) {
      if (err instanceof DOMException && err.name === 'TypeMismatchError') continue
      if (!(err instanceof DOMException && err.name === 'NotFoundError')) throw err
    }
    const handle = await directory.getFileHandle(name, { create: true })
    return { handle, metadata: '', heading: '', title: '', body: '', eol: '\n' }
  }
}

async function assertUnchanged(disk: DiskNote) {
  if ((await read(disk.handle)) !== content(disk)) {
    throw new Error(
      disk.handle.name + ' changed outside Flow. Copy your edits and reopen the vault.',
    )
  }
}

export class Vault {
  readonly name: string
  readonly notes: Note[] = []
  readonly skipped: string[] = []
  private root: FileSystemDirectoryHandle
  private files = new Map<string, DiskNote>()
  private pending: Promise<void> = Promise.resolve()

  private constructor(root: FileSystemDirectoryHandle) {
    this.root = root
    this.name = root.name
  }

  static async load(root: FileSystemDirectoryHandle) {
    const vault = new Vault(root)
    const files: { folder: string; handle: FileSystemFileHandle }[] = []
    async function walk(dir: FileSystemDirectoryHandle, folder: string) {
      for await (const [name, handle] of dir as Folder) {
        if (name.startsWith('.')) continue
        if (handle.kind === 'directory') await walk(handle, folder ? folder + '/' + name : name)
        else if (extension.test(name)) files.push({ folder, handle })
      }
    }
    await walk(root, '')
    async function loadNotes() {
      for (let entry; (entry = files.pop());) {
        const { folder, handle } = entry
        const path = folder ? folder + '/' + handle.name : handle.name
        const id = 'vault:' + vault.name + '/' + path
        let source: string
        try {
          source = await read(handle)
        } catch (err) {
          if (!(err instanceof TypeError)) throw err
          vault.skipped.push(path)
          continue
        }
        const disk = parse(handle, source)
        vault.files.set(id, disk)
        const { title, body } = disk
        vault.notes.push({ id, title, body: lf(body), folder, icon: 'file' })
      }
    }
    await Promise.all(Array.from({ length: 6 }, loadNotes))
    vault.notes.sort((a, b) => a.id.localeCompare(b.id))
    return vault
  }

  // A title edit changes the H1, never the path that other notes may link to.
  save(note: Note): Promise<void> {
    const snapshot = { ...note }
    const job = this.pending.then(() => this.write(snapshot))
    this.pending = job.catch(() => {})
    return job
  }

  private async write(note: Note) {
    let disk = this.files.get(note.id)
    if (!disk) {
      disk = await newFile(this.root, note)
      this.files.set(note.id, disk)
    }
    const next = update(disk, note)
    const source = content(next)
    await assertUnchanged(disk)
    if (source === content(disk)) return

    // Stage the update, then recheck the file before committing the swap.
    const options = { keepExistingData: false, mode: 'exclusive' }
    const writer = await disk.handle.createWritable(options)
    try {
      await writer.write(source)
      await assertUnchanged(disk)
      await writer.close()
      this.files.set(note.id, next)
    } catch (err) {
      await writer.abort().catch(() => {})
      throw err
    }
  }
}

export async function openVault(): Promise<Vault> {
  const picker = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker
  if (!picker)
    throw new Error('Open Flow in Chrome or Edge on localhost or HTTPS to choose a vault.')
  const root = await picker.call(window, { mode: 'readwrite' })
  return Vault.load(root)
}
