# How long can local AI take?

Keep the editor ready to use. An optional suggestion is useful only if it arrives while the same request is still relevant. These initial limits are product decisions for testing, measured from the start of model work. Apple Silicon measurements are still needed.

## What happens at the limit

| Use case | Maximum model wait | What the writer can do |
| --- | ---: | --- |
| Typing, navigation, undo, recording controls, exact commands, note lookup, charm motion | 0 ms | Use these directly. They never depend on a generated result. |
| Suggest a writing view with d1 | 1.8 s | Keep the initial Note, Journal or Blog view or pick one directly. |
| Suggest writing tools with d1 or local Text | 2.2 s | Use the immediate layout, choose panels manually or keep a saved layout. |
| Suggest tags | 2.75 s | Use the immediate keywords and related tags. |
| Find action items | 3.2 s | Keep the original checkboxes and rule-based suggestions. |
| Summarize a selection or note, including a voice request | 3.5 s | Keep reading or listening to the instant summary. |
| Choose a charm with d1 | 2.4 s | See the labeled preference match or choose manually. |
| Suggest a command with d1 | 3 s | Type a different command immediately. A timeout puts the original words back in the input. |
| Check a model in Settings | 2.5 s | Keep the current configuration and retry the check. |
| Voice question or confirmed tool | 18 s | Edit or retry the request. No partial answer or tool proposal is applied. |
| Draft from a thought or voice writing request | 45 s | Keep the original thought or request for another attempt. |
| Preview a live dictation segment | 4.5 s per attempt | Continue recording or typing. Stopping starts a separate transcription of the full recording. |
| Transcribe speech or an audio file | 30 s | Type instead or try a shorter recording. The app does not save raw audio. |
| Assistant with text, image, audio or video | 30 / 40 / 60 / 90 s | Keep the prompt and selected file. Shorten the scope or change the local model. |

The deadlines in [the implementation](../src/latency.ts) include route verification, media preparation, inference and tool results. Agent rounds spend the same budget. Discovery inside a request uses that request's deadline. The separate Settings check has its own limit. Recording time and waits for a pause in typing precede the model clock. A recording, transcription, command decision, confirmed tool request and spoken playback are distinct stages. The caps do not predict total time from the first spoken word to the last.

## How writing stays visible

**Dictation.** In the notebook, a supported browser can prepare a 16 kHz mono audio preview after two seconds and then every three seconds through the first 20 seconds. Each eligible clip contains the recording so far. Quiet intervals are skipped. If a preview is still running, the next opportunity is skipped without queuing. Recording continues independently when the browser lacks worklet support or when a preview expires. Stopping cancels the preview. Only the separate full transcription can append words to the editable thought.

**Streaming.** The notebook can show provisional words during transcription and blog drafting. The Assistant can show text as it arrives when tools are off. The editor groups display updates by animation frame. It keeps partial output out of the editable document and waits for the completed result before offering actions. Tool calls remain complete, validated requests. A server returning a single JSON response supplies no early text.

**View selection.** The initial layout uses local rules. With local improvements and d1 enabled, [writingIntent](../src/writingIntent.ts) can ask the verified decision model about the first 320 UTF-16 code units of visible prose in an unstructured thought. Interaction locks the view. A late, ambiguous or missing result leaves the current choice in place. A completed recording can also trigger one optional tag pass after 350 ms, subject to the 2.75 s tag limit.

**Writing tools.** The notebook starts with local cues and any panels the writer explicitly chose. The [six registered controls](../src/workspaceRegistry.ts) are Outline, Tasks, Connections, Tags, Formatting and Study cards. The [suggestion request](../src/workspaceModel.ts) includes the writing format and up to 320 UTF-16 code units of recent visible prose. This excerpt contains actual words from the current draft. It excludes other notes. With d1 configured, the verified decision route can name one aid. Otherwise the verified local Text route can return up to two allowed names, with tools off and at most 32 generated tokens. A failed d1 attempt never falls through to Text. Recommendations affect visibility only. They cannot execute a tool, edit text or override hidden panels.

The [scheduler](../src/useWorkspace.ts) waits for 1,250 ms of idle time, or 3,350 ms on the first pass after capture, and leaves at least 6,000 ms between starts. The optional 2,200 ms model deadline begins after this wait. Eligibility requires local improvements, a draft length of 24–32,000 UTF-16 code units and room for an automatic choice. A fully specified layout skips the request. Using voice controls, opening a panel or changing the text, view, layout or configuration cancels pending work. The editor ignores expired suggestions.

