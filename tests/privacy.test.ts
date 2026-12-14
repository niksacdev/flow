import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

test('the editor network policy allows only same-origin assets and loopback services', () => {
  const html = readFileSync('index.html', 'utf8')
  const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(html)?.[1]
  assert(policy)
  const directives = policy.split(';').map((part) => part.trim())
  assert.equal(new Set(directives.map((part) => part.split(' ')[0])).size, directives.length)
  for (const required of [
    "default-src 'self'",
    "connect-src 'self' http://127.0.0.1:*",
    "script-src 'self'",
    "form-action 'none'",
    "object-src 'none'",
    "base-uri 'none'",
  ])
    assert(directives.includes(required))
  assert.doesNotMatch(policy.replace('http://127.0.0.1:*', ''), /https?:|wss?:|\*/)
})

test('all locked packages use integrity-checked public npm tarballs without embedded credentials', () => {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
  for (const [name, entry] of Object.entries(lock.packages) as [
    string,
    { resolved: string; integrity: string },
  ][]) {
    if (!name) continue
    const url = new URL(entry.resolved)
    assert.equal(url.origin, 'https://registry.npmjs.org')
    assert.equal(url.username + url.password + url.search + url.hash, '')
    assert.match(entry.integrity, /^sha512-[a-zA-Z0-9+/]+=*$/)
  }
})

test('only the reviewed synthetic audio and video fixtures are used', () => {
  const digests = {
    'command.wav': 'c6379c663d60b869f7591ea2540958464f1a027cf0212e14c7246b827f34eb62',
    'speech.wav': '48a1163eb336edca166f06ed3daccfb55ba0466413faa1d164fec9d02ec65e4b',
    'green-speech.mp4': '167dbb725a391347d940746e25212853416204c503558bbc80d8f40a05446955',
    'green.mp4': '36e387e6e5d91e2b9ff8f5c3527e5c68ab7fd9962d800d774e9d85c806b410a3',
  }
  for (const [name, expected] of Object.entries(digests)) {
    const bytes = readFileSync('tests/fixtures/' + name)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected)
  }
})
