import type { SparkState } from './Sparks'

// Interpret only the app's own activity. No recording, command, answer or note
// can supply an expression or change which tools Flow is allowed to run.
export function expressionFor(state: SparkState, blocked = false) {
  if (blocked) return 'steady'
  switch (state) {
    case 'listening':
      return 'attentive'
    case 'thinking':
    case 'searching':
    case 'transcribing':
    case 'tool':
    case 'writing':
    case 'choosing':
      return 'focused'
    case 'reading':
    case 'speaking':
      return 'speaking'
    case 'review':
      return 'curious'
    case 'saved':
    case 'matches':
      return 'pleased'
    case 'idle':
      return 'resting'
  }
}