## Why the editor stays usable

- Quick actions render the existing answer immediately. A timely alternative has a separate review control. No edit, tag, notification or reminder is applied by the model.
- Quick suggestions use the verified local Text route without tools. They operate on visible prose in a selection or the open page, up to 6,000 UTF-16 code units. Task suggestions can only identify an existing line from up to 64 candidates. The model skips commitments the instant extractor already found. Simple English filters remove some descriptions and questions, so they can miss real work. Review each one for meaning. Tags must pass the editor's syntax checks.
- The open Assistant keeps at most one validated result for each of the three quick actions in memory for up to 60 seconds. An exact repeat can display **Reused on this device** with no new request or model trace. An edit, a changed selection, model or permission change, navigation or closing the Assistant clears the cache. Failed, stopped, empty and timed-out answers are never reused.
- A foreground request takes priority on the same model port. Changing the source or asking again cancels obsolete work. Optional requests also stop on tab hiding or two consecutive frame gaps of at least 100 ms. This is a conservative response to load from any source. It cannot guarantee every frame meets a target.
- Slow audio conversion yields to input. Large media use chunks and image encoding is asynchronous. Browser decoders and third-party servers can finish work after cancellation. Flow stops waiting, aborts the request where supported and checks deadlines again before tool dispatch and result delivery.
- **Settings → Models → Improve quick actions with local AI** overrides the launch default. **Geek mode** shows the action, cap, measured time and outcome for traced runs. **First text** measures time to the first nonblank streamed text when available. Rendering and display refresh can add time. Metrics stay in memory, with no text, media or tool arguments. A timeout can appear a few milliseconds over the cap if the browser was busy.
- The [Go launcher](../launcher/assets.go) loads the allowed built files into memory once at startup and handles simultaneous GET and HEAD requests on `127.0.0.1:4173`. Each response uses `Cache-Control: no-store`. This static server handles no model requests or vault writes. Restart it after rebuilding assets.

## Reproduce the checks

