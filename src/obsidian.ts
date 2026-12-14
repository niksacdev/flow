import type { ExternalTool } from './agent'
import { checkBudget } from './latency'

export type ObsidianConfig = {
  enabled: boolean
  port: number
  path: string
  token: string
  note: string
  readBody: boolean
}

// Never put this object in local storage or in a model prompt.
export const defaultObsidian: ObsidianConfig = {
  enabled: false,
  port: 27123,
  path: '/mcp/',
  token: '',
  note: '',
  readBody: false,
}

const protocol = '2026-07-28'
const maxBytes = 1024 * 1024
const limit = 6000
type Read = 'vault_get_document_map' | 'vault_read'

export function scopeIssue(c: ObsidianConfig): string {
  if (!c.enabled) return 'Obsidian tools are off.'
  if (!Number.isInteger(c.port) || c.port < 1024 || c.port > 65535)
    return 'Use a port from 1024 to 65535.'
  if (c.path.length > 128 || !/^\/(?:[a-zA-Z0-9_-]+\/)*mcp\/?$/.test(c.path))
    return 'Use a path ending in /mcp or /mcp/.'
  if (!/^[\x21-\x7e]{1,512}$/.test(c.token)) return 'Enter your plugin API key.'
  if (
    c.note.length > 400 ||
    !/\.(?:md|markdown)$/i.test(c.note) ||
    /[\\:<>*?|"%\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(c.note) ||
    c.note.split('/').some((s) => !s || s.trim() !== s || s.startsWith('.'))
  )
    return 'Choose one vault-relative Markdown file, such as Projects/Launch.md.'
  return ''
}

const invalid = () =>
  new Error('Unexpected Obsidian response. Check the plugin version and selected note.')

// Streamable HTTP, sessionless protocol. Read one bounded JSON result. Never
// execute server-supplied instructions, extra calls, URLs, or resource links.
async function parseResponse(response: Response) {
  if (response.status === 401 || response.status === 403)
    throw new Error('Obsidian rejected this key. Check Local REST API settings.')
  if (
    !response.ok ||
    response.redirected ||
    !response.body ||
    !/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type') || '')
  )
    throw invalid()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let json = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxBytes) {
      await reader.cancel()
      throw new Error('Response exceeds 1 MiB. Choose a smaller note.')
    }
    json += decoder.decode(value, { stream: true })
  }
  try {
    const rpc = JSON.parse(json + decoder.decode())
    const result = rpc?.result
    if (
      rpc?.jsonrpc !== '2.0' ||
      rpc.id !== 1 ||
      rpc.error ||
      result?.resultType !== 'complete' ||
      result.isError
    )
      throw invalid()
    if (result.structuredContent) return result.structuredContent
    if (result.content?.length !== 1 || result.content[0]?.type !== 'text') throw invalid()
    return JSON.parse(result.content[0].text)
  } catch {
    throw invalid()
  }
}

function extract(value: unknown, name: Read, c: ObsidianConfig) {
  if (!value || typeof value !== 'object') throw invalid()
  if ('path' in value && value.path !== c.note) throw invalid()
  let text = ''
  if (name === 'vault_read') {
    if (!('content' in value) || typeof value.content !== 'string' || !('path' in value))
      throw invalid()
    text = value.content.replace(
      /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/,
      '',
    )
  } else {
    if (!('headings' in value)) throw invalid()
    function walk(tree: unknown, depth: number) {
      if (depth > 16 || !tree || typeof tree !== 'object' || Array.isArray(tree)) throw invalid()
      for (const [key, nested] of Object.entries(tree)) {
        if (text.length > limit) break
        text += '#'.repeat(depth) + ' ' + key + '\n'
        walk(nested, depth + 1)
      }
    }
    walk(value.headings, 1)
  }
  const safe = text.replaceAll(c.token, '[redacted]').trim()
  return safe.length > limit ? safe.slice(0, limit) + '\n[excerpt ends]' : safe || '(Empty)'
}

async function run(
  c: ObsidianConfig,
  name: Read,
  signal: AbortSignal,
  grant: AbortSignal | 'preview',
): Promise<string> {
  const preview = grant === 'preview'
  const access = preview ? signal : AbortSignal.any([signal, grant])
  access.throwIfAborted()
  checkBudget(signal)
  const issue = scopeIssue(c)
  if (issue) throw new Error(issue)
  if (name !== 'vault_get_document_map' && (name !== 'vault_read' || !c.readBody)) throw invalid()
  const url = 'http://127.0.0.1:' + c.port + c.path
  const target = preview ? 'Preview in Settings only' : 'Share with this local model request'
  const scope = name === 'vault_read' ? 'Note text' : 'Headings only'
  if (
    !globalThis.confirm?.(
      [
        target + ' · ' + scope + ' (up to 6,000 characters)',
        '',
        'Obsidian note: ' + c.note,
        'Tool: ' + name,
        'Send your plugin key and this exact path to ' + url + '?',
        '',
        'Allow this one read?',
      ].join('\n'),
    )
  )
    throw new Error('Obsidian read declined.')
  // The dialog can block timers. Check the original model signal's deadline
  // before handing the key or path to the plugin, even after an approval.
  checkBudget(signal)
  access.throwIfAborted()
  const timeout = AbortSignal.any([access, AbortSignal.timeout(12000)])
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: timeout,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer ' + c.token,
        'MCP-Protocol-Version': protocol,
        'Mcp-Method': 'tools/call',
        'Mcp-Name': name,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name,
          arguments: { path: c.note },
          _meta: {
            'io.modelcontextprotocol/protocolVersion': protocol,
            'io.modelcontextprotocol/clientInfo': { name: 'Flow', version: '0.2.0' },
            'io.modelcontextprotocol/clientCapabilities': {},
          },
        },
      }),
    })
  } catch {
    access.throwIfAborted()
    throw new Error(
      'Cannot reach Obsidian. Check its HTTP port, MCP path and local network access.',
    )
  }
  const result = await parseResponse(response)
  timeout.throwIfAborted()
  return extract(result, name, c)
}

export function previewOutline(config: ObsidianConfig, signal: AbortSignal) {
  return run({ ...config }, 'vault_get_document_map', signal, 'preview')
}

const grants = new WeakMap<ObsidianConfig, AbortController>()
export function revokeObsidian(config: ObsidianConfig) {
  grants.get(config)?.abort()
  grants.delete(config)
}

// Bind a single explicit path in the closure. Neither the path nor the plugin
// key is part of the tool declaration that the local model receives.
export function obsidianTools(config: ObsidianConfig): ExternalTool[] {
  const c = { ...config }
  if (scopeIssue(c)) return []
  const grant = grants.get(config) ?? new AbortController()
  grants.set(config, grant)
  function tool(name: Read, alias: string, description: string): ExternalTool {
    return {
      name: alias,
      description,
      inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      async execute(args, signal) {
        if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)
          throw new Error('Obsidian tools do not accept arguments.')
        return run(c, name, signal, grant.signal)
      },
    }
  }
  const tools = [
    tool(
      'vault_get_document_map',
      'obsidian_note_outline',
      'Request headings of the one Obsidian note selected by the user. Requires approval.',
    ),
  ]
  if (c.readBody)
    tools.push(
      tool(
        'vault_read',
        'obsidian_read_note',
        'Request an excerpt of the one Obsidian note selected by the user. Requires approval.',
      ),
    )
  return tools
}
