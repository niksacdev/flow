import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { marked } from 'marked'
const read = (path) => readFileSync(path, 'utf8')
const data = (path, type) => 'data:' + type + ';base64,' + readFileSync(path).toString('base64')
const css = read('scripts/report.css')
  .replace(
    'INTER_DATA',
    data(
      'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
      'font/woff2',
    ),
  )
  .replace(
    'LORA_DATA',
    data('node_modules/@fontsource/lora/files/lora-latin-600-normal.woff2', 'font/woff2'),
  )
const load = (name) => read('docs/research/' + name + '.md')
const intro = load('README'),
  edit = load('editing'),
  adapt = load('adaptation'),
  voice = load('voice'),
  checks = load('checks'),
  principles = read('PRINCIPLES.md')
const md = (s) =>
  marked.parse(
    s
      .trim()
      .replace(/^# [^\n]*\n/, '')
      .replace(/\[([^\]\n]+)\]\((?!https:)[^)]+\)/g, '$1'),
  )
const descriptions = {
  'voice-home': 'The voice home screen with Bloom and a keyboard option',
  'Flow-Notebook': 'A Kyoto travel draft with a title, tags, writing controls and a save button',
  'Flow-Glance': 'A provisional transcript below the recording strip',
  'Flow-Journal': 'A quiet daily journal view',
  'Flow-Study': 'A study prompt with the answer concealed',
}
const img = (name, cls = '') =>
  '<img alt="' +
  descriptions[name] +
  '" class="' +
  cls +
  '" src="' +
  data((process.env.FLOW_SHOTS || '/tmp') + '/' + name + '.png', 'image/png') +
  '"/>'
const pages = []
const add = (topic, title, content, art = '') =>
  pages.push({ topic, title, body: art + md(content) })
