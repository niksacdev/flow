import type { Style } from './Profile'
import type { WritingKind } from './writingContext'
import { tags } from './context'
import { paragraphEdit } from './draftReview'

type Command =
  | { action: 'style'; style: Style; remember: boolean }
  | { action: 'kind'; kind: WritingKind }
  | { action: 'undo' }
  | { action: 'tag' | 'title' | 'revise'; value: string }
  | { action: 'remember' | 'forget' | 'draft' | 'restore' | 'voice' | 'page' | 'help' }
  | { action: 'save'; kind?: WritingKind }

export function labelFor(raw: string) {
  const tag = raw.trim().toLowerCase().normalize('NFC').replace(/^#/, '').replace(/\s+/g, '-')
  return tag && tag.length <= 48 && tags('#' + tag)[0] === tag ? tag : ''
}

// Only a completed, explicitly requested command enters this parser. Keep
// unknown phrases and the contents of title/tag arguments out of tool routing.
export function writingCommand(raw: string): Command {
  const text = raw
    .trim()
    .replace(/^(?:hey[ ,]+)?(?:flow|day ?leaf)[ ,:]+/i, '')
    .replace(/[.!?]+$/, '')
    .trim()
  const title = /^(?:title (?:it|this)|call (?:it|this)|set (?:the )?title to) (.{1,88})$/i.exec(
    text,
  )
  if (title) return { action: 'title', value: title[1] }
  const tag = /^(?:tag (?:it|this)(?: with)?|add (?:the )?tag) (.+)$/i.exec(text)
  if (tag && labelFor(tag[1])) return { action: 'tag', value: labelFor(tag[1]) }
  const key = text.toLowerCase()
  const tone =
    /^(?:(?:make (?:this|it)(?: more)?|use|write in|remember)(?: a)? )?(playful|reflective|short (?:and|&) sharp|concise|my own words)(?: (?:tone|style))?$/.exec(
      key,
    )
  if (tone) {
    const style: Style =
      tone[1] === 'playful'
        ? 'Playful'
        : tone[1] === 'reflective'
          ? 'Reflective'
          : tone[1] === 'my own words'
            ? 'My own words'
            : 'Short & sharp'
    return { action: 'style', style, remember: key.startsWith('remember ') }
  }
  if (/^remember (?:this|my) (?:tone|style)$/.test(key)) return { action: 'remember' }
  if (/^forget (?:this|my|the) (?:tone|style)$/.test(key)) return { action: 'forget' }
  if (/^(?:draft (?:a )?(?:blog )?post|turn (?:this|it) into a (?:post|blog|blog post))$/.test(key))
    return { action: 'draft' }
  const mode =
    /^(?:(?:switch to|make (?:this|it)|write (?:it|this) as) (?:a )?)?(blog post|journal(?: entry)?|note)$/.exec(
      key,
    )
  if (mode)
    return {
      action: 'kind',
      kind: mode[1].startsWith('blog') ? 'blog' : mode[1] === 'note' ? 'note' : 'journal',
    }
  if (/^(?:undo (?:the |that |last )?(?:revision|rewrite)|previous version)$/.test(key))
    return { action: 'undo' }
  const paragraph = paragraphEdit(text)
  if (paragraph) return { action: 'revise', value: paragraph.direction }
  if (
    /^(?:tighten|shorten|proofread|polish|simplify|rework) (?:my |the |this |that )?(?:draft|passage|note|entry|post|sentence|paragraph|this|it)$/.test(
      key,
    )
  )
    return { action: 'revise', value: text }
  if (
    /^(?:polish (?:it|this)|clean (?:it|this) up|fix (?:my |the )?grammar|make (?:it|this) (?:shorter|longer|clearer|simpler)|tighten (?:it|this) up)$/.test(
      key,
    )
  )
    return { action: 'revise', value: text }
  const revision = /^(?:revise|rewrite|edit)(?: this| it)?[,: ]+(.{1,200})$/i.exec(text)
  if (revision) return { action: 'revise', value: revision[1] }
  if (key === 'restore original') return { action: 'restore' }
  if (/^(?:save note|save as a note|keep this|save it as a note)$/.test(key))
    return { action: 'save', kind: 'note' }
  if (/^(?:add to (?:my )?journal|journal it|save journal entry)$/.test(key))
    return { action: 'save', kind: 'journal' }
  if (key === 'save draft') return { action: 'save', kind: 'blog' }
  if (key === 'save') return { action: 'save' }
  if (key === 'voice only') return { action: 'voice' }
  if (/^(?:show|open) (?:the |my )?(?:page|notebook)$/.test(key)) return { action: 'page' }
  return { action: 'help' }
}
