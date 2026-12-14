import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expressionFor } from '../src/reactions'
import type { SparkState } from '../src/Sparks'

const cues = {
  idle: 'resting',
  listening: 'attentive',
  thinking: 'focused',
  searching: 'focused',
  transcribing: 'focused',
  tool: 'focused',
  writing: 'focused',
  choosing: 'focused',
  reading: 'speaking',
  speaking: 'speaking',
  review: 'curious',
  saved: 'pleased',
  matches: 'pleased',
} satisfies Record<SparkState, string>

test('each activity has a local reaction', () => {
  for (const state of Object.keys(cues) as SparkState[])
    assert.equal(expressionFor(state), cues[state], state)
})

test('a blocked action stays neutral even when spoken or paired with a result', () => {
  for (const state of Object.keys(cues) as SparkState[])
    assert.equal(expressionFor(state, true), 'steady', state)
})
