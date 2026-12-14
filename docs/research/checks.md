# Failure and verification matrix

Use these checks with the [product principles](../../PRINCIPLES.md). Each number identifies a principle. **Protected** means a specific automated check exercises a software behavior. **Partial** means a useful control exists but the risk remains. **Open** means validation or implementation is still needed. These labels describe this developer preview.

## Protect the words first

| Failure and affected writer | Required behavior | How to verify | State |
| --- | --- | --- | --- |
| A student loses a thought while picking a destination | 19. Capture immediately and defer filing. | Start offline, type without naming a folder, switch formats and save once. | Protected for an open session. Crash recovery of unsaved captures is open. |
| A pause is mistaken for the end of a journal entry | 10, 24, 30. Offer explicit dictation with a stop control. | Pause for five seconds in Brain dump. Resume, stop and confirm both parts remain. | Partial. Dictation has a two-minute ceiling. Wait through pauses is optional for commands. Test long pauses with real speakers. |
| Tentative speech overwrites an edit | 17, 23. Keep previews separate and append to the latest confirmed text. | Type during a slow transcript. Return different partial and final words. Inspect the saved Markdown. | Protected in [notebook tests](../../tests/notebook-browser.mjs). |
| A creator says “save note” as part of a quote | 11, 23. Separate commands from literal speech. | Send this phrase as provisional speech and as a replacement. Neither may save. | Protected for dictation, correction and the notebook command mic. The latter opens a save review. |
| A name, number or negative is misheard | 23, 29. Show the words and support repair of a single phrase. | Try “twelve tickets,” “do not buy them” and a corrected date. Count meaning errors and attempts to fix them. | Partial. Synthetic LFM3 testing misheard “twelve” as “well.” No accuracy guarantee. |
| An unexpected room sound activates a tool | 10, 11. Require deliberate mic access and review for consequential operations. | Deny access, hide the tab, cancel, then send late audio. Check tracks, drafts and tools. | Protected for tested browser transitions. Background speakers can still enter an active mic. |
| A student cannot speak in a shared room | 9, 24. Offer quiet typing and local playback controls. | Disable replies and finish the same entry without audio or a new mic request. | Protected for typed fallback. Test discoverability in real rooms. |

## Keep the interface understandable

| Failure and affected writer | Required behavior | How to verify | State |
| --- | --- | --- | --- |
| A late guess moves a writer to another format | 20, 22. Freeze the view after interaction. | Delay d1, edit the first line, then deliver a journal prediction. Check the format and selection. | Protected for format and text in [view tests](../../tests/writing-views-browser.mjs). Selection has a separate check. |
| An unwanted control returns | 21, 27. Respect hide, remember and forget separately. | Hide tags, remember the layout, reopen the same format and forget. Open a different format too. | Protected in [workspace tests](../../tests/workspace-browser.mjs). |
| A wrong model answer invents a capability | 11, 21. Validate IDs, current content and permission separately. | Supply an unknown tool, invalid scores, an outline without headings and a request to publish. Expect no side effects. | Protected by workspace and model fixtures. |
| Changing tools steals attention | 20, 29. Keep the editing surface stable. | Select a phrase and show two controls. Check the exact text range, undo, keyboard focus, scroll and screen reader announcements. | Partial. Selection has a [browser check](../../tests/workspace-browser.mjs). Long-page scroll, composition input and assistive technology need manual trials. |
| The model monopolizes the device | 16–18. Preserve an immediate fallback and cancel stale work. | Stall and abort inference. Measure typing, stop latency and tail delays in a warm and cold session. | Partial. Linux and simulated checks exist. Native Apple Silicon trials are open. |
| An accent increases correction cost | 23, 29. Measure repair burden for different speakers. | Compare equal tasks across volunteered speech varieties, noise, pace and languages. Report individual failures. | Open. Synthetic English recordings cannot support a fairness claim. |

## Protect ownership and context

| Failure and affected writer | Required behavior | How to verify | State |
| --- | --- | --- | --- |
| A creator’s ramble becomes someone else’s story | 25. Keep the source, show likely meaning changes, restore and revise. | Add a date in a synthetic rewrite. Compare source, undo the last revision, then restore the original. | Partial. [Review tests](../../tests/draftReview.test.ts) cover dates and negatives. Cues miss some paraphrases and languages. History is session-only. |
| A post includes a private reference | 3, 25–27. Limit context and preview exports. | Add a private neighbor, an embed and a personal hashtag. Inspect the model request and final export. | Partial. Linked page bodies stay out of drafting. A person must inspect every export. |
| A study answer appears before recall | 28. Reveal only on request. | Enter a term and definition, request a quiz, reveal and close. Compare the note byte for byte. | Protected for supported plain-text pairs. Learning outcomes remain open. |
| A note is easy to write and hard to recover | 5, 26. Preserve familiar dates and explain connections. | Find three similar posts, choose one and inspect its link or matching term. | Partial. The writing worker considers up to 512 pages. Cross-application provenance and passage jumps remain open. |
| A reminder silently becomes a commitment | 6, 11. Show the source before a change. | Compare a proposed task to the line, accept once, then undo. Check local time and notifications separately. | Partial. Operating-system delivery while the app is closed remains open. |
| A journal quietly becomes training data | 3, 27. Store only explicitly saved content and preferences. | Inspect diagnostics, layout and style storage. Forget the choices. Check external runtime logs separately. | Partial. No built-in remote telemetry. Local servers, extensions, synced folders and device sharing remain independent risks. |
| An external edit or interrupted save destroys a vault change | 2, 4. Refuse stale writes and preserve unsupported syntax. | Use a disposable vault. Edit externally, save locally and verify the other edit survives. Simulate a partial batch failure. | Protected for tested conflict paths. Multi-file writes are not atomic. |

## Decide what to ship

**An editor can drift into chat.** A creator asks for a tighter opening and gets an explanation, an invitation to keep talking or a rewritten ending. Principles 25 and 31 require usable copy and unchanged surrounding text. Test a targeted edit, a question about the page, unrelated small talk and a journal without invented advice. [Editor checks](../../tests/editor.test.ts) verify routing and scope. [Live writing trials](../../tests/live-writing.mts) use synthetic material. This risk remains **partial**. Ask actual writers how much they kept and what they had to fix.

Treat any unintended write, publication, permission grant, microphone reopening, lost confirmed edit or cross-note disclosure as a release blocker. Keep layouts reversible when this gate is satisfied. Treat task completion, repair effort, surprise, time to resume and perceived authorship as separate measures.

Compare a fixed layout, writer-selected tools and automatic suggestions in counterbalanced order. Use equivalent fictional tasks. Include a confidently wrong suggestion, a missing model, a long pause and one mid-sentence switch to typing. Ask participants to show where they would stop the mic and recover the source before giving hints.

Include teens and young adults separately, keyboard-only writers, people using assistive technology, and people with a range of speaking styles. Obtain appropriate consent and assent for minors. Avoid personal journals, real class recordings and sensitive writing. Keep measurements voluntary and content-free. Report counts and uncertainty for each group. Do not infer demographics from audio.

The [latency protocol](../LATENCY.md) covers timing, sample limits and hardware. The research reviews on [editing](editing.md), [adaptation](adaptation.md) [voice](voice.md) and [accessible review](access.md) explain why the release checks matter.
