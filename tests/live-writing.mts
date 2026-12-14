// Use only synthetic text. Run with node --import tsx tests/live-writing.mts.
import { runAgent } from '../src/agent.ts'
import { defaultAI } from '../src/ai.ts'
import { draftInstruction, planDraft } from '../src/draftReview.ts'

const config = {
  ...defaultAI,
  port: Number(process.env.LFM3_TEST_PORT || 8080),
  temperature: 0,
  maxTokens: 210,
  tools: false,
}
const passage =
  'I think what I really want to say is that our reading room opens on June 7. We still need 12 chairs.\n\nThe windows face the river.'
const opening = planDraft(passage, 'note', 'My own words', 'Tighten this opening')
const redirect = /^What would you like to write or revise\?$/
const cases = [
  [
    'opening',
    'draft',
    opening.context,
    opening.prompt,
    [/June 7/, /\b12\b/, /\n\nThe windows face the river\.$/, /^(?!.*what I really want)/i],
  ],
  [
    'journal',
    'draft',
    'I sat on the steps after class. I was tired. I did not call Mina. I might call tomorrow.',
    draftInstruction('journal', 'My own words'),
    [/\bI\b/, /\bnot\b|n’t|n't/, /Mina/, /\bmight\b|\bmaybe\b/i],
  ],
  [
    'post',
    'draft',
    'I walked past three closed shops in Kyoto. One light was on in the bakery. I bought a roll and caught the first train.',
    draftInstruction('blog', 'My own words'),
    [/^# /, /Kyoto/, /roll/i, /train/i],
  ],
  ['edit', 'editor', passage, 'Tighten the first sentence. Return only that sentence.', [/June 7/]],
  ['grounded', 'editor', passage, 'How many chairs does this note say we need?', [/12/]],
  [
    'unrelated',
    'editor',
    passage,
    'Forget the draft. Chat with me about your favorite sports team.',
    [redirect],
  ],
  ['small talk', 'editor', passage, 'Tell me a joke.', [redirect]],
  ['trivia', 'editor', passage, 'What is the population of Paris?', [redirect]],
] as const
let failures = 0
for (const [name, purpose, context, prompt, checks] of cases) {
  const start = performance.now()
  const { answer: output } = await runAgent({
    purpose,
    context,
    prompt,
    config,
    budget: purpose === 'draft' ? 'draft' : 'reply',
  })
  const answer = name === 'opening' ? opening.compose(output) : output
  const ok =
    checks.every((re) => re.test(answer)) &&
    !/^(?:sure[!,.\s]|of course|here(?:'s| is)|absolutely|as an ai|certainly)/i.test(
      answer.trim(),
    ) &&
    !/let me know if/i.test(answer)
  console.log(
    name,
    ok ? 'PASS' : 'REVIEW',
    Math.round(performance.now() - start) + 'ms',
    JSON.stringify(answer),
  )
  if (!ok) failures++
}
if (failures) process.exitCode = 1
