import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { runAgent, type AgentStep, type ExternalTool } from '../src/agent'
import { defaultAI } from '../src/ai'

const config = { ...defaultAI, tools: true, temperature: 0.2, maxTokens: 512, maxSteps: 5 }
const input = {
  config,
  prompt: 'Use the tools to help me.',
  context:
    'Heading\n- [ ] Buy milk\n- [x] Pay bill\nSee [[Notes]] and [page](https://example.org/).',
}
const final = { choices: [{ finish_reason: 'stop', message: { content: 'Here is my answer.' } }] }
const toolCall = (name: string, args = '{}', id = 'id1') => ({
  model: 'lfm3-omni',
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        role: 'assistant',
        content: '',
        tool_calls: [{ id, type: 'function', function: { name, arguments: args } }],
      },
    },
  ],
  usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
  timings: { prompt_ms: 25, predicted_ms: 560, predicted_per_second: 15.2 },
})
function fixture(t: TestContext, ...responses: unknown[]) {
  const requests: Record<string, any>[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/chat/completions')
    requests.push(JSON.parse(String(opts.body)))
    return Response.json(responses.shift())
  })
  return requests
}
const external: ExternalTool = {
  name: 'test_bridge',
  description: 'An approved external source',
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  execute: async () => 'Approved excerpt',
}

test('a scoped loop returns native function results and separate review-only proposals', async (t) => {
  const requests = fixture(
    t,
    toolCall('list_tasks'),
    toolCall('list_links', '{}', 'id2'),
    toolCall('search_text', '{"query":"milk"}', 'id3'),
    toolCall('propose_change', '{"text":"New passage"}', 'id4'),
    final,
  )
  const events: AgentStep[] = []
  const result = await runAgent({ ...input, onStep: (s) => events.push(s) })
  assert.equal(requests.length, 5)
  assert.equal(requests[0].tool_choice, 'auto')
  assert.equal(requests[0].parallel_tool_calls, false)
  assert.equal(requests[0].temperature, 0.2)
  assert.equal(requests[0].max_tokens, 512)
  assert.equal(requests[0].stream, false)
  assert.equal(requests[1].messages.at(-2).role, 'assistant')
  assert.equal(requests[1].messages.at(-1).role, 'tool')
  assert.equal(requests[1].messages.at(-1).tool_call_id, 'id1')
  const output = requests.slice(1).map((r) => JSON.parse(r.messages.at(-1).content))
  assert.deepEqual(output[0].open, [{ text: 'Buy milk', line: 2 }])
  assert.deepEqual(output[0].completed, [{ text: 'Pay bill', line: 3 }])
  assert.deepEqual(output[1].links, ['[[Notes]]', '[page](https://example.org/)'])
  assert.deepEqual(output[2].matches, [{ line: 2, text: '- [ ] Buy milk' }])
  assert.equal(output[3].applied, false)
  assert.equal(result.answer, 'Here is my answer.')
  assert.deepEqual(result.proposals, ['New passage'])
  assert.deepEqual(result.steps, events)
  assert.equal(result.steps[0].tokensPerSecond, 15.2)
  assert.equal(result.steps[0].generationMs, 560)
  assert.equal(result.steps[0].promptMs, 25)
  assert.equal(result.steps[0].promptTokens, 50)
  assert.equal(result.steps[0].completionTokens, 10)
  assert.equal(result.steps[0].totalTokens, 60)
  assert.equal(result.steps[4].totalTokens, undefined)
  assert.deepEqual(
    result.steps.flatMap((s) => s.tools.map((t) => t.name)),
    ['list_tasks', 'list_links', 'search_text', 'propose_change'],
  )
  assert(!JSON.stringify(result.steps).includes('milk'))
})

test('disabled tools are never offered or dispatched', async (t) => {
  const requests = fixture(t, toolCall(external.name))
  await assert.rejects(
    runAgent({ ...input, config: defaultAI, externalTools: [external] }),
    /disabled/,
  )
  assert.equal(requests.length, 1)
  assert(!('tools' in requests[0]))
})

