// One utterance can describe one intent. The caller owns previews, confirmation
// and execution. Never feed a captured value back through the command parser.
export type VoiceAction =
  | 'settings'
  | 'graph'
  | 'tasks'
  | 'assistant'
  | 'sidebar'
  | 'search'
  | 'geek'
  | 'vault'
  | 'daily'
  | 'read'
  | 'stopReading'
  | 'home'
  | 'back'
  | 'forward'
  | 'focus'
  | 'notes'
  | 'help'
  | 'new'
  | 'capture'
  | 'append'
  | 'task'
  | 'remind'
  | 'tag'
  | 'summarize'
  | 'publish'
  | 'save'
  | 'source'
  | 'rich'
  | 'favorite'
  | 'unknown'

export type VoiceCommand = { action: VoiceAction; value: string }
const intent = (action: VoiceAction, value = ''): VoiceCommand => ({ action, value })

// Only exact targets can trigger navigation. Looking up a named note is a
// separate operation. "Geek mode" opens its panel without enabling recording.
const panels: [VoiceAction, RegExp][] = [
  ['settings', /^(?:(?:app|workspace) )?(?:settings|preferences)$/],
  ['graph', /^(?:(?:knowledge|context|note|connection) )?graph(?: view)?$/],
  ['tasks', /^(?:(?:all )?tasks|task list|to[- ]?dos|to[- ]?do list|reminders)$/],
  ['assistant', /^(?:(?:ai|local|writing) )?assistant(?: panel)?$/],
  ['sidebar', /^(?:side ?bar|navigation(?: panel)?|left panel)$/],
  ['search', /^(?:search(?: box| bar| panel)?|search (?:my )?notes)$/],
  ['geek', /^geek mode(?: settings)?$/],
  ['focus', /^(?:focus(?: mode)?|editor|writing mode)$/],
  ['help', /^(?:help|(?:voice )?commands|command list|voice help)$/],
  ['notes', /^(?:notes|all (?:my )?notes|note list|list of (?:my )?notes)$/],
]