const split = (s, mark) => [s.slice(0, s.indexOf(mark)), s.slice(s.indexOf(mark))]
const [who, source] = split(intro, '## Evidence behind')
const [audience, example] = split(source, '## How the evidence changes')
const [capture, ownership] = split(edit, '## Editing and ownership')
const [adaptive, prototypes] = split(adapt, '## What generative')
const [hearing, room] = split(voice, '## Respect pauses')
const [pro1, pro2] = split(principles, '## An editor that')
const matrix = checks.split(/^## /m)
pages.push({
  topic: 'Field guide',
  title: 'Flow',
  body:
    '<div class="tagline">An editor that flows with your thoughts.</div>' +
    img('voice-home') +
    '<div class="deck">Voice, writing and the right to change your mind</div><p>Product principles, evidence and release checks for a private, on-device editor. Companion to the Apple Silicon developer preview.</p><p class="caption">14 December 2026 &nbsp; / &nbsp; Research and product design</p>',
})
add('Writing comes first', 'Help the writer finish the page', load('editor'))
add(
  'The writing experience',
  'A ramble can become a post',
  'A creator describes a morning in Kyoto. The notebook shows their words and offers a place to shape the story. A rough note can stay a note for as long as they like.\n\n**A private first draft.** Ask for a post, refine a sentence or pick a tone. Compare the draft with the source, undo one revision or restore the original. Save to Writing before reviewing an export for Substack or GitHub Pages. Nothing publishes automatically.\n\n**The visible page.** The title and tags can be edited. Kyoto is a place mentioned in the text. Flow never needs device location. The controls at the bottom follow the writing context.',
  img('Flow-Notebook'),
)
add(
  'Voice and privacy',
  'From speaking to writing',
  '**During dictation**, glance at provisional text and stop when ready. Use Edit page to type while the model finishes. The final transcript appends to your latest words. Voice only hides the page temporarily.\n\n**For a journal**, a date and an open page can be enough. Keep speaking or switch to the keyboard. Entries append to the local day after approval. Details stay tucked away until you ask.\n\n**Why these are different.** A spoken idea needs a visible echo. Private reflection needs quiet. In either case the editor should follow a change of intent without making the writer start over.\n\nScreens use synthetic material. Live transcription depends on a compatible local model and browser audio support.',
  '<div class="duo"><figure>' +
    img('Flow-Glance') +
    '<figcaption>Dictation · provisional words</figcaption></figure><figure>' +
    img('Flow-Journal') +
    '<figcaption>Journal · explicit save</figcaption></figure></div>',
)
add(
  'Reusable controls',
  'A page that can become a quiz',
  '**What changed.** The learner asked to study. A definition in the same note supplies a question and its answer. The page remains intact while the answer stays hidden. No generated facts or saved scores are involved.\n\n**What can be combined.** Outline, Tasks, Connections, Tags, Formatting and Study cards are trusted controls. An optional local model may recommend a control. A writer can combine several, hide them or remember the arrangement. A suggestion cannot install code or grant itself access.',
  img('Flow-Study'),
)
add('People and priorities', 'What should change while someone writes?', who)
add(
  'Evidence and limits',
  'What we know about the audience',
  audience.replace(/^## Evidence behind the priorities/, ''),
)
add('Research  /  Editing', 'Where writers lose the thread', capture)
add(
  'Research  /  Editing',
  'Who owns the next draft?',
  ownership.replace(/^## Editing and ownership/, ''),
)
const [premise, menus] = split(adaptive, '## What helps people')
add('Research  /  Adaptation', 'Keep the writer’s place', premise + '\n\n' + example)
add(
  'Research  /  Adaptation',
  'Which controls can move?',
  menus.replace(/^## What helps people find controls/, ''),
)
add(
  'Research  /  Adaptation',
  'When controls can be composed',
  prototypes.replace(/^## What generative prototypes add/, ''),
)
add('Research  /  Voice', 'See it and repair it', hearing)
add(
  'Research  /  Voice',
  'Respect pauses and shared rooms',
  room.replace(/^## Respect pauses and shared rooms/, '') +
    '\n\n## What this means in Flow\n\nUse a deliberate microphone action and make ongoing capture obvious. Keep silence available, even after choosing a voice-first profile. During an edit, a writer can select a phrase, open Formatting and speak a replacement. Only the approved range changes.\n\nOn-device inference reduces network exposure. It does not prevent a nearby person from hearing speech or protect a shared browser profile. A user-controlled local service can also keep its own logs.',
)
add('Research  /  Access', 'When a mistake costs more', load('access'))
const [early, limits] = split(pro1, '## Local intelligence')
add('Product principles  /  01–15', 'Ownership and control', early)
add(
  'Product principles  /  16–18',
  'Local intelligence has a time budget',
  limits.replace(/^## Local intelligence has a time budget/, '') +
    '\n\n## What these limits mean in practice\n\nThe clock starts with model work. It includes checking the local route, preparing input and any additional tool rounds. Recording time and the deliberate wait for a pause in typing are separate.\n\n| Action | Model time | What happens on a miss |\n| --- | --- | --- |\n| Typing, stop and undo | No wait | These stay available without a model. |\n| Suggest a page or tools | 1.8 / 2.2 s | Keep the current layout. Direct choices take priority. |\n| Summarize a passage | 3.5 s | Keep the immediate result and drop late alternatives. |\n| Show provisional speech | 4.5 s per clip | Continue recording. Stop starts full transcription. |\n| Transcribe after Stop | 30 s | Offer typing or a new recording. Keep confirmed words. |\n| Draft from a thought | 45 s | Leave the original editable and discard the unfinished draft. |',
)
add(
  'Product principles  /  19–31',
  'How Flow should adapt',
  pro2.replace(/^## An editor that flows with your thoughts/, ''),
)
for (const [idx, s] of matrix.slice(1, 4).entries()) {
  const [title, ...rest] = s.split('\n')
  add(
    'Release checks  /  0' + (idx + 1),
    title,
    matrix[0].replace(/^# [^\n]+/, '') + '\n\n' + rest.join('\n'),
  )
}
add(
  'Validation plan',
  'Decide what to ship',
  matrix[4].split('\n').slice(1).join('\n') +
    '\n\n## Product decisions to challenge\n\nDoes the smaller voice area improve comprehension without displacing text? Can a writer reject an incorrect suggestion without losing their place? Does a generated draft still feel like their own work? Could they tell where a proposed task or study answer came from?\n\nRecord these outcomes separately. This review combines published research with automated checks. No usability sessions with teens or young adults have been conducted for this preview.',
)
add('Engineering evidence', 'What the local tests show', load('measurements'))
const header = (p, i) =>
  '<header><div class="brand">' +
  (i ? '≈ &nbsp; Flow' : '≈') +
  '</div><span>' +
  p.topic +
  '</span></header>'
const body = pages
  .map(
    (p, i) =>
      '<section class="' +
      (i ? '' : 'cover') +
      '">' +
      header(p, i) +
      '<article><h1>' +
      p.title +
      '</h1>' +
      p.body +
      '</article><footer>Flow &nbsp; / &nbsp; Product research and principles <b>' +
      String(i + 1).padStart(2, '0') +
      ' &nbsp; / &nbsp; ' +
      pages.length +
      '</b></footer></section>',
  )
  .join('')
const doc =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Flow — An editor that flows with your thoughts</title><style>' +
  css +
  '</style></head><body>' +
  body +
  '</body></html>'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/chromium'),
})
try {
  const page = await browser.newPage({ viewport: { width: 830, height: 1120 } })
  await page.route('**/*', (route) => route.abort())
  await page.setContent(doc)
  await page.emulateMedia({ media: 'print' })
  const bounds = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.querySelectorAll('section')].map((s, i) => {
      const a = s.querySelector('article')
      let n = 17
      if (i)
        for (; n > 12; n -= 0.2) {
          a.style.fontSize = n + 'px'
          if (a.getBoundingClientRect().bottom < s.getBoundingClientRect().top + 1025) break
        }
      return [
        i + 1,
        n.toFixed(1),
        Math.round(a.getBoundingClientRect().bottom - s.getBoundingClientRect().top),
      ]
    })
  })
  console.log(bounds)
  if (bounds.some(([, , y]) => y > 1025))
    throw new Error('Content would overlap a footer. Split the section before printing.')
  await page.pdf({
    path: 'docs/Flow.pdf',
    printBackground: true,
    preferCSSPageSize: true,
    tagged: true,
    outline: true,
  })
} finally {
  await browser.close()
}