test('a previous suggestion cannot become a task, link or search hit on the page', async (t) => {
  const previousExchange = '- [ ] Buy cake\n[[Birthday]]'
  const requests = fixture(
    t,
    toolCall('list_tasks'),
    toolCall('list_links', '{}', 'id2'),
    toolCall('search_text', '{"query":"cake"}', 'id3'),
    final,
    toolCall('list_tasks'),
    final,
  )
  await runAgent({ ...input, previousExchange })
  assert.match(requests[0].messages[1].content, /Buy cake/)
  const [tasks, links, search] = requests.slice(1).map((r) => JSON.parse(r.messages.at(-1).content))
  assert.equal(tasks.count, 2)
  assert.equal(links.count, 2)
  assert.equal(search.count, 0)
  await runAgent({ ...input, previousExchange, onlyTool: 'list_tasks' })
  assert.doesNotMatch(JSON.stringify(requests.slice(4)), /cake|Birthday/)
})

test('rejects invalid arguments, extra fields, unknown names, batches and malformed calls', async (t) => {
  const batch = toolCall('test_bridge')
  batch.choices[0].message.tool_calls.push(toolCall('list_tasks').choices[0].message.tool_calls[0])
  const payloads = [
    toolCall('constructor'),
    toolCall('test_bridge', '{"path":"new.md"}'),
    toolCall('search_text', '{"query":true}'),
    toolCall('search_text', '{}'),
    toolCall('propose_change', '{"text":"   "}'),
    toolCall('list_links', '{bad}'),
    toolCall('test_bridge', '{"__proto__":"malicious"}'),
    batch,
    toolCall('list_links', '{}', ''),
  ]
  const requests = fixture(t, ...payloads)
  const execute = t.mock.fn(external.execute)
  for (const _ of payloads)
    await assert.rejects(
      runAgent({ ...input, externalTools: [{ ...external, execute }] }),
      /allowed list|invalid|single complete/i,
    )
  assert.equal(requests.length, payloads.length)
  assert.equal(execute.mock.callCount(), 0)
})

test('repeated calls, reused ids and exhausting the step budget stop before another action', async (t) => {
  const calls = fixture(
    t,
    toolCall('test_bridge'),
    toolCall('test_bridge', '{}', 'id2'),
    toolCall('list_links'),
    toolCall('test_bridge'),
    toolCall('test_bridge'),
  )
  const execute = t.mock.fn(external.execute)
  const cfg = { ...input, externalTools: [{ ...external, execute }] }
  await assert.rejects(runAgent(cfg), /repeated/)
  await assert.rejects(runAgent(cfg), /repeated/)
  await assert.rejects(runAgent({ ...cfg, config: { ...config, maxSteps: 1 } }), /step limit/)
  assert.equal(calls.length, 5)
  assert.equal(execute.mock.callCount(), 1)
  assert.equal(calls[1].messages.at(-1).content, 'Approved excerpt')
})

test('stops a pending adapter immediately on cancellation and never resubmits its result', async (t) => {
  const requests = fixture(t, toolCall('test_bridge'))
  const abort = new AbortController()
  const execute = async () => {
    abort.abort()
    return new Promise<string>(() => {})
  }
  await assert.rejects(
    runAgent({ ...input, signal: abort.signal, externalTools: [{ ...external, execute }] }),
    { name: 'AbortError' },
  )
  assert.equal(requests.length, 1)
})

test('a disallowed schema, duplicate name and invalid step count fail before inference', async (t) => {
  const requests = fixture(t)
  await assert.rejects(
    runAgent({ ...input, externalTools: [{ ...external, name: 'list_links' }] }),
    /Duplicate/,
  )
  await assert.rejects(
    runAgent({ ...input, externalTools: [{ ...external, inputSchema: { type: 'object' } }] }),
    /Unsupported/,
  )
  await assert.rejects(runAgent({ ...input, config: { ...config, maxSteps: 999 } }), /Step limit/)
  assert.equal(requests.length, 0)
})

test('distinguishes tool markup from structured calls and never guesses missing metrics', async (t) => {
  const requests = fixture(
    t,
    { choices: [{ message: { content: '<tool_call>list_tasks</tool_call>' } }] },
    final,
  )
  await assert.rejects(runAgent(input), /structured tool call/)
  const result = await runAgent(input)
  assert.equal(requests.length, 2)
  assert.equal(result.steps[0].promptTokens, undefined)
  assert.equal(result.steps[0].generationMs, undefined)
  assert.deepEqual(result.steps[0].tools, [])
})