const fixed: [VoiceAction, RegExp][] = [
  ['back', /^(?:go back|back|previous note|go to (?:the )?previous note)$/],
  ['forward', /^(?:go forward|forward|next note|go to (?:the )?next note)$/],
  ['home', /^(?:(?:go(?: to)?|open|show) )?home(?: page)?$/],
  [
    'daily',
    /^(?:(?:open|show(?: me)?|go to|create|start) )?(?:(?:the|my) )?(?:daily note|today['’]?s (?:daily )?note)$/,
  ],
  [
    'vault',
    /^(?:open|show(?: me)?|choose|select|switch|switch to) (?:(?:a|an|the|my) )?(?:obsidian )?vault$/,
  ],
  [
    'read',
    /^read(?: (?:me )?(?:this|(?:this|the|my|current|the current) (?:note|page)|it))?(?: (?:out loud|aloud|to me))?$/,
  ],
  ['read', /^read (?:out loud|aloud) (?:this|the|my) (?:note|page)$/],
  [
    'stopReading',
    /^(?:stop (?:reading(?: out loud| aloud)?|speaking|read aloud)|silence narration)$/,
  ],
  [
    'summarize',
    /^(?:summari[sz]e(?: (?:this|it|(?:this|the|my|current|the current) (?:note|page)))?|give me a summary of this(?: note| page)?)$/,
  ],
  [
    'publish',
    /^(?:publish(?: this| this note| this page)?|(?:open |show )?(?:publish|publishing|blog) preview|preview (?:this )?(?:post|blog post))$/,
  ],
  [
    'save',
    /^save(?: this| this note| this page| my notes| my work| all| all notes| all changes| changes)?$/,
  ],
  [
    'source',
    /^(?:(?:switch to|show|open|use) )?(?:markdown(?: source| mode)?|source(?: mode)?|raw markdown)$/,
  ],
  ['rich', /^(?:(?:switch to|show|open|use) )?rich(?: text)? (?:mode|editor)$/],
  [
    'favorite',
    /^(?:(?:star|favou?rite)(?: this| this note| this page)?|add (?:this|this note) to (?:my )?favou?rites)$/,
  ],
  ['new', /^(?:(?:create|make|start|take|add) (?:a )?(?:new )?|new )(?:note|page)$/],
  ['help', /^(?:what can i say|what (?:voice )?commands (?:can i use|are available))$/],
]

function navigation(key: string): VoiceCommand | undefined {
  const hide = /^(?:hide|collapse|close|dismiss|exit|leave|turn off|disable) /
  const show =
    /^(?:open|show(?: me)?|go to|navigate to|switch to|bring up|display|focus(?! mode$)(?: on)?|expand|view|list(?! of )|enter|turn on|enable) /
  const target = key.replace(hide.test(key) ? hide : show, '').replace(/^(?:my|the) /, '')
  const value = hide.test(key) ? 'hide' : ''
  if (/^(?:local |ai )?models?(?: settings)?$/.test(target))
    return intent('settings', value || 'Models')
  if (target === 'obsidian settings') return intent('settings', value || 'Obsidian')
  for (const [action, pattern] of panels) {
    if (pattern.test(target)) return intent(action, value)
  }
}

function captured(action: VoiceAction, value: string): VoiceCommand {
  const text = value.trim()
  return /[\p{L}\p{N}\p{S}]/u.test(text) ? intent(action, text) : intent('unknown')
}

export function parseCommand(text: string): VoiceCommand {
  // Reject control characters and multi-line scripts. Never execute a prefix
  // just because the rest of the input did not match a command.
  if (text.length > 8192 || /[\x00-\x08\x0a-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(text))
    return intent('unknown')
  const speech = text
    .trim()
    .replace(/^(?:hey[ ,]+)?(?:flow|day ?leaf)[ ,:]+/i, '')
    .replace(/^(?:(?:can|could|would) you )?(?:please[ ,]+)?/i, '')
    .trim()
  const phrase = speech.replace(/[.!?,]+$/, '').trim()
  const key = phrase
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/,? please$/, '')
  const panel = navigation(key)
  if (panel) return panel
  for (const [action, pattern] of fixed) {
    if (pattern.test(key)) return intent(action)
  }
  if (
    /^(?:(?:unstar|unfavou?rite)(?: this| this note| this page)?|remove (?:this|this note) from (?:my )?favou?rites)$/.test(
      key,
    )
  )
    return intent('favorite', 'hide')

  // Preserve dictated text verbatim, including closing punctuation. Only the
  // command prefix and its optional punctuation are consumed.
  const append = speech.match(
    /^(?:append(?: to (?:this|the|my) note)?|dictate|add to (?:this|the|my) note)\b[,: ]+(.+)$/i,
  )
  if (append && !/^to (?:this|the|my) note[.!?,]*$/i.test(append[1]))
    return captured('append', append[1])
  const capture = speech.match(
    /^(?:(?:take|make|write|capture) (?:a )?(?:quick )?note(?: that| saying)?|jot down|write this down)[,: ]+(.+)$/i,
  )
  const title =
    phrase.match(
      /^(?:(?:create|make|take|start|add) (?:a )?(?:new )?|new )(?:note|page) (?:called|named|titled)[,: ]+(.+)$/i,
    ) ?? phrase.match(/^new (?:note|page): *(.+)$/i)
  if (title)
    return captured('new', title[1].replace(/^(?:"(.+)"|“(.+)”|'(.+)'|‘(.+)’)$/, '$1$2$3$4'))
  if (capture && !/^(?:that|saying|called|named|titled)[.!?,]*$/i.test(capture[1]))
    return captured('capture', capture[1])

  const task = phrase.match(
    /^(?:(?:add|create|make) (?:a )?(?:new )?(?:task|to[- ]?do)(?: (?:to|called|named))?[,: ]+|(?:task|to[- ]?do): *)(.+)$/i,
  )
  if (task && !/^(?:to|called|named)$/i.test(task[1])) return captured('task', task[1])
  const reminder = phrase.match(
    /^(?:remind me(?: to| about| that|(?= (?:today|tomorrow|tonight|at|on|in|next)\b))|(?:set|add|create) (?:a )?reminder(?: to| for| about)?)[,: ]+(.+)$/i,
  )
  if (reminder && !/^(?:to|about|that|for)$/i.test(reminder[1]))
    return captured('remind', reminder[1])
  const tag = phrase.match(
    /^(?:tag this(?: note| page)?(?: as| with)?|add (?:the |a )?tag)[,: ]+#?([\p{L}\p{M}\p{N}_/-]+(?: +[\p{L}\p{M}\p{N}_/-]+)*)$/iu,
  )
  if (tag) {
    const value = tag[1].normalize('NFC').toLowerCase().replace(/ +/g, '-')
    if (!/^(?:note|page|as|with|\d+)$/.test(value) && !/(?:^\/|\/$|\/\/)/.test(value))
      return captured('tag', value)
  }
  return intent('unknown')
}
