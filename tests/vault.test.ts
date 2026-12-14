import test from 'node:test'
import assert from 'node:assert/strict'
import { Vault } from '../src/vault'
import type { Note } from '../src/types'

// Disposable File System Access fixtures. Writes become visible only at close().
class FileEntry {
  kind = 'file'
  writes = 0
  aborted = false
  onStage?: () => void
  constructor(
    public name: string,
    public content: string | Uint8Array,
  ) {}
  async getFile() {
    return new Blob([this.content as BlobPart])
  }
  async createWritable() {
    let draft = ''
    this.writes++
    return {
      write: async (source: string) => {
        draft = source
        this.onStage?.()
      },
      close: async () => {
        this.content = draft
      },
      abort: async () => {
        this.aborted = true
      },
    }
  }
}

class Directory {
  kind = 'directory'
  entries = new Map<string, Directory | FileEntry>()
  constructor(
    public name: string,
    ...children: (Directory | FileEntry)[]
  ) {
    for (const item of children) this.entries.set(item.name, item)
  }
  async *[Symbol.asyncIterator]() {
    yield* this.entries
  }
  async getFileHandle(name: string, options?: { create: boolean }) {
    if (options?.create && !this.entries.has(name)) this.entries.set(name, new FileEntry(name, ''))
    const file = this.entries.get(name)
    if (!file) throw new DOMException('Missing', 'NotFoundError')
    if (!(file instanceof FileEntry)) throw new DOMException('Folder', 'TypeMismatchError')
    return file
  }
  async getDirectoryHandle(name: string) {
    if (!this.entries.has(name)) this.entries.set(name, new Directory(name))
    return this.entries.get(name) as Directory
  }
  open() {
    return Vault.load(this as unknown as FileSystemDirectoryHandle)
  }
}

test('Opening a vault is read-only and skips hidden, non-Markdown and invalid UTF-8 files', async () => {
  const empty = new FileEntry('Empty.md', '')
  const nested = new FileEntry('One.MD', '#tag\n## Heading\n![[Embed]]')
  const vault = await new Directory(
    'Notes',
    new Directory('.obsidian', new FileEntry('Cache.md', 'secret')),
    new FileEntry('.hidden.md', 'hidden'),
    new FileEntry('Not Markdown.pdf', 'pdf'),
    new FileEntry('invalid.md', new Uint8Array([255])),
    empty,
    new Directory('Personal', new Directory('Daily', nested)),
  ).open()
  assert.equal(vault.name, 'Notes')
  assert.deepEqual(vault.skipped, ['invalid.md'])
  assert.deepEqual(
    vault.notes.map((n) => [n.title, n.folder, n.body]),
    [
      ['Empty', '', ''],
      ['One', 'Personal/Daily', nested.content],
    ],
  )
  for (const note of vault.notes) await vault.save(note)
  assert.equal(empty.writes + nested.writes, 0)
})

test('Updates preserve BOM, YAML, blank lines, CRLF, Markdown syntax and filename', async () => {
  const preamble = '\uFEFF---\r\nkey: "🌿"\r\naliases:\r\n  - Old\r\n---\r\n\r\n'
  const body = '[[Garden|Visit]]\r\n^block-id\r\n'
  const page = new FileEntry('id.md', preamble + '# Old\r\n\r\n' + body)
  const folder = new Directory('Notes', page)
  const vault = await folder.open()
  const note = vault.notes[0]
  assert.equal(note.title, 'Old')
  assert.equal(note.body, '[[Garden|Visit]]\n^block-id\n')
  await vault.save({ ...note, title: 'Rose $&', body: note.body + 'New!\n' })
  assert.equal(page.content, preamble + '# Rose $&\r\n\r\n' + body + 'New!\r\n')
  assert.deepEqual([...folder.entries.keys()], ['id.md'])
})

test('Body-only edits keep a heading-free source and never hide later separators', async () => {
  const page = new FileEntry('entry.md', 'Body\n---\n\n# Heading\n---\n')
  const vault = await new Directory('Notes', page).open()
  assert.equal(vault.notes[0].body, page.content)
  await vault.save({ ...vault.notes[0], body: 'Edited' })
  assert.equal(page.content, 'Edited')
  await vault.save({ ...vault.notes[0], title: 'New title', body: 'Edited' })
  assert.equal(page.content, '# New title\n\nEdited')
})

test('Conflicts before writing or during staging never commit over external edits', async () => {
  const page = new FileEntry('note.md', 'A')
  const vault = await new Directory('Notes', page).open()
  const change = { ...vault.notes[0], body: 'B' }
  page.content = 'C'
  await assert.rejects(vault.save(change), /changed outside/)
  assert.equal(page.writes, 0)
  page.content = 'A'
  page.onStage = () => {
    page.content = 'D'
  }
  await assert.rejects(vault.save(change), /changed outside/)
  assert.equal(page.content, 'D')
  assert.equal(page.aborted, true)
})

test('Repeated saves never duplicate newly typed metadata or headings', async () => {
  const page = new FileEntry('new.md', '')
  const vault = await new Directory('Notes', page).open()
  const body = '---\nkey: value\n---\n# Heading\n\n'
  await vault.save({ ...vault.notes[0], body })
  await vault.save({ ...vault.notes[0], body: body + 'Writing' })
  assert.equal(page.content, body + 'Writing')
})

test('Concurrent new saves preserve unrelated files and reuse the first allocated path', async () => {
  const existing = new FileEntry('Plan.md', 'Existing')
  const sub = new Directory('Work', existing)
  const vault = await new Directory('Notes', sub).open()
  const fresh: Note = { id: 'a', folder: 'Work', title: 'Plan', icon: 'file', body: 'Draft' }
  await Promise.all([
    vault.save(fresh),
    vault.save({ ...fresh, title: 'Final', body: 'Ready' }),
    vault.save({ ...fresh, id: 'b' }),
  ])
  assert.equal(existing.content, 'Existing')
  assert.equal((await sub.getFileHandle('Plan (2).md')).content, '# Final\n\nReady')
  assert.equal((await sub.getFileHandle('Plan (3).md')).content, '# Plan\n\nDraft')
  assert.equal(sub.entries.size, 3)
  await assert.rejects(
    vault.save({ ...fresh, id: 'c', folder: 'Work/../.obsidian' }),
    /inside this vault/,
  )
})