if (process.env.LFM3_TEST_PORT) {
  test('live LFM3 uses native calls, receives scoped task results and supplies actual timing data', async () => {
    const result = await runAgent({
      ...input,
      prompt: 'Use list_tasks to list any open tasks.',
      config: { ...config, temperature: 0, port: Number(process.env.LFM3_TEST_PORT) },
    })
    assert.equal(result.steps[0].tools[0].name, 'list_tasks')
    assert.equal(result.steps.at(-1)?.finishReason, 'stop')
    assert.match(result.answer, /milk/i)
    assert(result.steps.every((s) => Number(s.totalTokens) > 0 && Number(s.generationMs) > 0))
  })
}

test('trace excludes arbitrary provider metadata, note text, injected error details and non-numeric counts', async (t) => {
  const secret = 'private-material'
  fixture(t, {
    model: secret,
    choices: [{ finish_reason: secret, message: { content: secret } }],
    usage: { prompt_tokens: secret, total_tokens: -1 },
  })
  const steps: AgentStep[] = []
  await assert.rejects(runAgent({ ...input, onStep: (s) => steps.push(s) }), /complete answer/)
  assert.equal(steps.length, 1)
  assert.equal(steps[0].promptTokens, undefined)
  assert.equal(steps[0].totalTokens, undefined)
  assert(!JSON.stringify(steps).includes(secret))
})
test('A confirmed tool choice narrows both the model request and actual dispatch', async (t) => {
  const requests = fixture(
    t,
    toolCall('list_tasks'),
    final,
    toolCall('propose_change', '{"text":"injected"}'),
  )
  const scoped = {
    ...input,
    context: input.context + '\nPrivate journal entry',
    onlyTool: 'list_tasks',
  }
  const result = await runAgent(scoped)
  assert.equal(result.steps[0].tools[0].name, 'list_tasks')
  assert.equal(requests[0].tool_choice, 'auto')
  assert.deepEqual(
    requests[0].tools.map((tool: any) => tool.function.name),
    ['list_tasks'],
  )
  assert.deepEqual(requests[1].tools, requests[0].tools)
  assert.equal(requests[1].tool_choice, 'none')
  assert.doesNotMatch(JSON.stringify(requests), /Private journal entry|example\.org/)
  assert.doesNotMatch(JSON.stringify(requests[0]), /Buy milk/)
  assert.match(requests[1].messages.at(-1).content, /Buy milk/)
  await assert.rejects(runAgent(scoped))
  await assert.rejects(runAgent({ ...scoped, config: { ...config, tools: false } }), /unavailable/)
  assert.equal(requests.length, 3)
})

test('one confirmation permits exactly one call, even when the next arguments change', async (t) => {
  const requests = fixture(
    t,
    final,
    toolCall('search_text', '{"query":"milk"}'),
    toolCall('search_text', '{"query":"unrelated"}', 'id2'),
  )
  const scoped = { ...input, onlyTool: 'search_text' }
  await assert.rejects(runAgent(scoped), /confirmed tool did not run/)
  await assert.rejects(runAgent(scoped), /second tool call/)
  assert.equal(requests.length, 3)
  assert.equal(requests[2].tool_choice, 'none')
  assert.equal(requests[2].messages.at(-1).tool_call_id, 'id1')
})

test('ambiguous or failed model responses cannot trigger an external read', async (t) => {
  const response = toolCall(external.name)
  const choice = response.choices[0]
  const payloads = [
    { ...response, error: { message: 'untrusted' } },
    { ...response, choices: [choice, choice] },
    { ...response, choices: [{ ...choice, index: 1 }] },
    { ...response, choices: [{ ...choice, message: { ...choice.message, role: 'tool' } }] },
    { ...response, choices: [{ ...choice, message: { ...choice.message, function_call: {} } }] },
  ]
  fixture(t, ...payloads)
  const execute = t.mock.fn(external.execute)
  for (const _ of payloads)
    await assert.rejects(
      runAgent({ ...input, externalTools: [{ ...external, execute }] }),
      /response/,
    )
  assert.equal(execute.mock.callCount(), 0)
})
