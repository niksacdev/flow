import {
  Compass,
  BookOpen,
  Camera,
  FileText,
  Lightbulb,
  MapPin,
  NotebookPen,
  Coffee,
  Briefcase,
  Mountain,
  Origami,
  PenLine,
  Palette,
  type LucideIcon,
} from 'lucide-react'
import type { Note } from './types'
export const icons: Record<string, LucideIcon> = {
  compass: Compass,
  book: BookOpen,
  camera: Camera,
  file: FileText,
  bulb: Lightbulb,
  pin: MapPin,
  pen: NotebookPen,
  coffee: Coffee,
  work: Briefcase,
  mountain: Mountain,
  origami: Origami,
  write: PenLine,
  art: Palette,
}
export const colors: Record<string, string> = {
  compass: '#1b795f',
  book: '#9672b6',
  camera: '#6187b7',
  bulb: '#c88b29',
  pin: '#c57050',
  pen: '#9d7099',
  coffee: '#a06748',
  work: '#617cb3',
  mountain: '#658c75',
  origami: '#bb715a',
  write: '#61816f',
  art: '#c87867',
}
export function Glyph({ note, size = 17 }: { note: Note; size?: number }) {
  const Icon = icons[note.icon] || FileText
  return <Icon size={size} color={colors[note.icon] || '#777b77'} />
}
function page(
  id: string,
  title: string,
  folder: string,
  icon: string,
  body: string,
  favorite = false,
): Note {
  return { id, title, folder, icon, body, favorite }
}
export const demo = [
  page(
    'japan',
    'Japan field notes',
    'Travel',
    'compass',
    `#travel #japan #journal

Two weeks in Japan, with a little less planning and a lot more wandering. A place to collect the details I want to remember.

## Kyoto, early morning

The best part of Kyoto is the hour before the city wakes up. We followed a narrow canal from **Gion** to the river, stopping for coffee at a tiny shop with just four seats.

> Leave space in the day for a wrong turn.

## Before we leave

- [x] Book the train from Tokyo to Kyoto
- [ ] Reserve a night at a ryokan in Hakone
- [ ] Pick up film for the camera

## Places to revisit

Start with [[Kyoto coffee guide]] and take the long way back through the gardens. Bring the small camera from [[Photography kit]].`,
    true,
  ),
  page(
    'books',
    'Reading list',
    'Personal',
    'book',
    `#books #personal

## On my shelf

- The Creative Act — Rick Rubin
- In Praise of Shadows — Junichiro Tanizaki
- Invisible Cities — Italo Calvino

I need to return the library books tomorrow at 4 pm.`,
    true,
  ),
  page(
    'ideas',
    'Idea garden',
    'Writing',
    'bulb',
    `#ideas #writing

## Seeds for essays

- The art of a slow morning
- How walking changes the way we think
- An ode to the pocket notebook

I should draft the opening paragraph for the next newsletter.`,
    true,
  ),
  page(
    'kyoto',
    'Kyoto coffee guide',
    'Travel',
    'coffee',
    `#japan #travel

## A morning walk

Start at the river near Gion. Try a pour-over at Weekenders Coffee. These belong in [[Japan field notes]].`,
  ),
  page(
    'tokyo',
    'Tokyo itinerary',
    'Travel',
    'pin',
    `#travel #japan

## Day one

An early train to Ueno, then a slow walk to Yanaka. See [[Japan field notes]].`,
  ),
  page(
    'photo',
    'Photography kit',
    'Travel',
    'camera',
    `#photography #travel

Bring the small camera, a 35mm lens, spare batteries and two rolls of film.`,
  ),
  page(
    'hike',
    'Hakone trails',
    'Travel',
    'mountain',
    `#japan #travel

A lake walk and a night at a ryokan. Check the last bus and pick up a paper map.`,
  ),
  page(
    'notes',
    'Morning pages',
    'Personal',
    'pen',
    `#journal

Write a page before breakfast. Keep it simple.`,
  ),
  page(
    'work',
    'Studio roadmap',
    'Projects',
    'work',
    `#design

## This month

- [ ] Sketch the studio homepage
- [ ] Choose a print partner`,
  ),
  page(
    'letter',
    'Sunday newsletter',
    'Writing',
    'write',
    `#writing

## A little further afield

A monthly letter about making things. Drafts from [[Idea garden]].`,
  ),
  page(
    'liquid-explained',
    'Liquid models, explained',
    'Writing',
    'write',
    `#draft #liquid #ai #blog

A Liquid model can run on the same laptop where I write. That changes what I’m willing to ask it.

## The question in my margin

Halfway through a draft I often leave myself a question. Where did I first hear this story? A search for the exact words rarely works because I’ve already rewritten them.

A small language model can help connect a rough description to a handful of passages. I still want to see each original line before I quote it.

## What stays on the desk

For the next blog post, I’ll try the same question with Wi-Fi turned off. The setup is in [[A Liquid AI notebook]].`,
  ),
  page(
    'liquid-notebook',
    'A Liquid AI notebook',
    'Writing',
    'pen',
    `#draft #liquid #ai #blog

For this blog experiment, I’m giving a Liquid model three short drafts, a noisy recording and one question I already know the answer to.

## A test on my Mac

First, I’ll mark the sentence that settles the question. Then I’ll disconnect the network and ask for the source in my own words. I’ll keep the first answer, even if it’s wrong.

The introduction lives in [[Liquid models, explained]]. The recording comes from [[Writing by voice, offline]].`,
  ),
  page(
    'liquid-voice',
    'Writing by voice, offline',
    'Writing',
    'origami',
    `#draft #liquid #ai #blog

The best test for a Liquid model might be the voice memo I recorded beside a passing bus.

## A sentence on the move

I can hear the brakes, two footsteps and the start of an idea for the blog. Halfway through, I change my mind about the ending.

I want to compare the transcript with my handwritten version. Which ending survives? The test notes are in [[A Liquid AI notebook]].`,
  ),
]
export function tagLine(body: string) {
  const match = body.match(/^(?:#[\p{L}\p{N}_/-]+[ \t]*)+(?:\r?\n){1,2}/u)
  return { header: match?.[0] || '', content: body.slice(match?.[0].length || 0) }
}
