# What should change while someone writes?

**Keep the writer’s place. Adapt the help around it.** If someone starts talking on the way to class and finishes typing in a library, they should find the same words, the same decisions and an obvious way to continue. The cost of a bad prediction belongs to the product.

Flow is a private, voice-first Markdown editor. We reviewed 165 Exa search results across five research streams on 14 December 2026. The count includes duplicates and overlapping queries. The evidence below and in the four companion reviews draws on 32 distinct sources, including empirical studies, design guidance, a meta-analysis and product documentation. The aim is to identify failures worth preventing. This is a targeted review, with no claim to cover every editor or every writer.

## Who we’re designing for

These are situations to design and test for. One person may move through all four in a day. The app never needs to classify a person into one of them.

| Situation | What matters most | What should stay put | What may change |
| --- | --- | --- | --- |
| A student catching the end of class | Get the idea down before it disappears. Find it before the exam. | Original wording, class or date cues, return path | A short outline, tasks and optional study cards |
| A journal writer sharing a room | Think, pause, switch to silent typing and stay private. | Stop, current entry, local date, explicit save | A quieter view and details opened on request |
| A creator turning a ramble into a post | Keep personal voice and precise facts through revisions. | Source, current edit, restore and publication boundary | Draft structure, style, comparison and export preview |
| A writer using speech because typing is difficult | Recover from a recognition error without restarting. | Visible state, keyboard alternative, selected passage and undo | A correction preview or disambiguation choices |

## Evidence behind the priorities

- [Editing and ownership](editing.md) covers hurried capture, fragmented information, retrieving material, coursework organization, offline availability, revision history and loss of authorship.
- [Adaptive and generative interfaces](adaptation.md) compares fixed, writer-controlled and automatic menus. It also examines direct manipulation, human–AI guidelines and systems that generate or select interfaces.
- [Voice interaction](voice.md) covers dictation, speech repair, recognition disparities, turn-taking, privacy and unintended activation.
- [Accessibility and recovery](access.md) examines the cost of a pause, an error missed during playback or an edit made on another device.

Five additional sources connect those findings to specific writing situations.

1. [Pew Research Center, 2026](https://www.pewresearch.org/internet/2026/02/24/how-teens-use-and-view-ai/) surveyed 1,458 U.S. teens aged 13–17. Some 35% reported chatbot help editing their writing for school. This supports testing assistance with existing work. It does not establish a preference for automatic rewriting.
2. [Morehead and colleagues, 2019](https://doi.org/10.1080/09658211.2019.1569694) surveyed 577 college students who reported switching note-taking media based on course demands. Support switching between speech and keyboard, then test it in real classes. This survey did not test voice input.
3. [Yang and colleagues, 2021](https://doi.org/10.1037/bul0000309) synthesized 222 classroom studies with 48,478 students. Quizzing improved achievement on average, with results varying by conditions such as feedback. This motivates recall before revealing an answer. Flow’s own cards have no measured learning effect.
4. [Elsden, Durrant and Kirk, 2016](https://nrl.northumbria.ac.uk/id/eprint/35469/1/Elsden%20et%20al%20-%20Understanding%20smart%20journaling%20practices%20OA.pdf) interviewed 11 smart journal users and five other diarists. Participants sometimes shared selected memories. Make the boundary between a private page and an export explicit. A small, mostly UK sample cannot represent all teen journal writers.
5. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) gives normative guidance on keyboard use, predictable changes of context and status messages. Announce significant state changes without shifting focus. Assistive technology checks are still required before any conformance claim.

## How the evidence changes the product

A student says “Osmosis is on Friday’s quiz” while dictating. That line is content. An inferred task is a proposal. When the student adds a definition, a study aid can become available. Saying “quiz me” in command mode reveals the question and keeps the answer hidden. Closing the card returns to the page. A wrong tool suggestion must cost at most a dismissal and must never rewrite the note.

The same student may say “just my words” in the evening. An automatic choice gives way to the request immediately. A preference becomes durable only after “remember this layout.” Opening a journal should never require teaching the app about age, gender, personality or emotional state.

## What the evidence cannot tell us

Published studies do not establish Flow’s ideal header height, tolerable wait, accuracy in a particular language or the best arrangement for teenagers. Mobile dictation, visual analytics and smart-speaker results transfer imperfectly to long desktop writing. The prototype runs locally, but speaking in public can expose private information and local software can log requests. Usability, accessibility and privacy require separate checks.

See [the before and after editing example](editor.md) for the model’s exact wording. Use [the failure and verification matrix](checks.md) to evaluate each release. The binding product decisions live in [PRINCIPLES.md](../../PRINCIPLES.md). The [contributor instructions](../../AGENTS.md) make the checks part of implementation.
