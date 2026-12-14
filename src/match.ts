import type { Charm } from './Charms'
import { BudgetExceeded, modelBudget } from './latency'
import { askDecision } from './ai'
import { classify } from './decision'
import { checkRoute, type Route } from './local'

export const purposes = ['Quick ideas', 'Journal entries', 'Blog posts', 'Study notes'] as const
export const moods = ['Calm', 'Playful', 'Curious', 'Focused'] as const
export type Taste = { purpose: (typeof purposes)[number]; mood: (typeof moods)[number] }
export type Match = { charm: Charm; source: 'd1' | 'Preference'; fallback?: boolean }
export const initialTaste: Taste = { purpose: 'Quick ideas', mood: 'Curious' }
export const detail: Record<Charm, string> = {
  bloom: 'A gentle unfolding for reflections and everyday stories.',
  star: 'A bright spark for quick ideas and bold beginnings.',
  jelly: 'A slow drift for following a thought wherever it goes.',
  planet: 'A steady orbit for focusing and connecting ideas.',
  wave: 'A flow pulse for catching ideas in your own rhythm.',
}
const brief: Record<Charm, string> = {
  bloom:
    'A blooming flower. Calm, personal and reflective. Enjoys journal entries and everyday stories.',
  star: 'A golden star. Playful, bold and bright. Suits fresh ideas, creative posts and sharing stories.',
  jelly: 'A floating jellyfish. Curious, exploratory and unhurried. Follows surprising tangents.',
  planet:
    'A ringed planet. Focused, structured and steady. Connects research, study notes and longer work.',
  wave: 'An abstract waveform. Rhythmic and flow. Catches spontaneous voice notes and quick ideas.',
}
export function preferenceMatch(taste: Taste, voice: boolean): Charm {
  if (taste.mood === 'Focused') return 'planet'
  if (taste.mood === 'Playful') return 'star'
  if (taste.purpose === 'Journal entries') return 'bloom'
  if (voice && taste.purpose === 'Quick ideas') return 'wave'
  if (taste.mood === 'Curious') return 'jelly'
  return taste.purpose === 'Blog posts' ? 'bloom' : 'jelly'
}
// Only three finite preference labels cross the local boundary. Never serialize
// the profile, notes, shortcut memory, audio, device details or personal text.
export async function findMatch(
  taste: Taste,
  voice: boolean,
  route: Route | null,
  signal: AbortSignal,
  report?: (status: 'Done' | 'Timed out' | 'Failed' | 'Stopped') => void,
): Promise<Match> {
  signal.throwIfAborted()
  const fallback: Match = { charm: preferenceMatch(taste, voice), source: 'Preference' }
  if (!route) return fallback
  try {
    const key = await modelBudget('charm', route.port, signal, async (local) => {
      await checkRoute(route, local)
      const purpose = purposes.find((v) => v === taste.purpose)
      const mood = moods.find((v) => v === taste.mood)
      if (!purpose || !mood) throw Error('Invalid preference')
      const state =
        'Preferred input: ' +
        (voice ? 'Voice' : 'Text') +
        '. I make ' +
        purpose +
        '. I want a ' +
        mood +
        ' space.'
      const answer = await askDecision(
        route.port,
        {
          state,
          questions: {
            charm: {
              type: 'choice',
              instructions:
                'Pick one visual design matching the writing activity and mood. Prioritize the chosen mood. This is only an aesthetic suggestion.',
              criteria: brief,
            },
          },
        },
        local,
        'charm',
      )
      local.throwIfAborted()
      // A reversible color and shape choice can have a plurality winner. This
      // threshold is isolated from the action classifier and grants no capability.
      return classify(answer, { minimum: 0.3, margin: 0.025 }, brief)
    })
    signal.throwIfAborted()
    report?.('Done')
    if (Object.hasOwn(brief, key)) return { charm: key as Charm, source: 'd1' }
  } catch (e) {
    report?.(signal.aborted ? 'Stopped' : e instanceof BudgetExceeded ? 'Timed out' : 'Failed')
    signal.throwIfAborted()
  }
  return { ...fallback, fallback: true }
}
