# Working on Flow

Read PRINCIPLES.md before editing. Preserve those principles in every change.

## Local AI and responsiveness

- For every new or changed capability, identify what local inference could improve, the immediate behavior without it and the longest useful wait. Register the use case in `src/latency.ts` and document the fallback in `docs/LATENCY.md`. A new call needs a budget before it ships.
- Keep keystrokes, navigation, recording controls, basic search, animation and the first usable quick result independent of inference. Start optional improvements asynchronously, keep them reviewable and let direct requests preempt them. Yield or move heavy preparation off the UI thread.
- Use one monotonic deadline across route verification, preprocessing, inference, retries and all tool rounds for an action. Never restart it per step. Propagate cancellation and check the deadline before tool dispatch and result delivery. Discard stale responses when the person edits, navigates, cancels or changes scope.
- Test fast, unavailable, slow and cancellation-ignoring models. Prove the UI remains usable and that late results cannot change state, invoke tools or replace a choice. Record the budget and actual duration in opt-in Geek mode. Measure first usable feedback, input delay and completion on target Apple Silicon before raising a cap or claiming performance. Document the device and sample size.

## Delivery and privacy

- Keep the editor usable without a server, credentials or AI. Bundle assets locally. Never add remote telemetry, cloud fallbacks or remote embeds. Geek mode is opt-in and memory-only. Record measured counts, durations, model IDs and allowlisted tool names only. Never log notes, prompts, media, keys or tool payloads.
- Bound inference to explicit local runtimes and the selected context. Treat Markdown and model output as untrusted. Show previews and require a person's choice before applying or exporting.
- Test vault writes against disposable fixtures only. Preserve original source, frontmatter and unrelated files. Check conflicts and failure paths. Never commit vault data, model weights, tokens, logs or local settings.
- Keep graph edges explainable. Link tasks to source text and use local time for reminders. Ask before system notifications.
- Give controls accessible names, visible focus and keyboard access. Check the primary workflows at desktop and narrow widths. Keep expensive indexing and inference out of the typing path.
- Run npm test and npm run build before handoff. Document untested platforms and distinguish real model tests from fixtures. Update the report when capabilities change.
- Keep speech and typing available together across modes. Check onboarding, profile changes, mic cancellation, local-only transcription, spoken disambiguation and text fallback. Never store raw recordings or transcript logs. Never grant microphone access based on a profile default.
- Build decisions from currently enabled capabilities. Keep user-approved aliases local, editable and erasable. Never train on incidental speech, use confidence to grant access, or treat an ambiguous match as authorization. Check the tool allowlist both at model dispatch and execution.
- Pair voice animations with text. Respect reduced motion. Run the voice, memory and conversation browser suites for interaction changes. Keep live-model measurements separate from simulated browser tests.
- Keep charm matching separate from command routing. Use only the three declared preferences after a request. Keep suggestions optional, label the offline fallback and preserve manual picks. Run the charm and match browser tests for setup changes.

## Changes to Flow’s adaptive interface

- Read [the evidence and release checks](docs/research/README.md) with PRINCIPLES.md. Identify the persona, failure to prevent, automatic behavior, explicit override, offline behavior and a measurable check for each change. Label proposals and measurements separately.
- Register trusted writing aids in src/workspaceRegistry.ts. Include a stable ID, label, model hint, aliases, placement and fallback. Register the local React rendering, availability predicate, microphone and keyboard paths, focus and empty states, and tests. Keep model choices strictly validated against the shipped registry. No downloaded UI code, generated JSX, HTML or event handlers.
- Preserve the editor instance, selection, scroll and undo stack when adding an aid. Change the minimum necessary. Test a wrong prediction, cancellation, a stale response, explicit hide, focus only, remember, reset and forget. Keep partial output separate from final text and tools. Never interpret a dictated selection replacement as a command.
- Keep the original source recoverable in an unsaved writing session. Test edits made during speech, a quantity changed by a revision, a negative removed, an unfamiliar name, unavailable audio and accidental commands. A warning is a review cue, never verification. Test release on stop, cancel, hidden tab and navigation. Use synthetic material for automated tests.
- Run tests/notebook-browser.mjs, tests/workspace-browser.mjs, tests/writing-views-browser.mjs and tests/capture-browser.mjs for notebook changes alongside the voice and latency checks above. Exercise the Go launcher tests and install fixtures when changing desktop delivery. Document any missing hardware, accessibility and human validation.

## Writing is the product

- Begin with the writer’s task. Keep the page central and exchanges short. A revision should yield usable copy without a greeting, an explanation of the rewrite or an invitation to keep chatting. Ground feedback in a specific passage. Use a brief question to request missing context or return to writing.
- Keep editorial, draft, structured extraction and literal speech instructions separate. Drafts and extractions are tool-free. Never polish raw dictation implicitly. Preserve names, quantities, negations, uncertainty, language and point of view. Include only the requested passage when its boundaries can be determined. Verify untouched paragraphs exactly. Preserve the source and one-step undo.
- Test a journal without unasked advice, a post without invented details, an edit without chat framing, a note question, unrelated small talk and a tool request. Use tests/editor.test.ts and the optional tests/live-writing.mts alongside the notebook checks. Check quality by reading the results. A pattern match cannot establish voice, factual accuracy or how much work a writer saved.
- Preserve deliberate stop controls and review of voice saves. Exercise pauses, audible and quiet review, single-phrase correction, keyboard and VoiceOver with assistive technology users. Record untested paths.