Run `npm test` and `npm run build` from the source tree after installing dependencies. On a Mac, see [building from source](INSTALL.md#build-from-source). On Linux x86-64 with Go 1.27.5 or newer, run `bash scripts/build-launcher.sh linux-amd64` then `bin/flow-linux-amd64`. Leave the launcher running and open a second terminal in the source directory. Use an isolated browser and synthetic data.

These browser checks use a fresh profile and simulated model responses, including slow streams and requests that ignore cancellation.

```sh
export APP_URL=http://127.0.0.1:4173
node tests/latency-browser.mjs
node tests/notebook-browser.mjs
node tests/writing-views-browser.mjs
```

For live measurements, start the [local models](MODELS.md) on the same machine. The first two commands compare quick actions with local improvements disabled and enabled. The last command evaluates writing view choices against a separate d1 server.

```sh
BASELINE=1 node tests/live-latency.mjs
node tests/live-latency.mjs
D1_TEST_PORT=8087 node --import tsx --test --test-isolation=none tests/writingIntent.test.ts
```

The quick-action test expects `lfm3-omni` on port 8080. Set `LFM3_TEST_PORT` for a different local port, `CHROME` for the browser path and `PASSES` for repetitions. It reports generation counts separately from reuse. A review option means a validated alternative was available. Quality needs a separate check.

For Mac validation, use the release's pinned model and verify Metal first. Measure at least 20 samples per use case, include cold starts and regular writing under load, compare median and p95 input timing, report fallback frequency and review output quality. Keep these measurements separate from the Linux development check.

## Linux development measurements

The production editor ran in headless Chromium 156.0.8078.79 on Linux x86-64 with a shared Xeon Platinum 8573C. The local server used four CPU threads, llama.cpp b13171, LFM3 Omni 2B Q4_K_M, an 8,192-token context and a single inference slot. The server was ready before the first request. These small samples cannot establish typical responsiveness, isolate the effect of changing the server or predict results on Apple Silicon.

### Current editorial instructions

One fresh notebook run with the focused editor instructions and the same fixture produced a first visible speech preview at 3.388 s after Record. The completed transcription became editable 2.953 s after Stop. The synthetic clip repeated “The weather is nice today” twice. The result contained both sentences. A different synthetic note about Kyoto produced a first draft preview at 3.351 s after Draft and completed at 7.426 s. The body stayed very close to the input. Restore recovered the tested phrase. A separate live speech → d1 → review → list_tasks → response check passed. These individual checks do not measure writing quality or a typical delay.

Run `node --import tsx tests/live-writing.mts` with a loopback LFM3 server to check eight synthetic requests. All eight passed on the last run, including three unrelated requests that returned a writing prompt. On this shared Linux system the first-paragraph rewrite took 5.928 s. Only the requested paragraph went to the model. An earlier version joined paragraphs and a second attempt preserved too much filler. See the [examples and limitations](research/editor.md).

### Six writing controls with local d1 and LFM3

Before separating editorial and extraction instructions, seven synthetic English drafts tested the six controls and one case where the journal should stay quiet. The inputs were two geography questions with answers, a rehearsal checklist, blog headings, references to related notes, a tagged field recording note, a quotation styling request and a quiet journal entry. We supplied the related-note flag only for the references example. No vault was loaded.

Node.js 24.22.3 called [suggestTools](../src/workspaceModel.ts) directly under a four-CPU quota on the Linux host above. Each pass started a separate, single-slot llama.cpp b13171 process for each verified Q4_K_M model, one at a time, with four threads and an 8,192-token context. Each request had a 2,200 ms deadline. Geek mode durations include model verification and inference. They exclude server startup, the notebook's idle wait and rendering. Browser tests were active when the first pass began. Load varied. The quieter repeat rotated the first three examples to the end.

| Pass | Model | Completed | Timeouts | Median of all 7 attempts, ms | Completed range, ms | Expected model results among completions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Concurrent load at start | d1-2B | 3 | 4 | 2,202 | 1,891–2,126 | 3/3 |
| Same pass | LFM3 Omni 2B | 6 | 1 | 1,354 | 1,256–1,498 | 3/6 |
| Quieter repeat | d1-2B | 7 | 0 | 1,380 | 1,293–1,648 | 4/7 |
| Quieter repeat | LFM3 Omni 2B | 7 | 0 | 1,235 | 1,084–1,866 | 3/7 |

A match meant suggesting the intended control or abstaining on the quiet journal. Completed requests include abstentions. Timeouts returned after 2,201–2,203 ms and supplied no suggestion. In both passes d1 suggested Connections, Tags and Formatting correctly. On the quieter repeat it abstained on the other four cases, including the journal. LFM3 suggested Tasks, Outline and Tags correctly in each pass. It also suggested Outline on three drafts without headings in the first pass and four in the second.

The [layout rules](../src/workspace.ts) discarded every misplaced Outline suggestion. With no saved preferences, the immediate rules alone included the desired control or kept the journal quiet in 6/7 examples. The same check after composition gave 6/7 with LFM3 and 7/7 with d1 in each pass. Only d1 added the missing Formatting control for the quotation. Study cards came from the literal question and answer pairs even when inference timed out. No suggestion executed a tool. These repeated examples check behavior on known inputs. They cannot establish general accuracy, the effect of background load or a benefit for writers.

### Notebook trials on earlier builds with the Go launcher and local LFM3

Two separate browser trials used the React editor with a simulated microphone looping the bundled synthetic weather recording. The Text and Audio routes had tools disabled, and quick enhancements were off. Each trial measured elapsed time from a click to the first nonblank text in the notebook's `.notebook-live` element. This includes browser and application work up to the DOM update. Actual display presentation was unmeasured.

| Build | First provisional words after Record | Editable transcript after Stop | First blog text after Draft | Restore original available after Draft |
| --- | ---: | ---: | ---: | ---: |
| Earlier transcription prompt | 4.098 s | 4.104 s | 3.498 s | 7.436 s |
| Speech recognition only | 3.246 s | 2.497 s | 2.629 s | 5.490 s |

Record and Stop start separate clocks. A previous preview can remain visible briefly after Stop, so it was excluded from the final transcription timing. In the earlier trial the transcript repeated the weather sentence and incorrectly added “Transcribe the audio.” With the speech recognition prompt alone, the transcript contained the weather sentence twice and no stray instruction. Review is necessary even when a transcript arrives within budget.

Each draft trial replaced the transcript with the same synthetic Kyoto travel note and used a 110-token output limit. The earlier draft body had 127 characters. The later draft retained the details about sunrise, three closed shops, one light in the bakery, the roll and the first train. Both trials confirmed that **Restore original** brought back the phrase about three closed shops. One sample per build cannot isolate a prompt effect. Both trials predate the [focused editor instruction changes](../src/draftReview.ts).

### Earlier quick actions with the Go launcher and in-memory reuse

Each condition used two passes through three actions on the same four-line synthetic art show note. Each pair below gives pass 1 and pass 2 in order. Click timing ends at the next browser animation frame containing an instant result. Input timing is the longest delay from one of seven typed characters to its next frame in each action. The 42 input events per condition sample browser callbacks, which exclude display scanout.

| Condition | Action | Click to frame, ms | Longest input to frame, ms | Model outcome on each pass |
| --- | --- | ---: | ---: | --- |
| Instant only | Summary | 9 / 12 | 11 / 5 | Off / off |
| Instant only | Tasks | 13 / 8 | 17 / 3 | Off / off |
| Instant only | Tags | 8 / 8 | 12 / 16 | Off / off |
| Local AI | Summary | 8 / 6 | 15 / 14 | Timed out at 3.50 s / timed out at 3.50 s |
| Local AI | Tasks | 11 / 8 | 28 / 12 | Timed out at 3.20 s / offered at 1.47 s |
| Local AI | Tags | 8 / 10 | 21 / 12 | Offered at 2.35 s / reused |

Only the second Tags action hit the cache. The six enabled actions made five generation requests, with two new alternatives and three timeouts. The repeated Summary and Tasks actions made new requests because their first attempts timed out. The cached Tags action had no new model duration and still waited for a browser frame.

At 60 Hz, scheduled frames are about 16.7 ms apart. At 120 Hz they are about 8.3 ms apart. The timing of a click within that interval affects the measured delay. A cache hit can avoid generation while the next frame still takes several milliseconds. The table cannot tell us how much of that wait was JavaScript execution.

### Earlier writing view choices with local d1

The verified d1-2B Q4_K_M route ran with four CPU threads on the same Linux hardware. Twelve synthetic English passages included three expected notes, three journals, three blogs and three cases where d1 should abstain. With no concurrent browser test, eight suggestions matched the expected view and three abstentions were appropriate. The model also abstained on a grocery list expected to be a note. Across those twelve runs, measured p50 was 1,431 ms and p95 was 1,698 ms.

With concurrent Chromium load, all twelve attempts expired at the 1,800 ms deadline. No model suggestion was applied. Timeouts are separate from model abstentions. This sample measured the initial writing view only. The six-control trials above measured subsequent writing aid suggestions under their own 2,200 ms deadline.

### Earlier checks before quick-action caching

The following earlier measurements used the same quick-action fixture before the repeat cache was introduced. They are separate development runs with uncontrolled background load.

| Condition | Click to next frame containing the instant result | Longest input event to frame | Optional suggestions |
| --- | ---: | ---: | --- |
| Instant only | 10–12 ms | 16 ms | Off |
| Local AI enabled | 11–16 ms | 17 ms | 5 of 6 requests |

The first summary hit its 3.5 s cap and the instant text stayed available. The repeat finished in 3.14 s. The two task calls took 1.51 and 1.36 s and correctly identified the line about printing posters. Both tag requests produced valid suggestions in 1.59 and 1.55 s. Timings are rounded values shown in Geek mode.

A separate Linux process test with two d1 attempts per action returned the requested charm both times. Two command suggestions missed the 3 s limit under load. These misses motivated keeping the command field editable and preserving the original phrase on timeout. They do not establish a typical miss rate.

The first end-to-end trial also hit the 3 s command deadline. Restricting explicit current-note requests to the eligible note tools and a clarification option let the same synthetic question complete on the next run. Geek mode measured 3.41 s for transcription, 2.42 s for d1 and 11.24 s for the confirmed two-step LFM3 answer, including a single task lookup. This used real local models and a synthetic microphone, with no personal vault. One passing retry does not establish reliability.

## Desktop setup

Installation is independent of the inference queue. It has zero model wait for writing and uses no inference to select a download. The renderer offers background setup, cancellation and typing. A stalled transfer stops after 90 seconds without data, file preparation has a two-hour ceiling and runtime readiness has a separate two-minute ceiling. A failed or unavailable managed model leaves typing available and requires a deliberate retry. Existing inference caps still apply after startup.
