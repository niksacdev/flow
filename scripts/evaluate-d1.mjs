// Offline, text-only evaluation. No user vocabulary, notes, tools or audio.
import http from 'node:http'
import { parseArgs } from 'node:util'
import { parseCommand } from '../src/voiceCommands.ts'
import { suggest, navigationTargets } from '../src/vocabulary.ts'

import { criteria, decisionPrompt, classify } from '../src/decision.ts'

// One ordinary command, one imperfect transcript and one paraphrase per intent.
// Keep these out of the seeds. Do not tune thresholds on this holdout.
export const examples = Object.entries({
  tasks: [
    'Please display my tasks.',
    'pull up the taks list',
    'Which things are still on my checklist?',
  ],
  graph: [
    'Open the connection graph.',
    'pull up the netwrok',
    'Visualize the relationships among these pages.',
  ],
  settings: [
    'Go to workspace settings.',
    'take me to prefernces',
    'Where can I adjust Flow options?',
  ],
  assistant: [
    'Show the AI assistant.',
    'bring up the hepler',
    'Let me chat with the writing assistant.',
  ],
  notes: ['List all notes.', 'bring up my notebok', 'Show a complete inventory of pages.'],
  help: ['Show voice commands.', 'list voice shortucts', 'Which phrases does Flow understand?'],
  search: ['Open the search bar.', 'bring up my fidner', 'Bring up the note lookup box.'],
  sidebar: ['Expand the sidebar.', 'show the navigaton rail', 'Bring the left menu into view.'],
  home: ['Go to my home page.', 'take me hmoe', 'Navigate to the welcome screen.'],
  back: ['Go to the previous note.', 'one step bakc', 'Return to the last page I visited.'],
  forward: ['Go to the next note.', 'one step forwad', 'Advance through my page history.'],
  focus: ['Enter focus mode.', 'hide distractons', 'Give me a distraction free writing space.'],
  clarify: [
    'Never open the graph.',
    'Do not show the sidebar.',
    'Cancel that.',
    'My assistant wrote a letter.',
    'He said open preferences.',
    'I went back home early.',
    'Show tasks and settings.',
    'Open search then go back.',
    'The other one.',
    'Please do it.',
    'Maybe the left or the right panel?',
    'Delete the notebook.',
  ],
}).flatMap(([expected, phrases]) => phrases.map((state) => ({ expected, state })))

function options(argv) {
  const { values, tokens } = parseArgs({
    tokens: true,
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      port: { type: 'string' },
      baseline: { type: 'boolean' },
      'min-probability': { type: 'string' },
      margin: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  const names = tokens.filter((token) => token.kind === 'option').map((token) => token.name)
  if (new Set(names).size !== names.length) throw Error('Each option can only be used once.')
  if (values.help) return { help: true }
  if (!!values.baseline === (values.port !== undefined))
    throw Error('Choose exactly one of --baseline or --port PORT.')
  if (values.baseline && (values['min-probability'] !== undefined || values.margin !== undefined))
    throw Error('Thresholds require --port.')
  if (
    !values.baseline &&
    (!/^[1-9]\d{3,4}$/.test(values.port) || +values.port < 1024 || +values.port > 65535)
  )
    throw Error('Expected a loopback port from 1024 to 65535.')
  function probability(value) {
    if (!/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(value))
      throw Error('Thresholds must be decimal probabilities from 0 to 1.')
    return Number(value)
  }
  return {
    port: values.baseline ? undefined : Number(values.port),
    minimum: probability(values['min-probability'] ?? '0.8'),
    margin: probability(values.margin ?? '0.1'),
  }
}

function baseline(state) {
  let command = parseCommand(state)
  if (command.action === 'unknown') {
    const guess = suggest([], state)
    if (guess) command = parseCommand(guess.target)
  }
  return !command.value && Object.hasOwn(criteria, command.action) ? command.action : 'clarify'
}

// No proxy, DNS, redirects or user-supplied hosts. Never echo a server's payload.
function query(port, state) {
  const prompt = decisionPrompt(state)
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/v1/systemone',
        method: 'POST',
        agent: false,
        signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json' },
      },
      (res) => {
        res.on('error', () => reject(Error('Local response interrupted.')))
        if (res.statusCode !== 200) {
          res.destroy()
          reject(Error('Expected llama.cpp /v1/systemone, got HTTP ' + res.statusCode))
          return
        }
        let payload = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          payload += chunk
          if (payload.length > 65536) {
            res.destroy()
            reject(Error('Oversized local response.'))
          }
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(payload).answers.route)
          } catch {
            reject(Error('Invalid decision response.'))
          }
        })
      },
    )
    req.on('error', () =>
      reject(Error('Could not reach local d1 on the selected port within 30 seconds.')),
    )
    req.end(prompt)
  })
}

function metrics(predictions) {
  let correct = 0,
    rejects = 0,
    correctActions = 0,
    falseActions = 0
  predictions.forEach((label, i) => {
    const expected = examples[i].expected
    if (label === expected) correct++
    if (label === 'clarify') rejects++
    else if (expected === 'clarify') falseActions++
    else if (label === expected) correctActions++
  })
  const total = predictions.length
  return {
    total,
    correct,
    accuracy: correct / total,
    rejects,
    rejectRate: rejects / total,
    correctActions,
    falseActions,
  }
}

export async function evaluate(argv) {
  const config = options(argv)
  if (config.help)
    return 'node scripts/evaluate-d1.mjs --baseline | --port PORT [--min-probability 0.8] [--margin 0.1]'
  const labels = navigationTargets.map((t) => parseCommand(t).action)
  if (
    new Set(labels).size !== Object.keys(criteria).length - 1 ||
    labels.some((label) => label === 'clarify' || !Object.hasOwn(criteria, label))
  )
    throw Error('Review the evaluation after changing command vocabulary.')
  const seeded = examples.map(({ state }) => baseline(state))
  const report = { seeded: metrics(seeded) }
  if (config.port) {
    const predictions = []
    for (const { state } of examples)
      predictions.push(classify(await query(config.port, state), config))
    report.thresholds = { minimum: config.minimum, margin: config.margin }
    report.decisionServer = metrics(predictions)
    report.seededThenDecision = metrics(
      seeded.map((label, i) => (label === 'clarify' ? predictions[i] : label)),
    )
  }
  return report
}

if (import.meta.main) {
  try {
    const report = await evaluate(process.argv.slice(2))
    console.log(typeof report === 'string' ? report : JSON.stringify(report, null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
