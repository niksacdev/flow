# Could d1 improve voice commands?

Keep Liquid AI’s [d1 decision model](https://docs.liquid.ai/lfm/models/decision-models) optional and ask before following a suggestion. A decision model scores a fixed set of answers in one forward pass. It cannot transcribe speech, draft a note or run a tool. A high score can still select the wrong note.

## A separate decision for the charm

The optional **Find my charm** action sends a five-way choice to the configured loopback d1 route. Inputs are restricted to three finite labels for input, activity and desired mood. The prompt excludes notes, audio, shortcut examples and the rest of the profile. The model chooses among descriptions of Bloom, Sunny, Jelly, Orbit and Wave. It has no tools in this flow.

A valid answer needs a leading probability of at least 0.30 and a margin of 0.025 over the runner-up. These are design choices for a reversible visual suggestion. The stricter command thresholds are independent. Missing models, mismatched IDs, invalid responses, uncertain scores or a 2.4-second timeout lead to a labeled **Preference match**. Leaving the screen cancels the request. The animation runs locally in either case.

On Linux Chromium with the pinned d1 weights, **Text first**, **Study notes** and **Focused** produced Orbit. The browser test verifies that the model’s actual response appears first, that Jelly can replace it and that refreshing keeps Jelly. A separate fixture makes d1 disagree with the fallback to verify routing. Whether people like the suggestion still needs a usability study. See `tests/match.test.ts` and `tests/match-browser.mjs`.

## Navigation results with real local weights

On 48 synthetic English phrases, adding d1 after the rules recognized eight additional navigation requests and mistakenly suggested actions on two phrases that should have been rejected. No actions were executed. The comparison evaluates predictions before any UI safeguards or confirmation. Its 12 navigation destinations exclude custom phrases, tool calls and note matching.

| Strategy | Correct, including rejections | Correct routes | Rejected | False suggestions on negatives |
| --- | ---: | ---: | ---: | ---: |
| Exact commands and built-in phrases | 35/48 (72.9%) | 23/36 | 25/48 (52.1%) | 0/12 |
| d1 alone | 36/48 (75.0%) | 26/36 | 20/48 (41.7%) | 2/12 |
| Commands and phrases, then d1 on abstention | 41/48 (85.4%) | 31/36 | 15/48 (31.3%) | 2/12 |

A repeat check of the negative cases showed why confirmation matters. “He said open preferences” suggested Settings with 0.89 probability. “Show tasks and settings” suggested Tasks with 0.85 probability. A single score missed the difference between quoting someone, asking for two things and giving one instruction.

These results used the pinned d1-2B Q4_K_M below and llama.cpp b13171 on Linux x86-64, with four CPU threads on a shared Xeon Platinum 8573C. The 48 sequential requests took about 116 seconds from the first start to the last result. Median server processing time was 1.90 s and p95 was 8.00 s, measured from slot launch to release. Neither speech nor Apple Silicon was tested in this run. The combined strategy reused the same predictions.

## How the live menu changes

The benchmark deliberately holds its navigation choices constant. The app uses the same score checks with a changing menu. It resolves direct commands, visible choices and known shortcuts first. When a short phrase is still unclear, it offers only available navigation targets, supported tools and an explicit clarification choice to d1. A few recent user-approved phrases can accompany each destination. The app excludes examples for unavailable tools. When note tools are available and the speaker explicitly scopes a question to the current page, d1 gets those tools and a clarification choice. This avoids scoring navigation destinations that would leave the page. The complete decision, including model verification, has three seconds. Typing a new command immediately cancels the previous suggestion. If the budget expires, the command returns to the input for editing. It skips reported speech and compound phrases like the two errors above. It asks for confirmation on every model suggestion. The benchmark numbers do not measure this larger workflow.

## Which model to test

| Input | Candidate | What it could improve |
| --- | --- | --- |
| Typed command or reviewed local transcript | [d1-2B](https://huggingface.co/LiquidAI/d1-2B-GGUF) | Distinguish a request to find a draft from one to create it. Liquid recommends this model for text. It cannot recover words lost during transcription. |
| A short, explicitly recorded command | [d1-Omni-2B](https://docs.liquid.ai/lfm/models/d1-omni-2b) | Check intent directly against speech if the transcript is uncertain. Language coverage varies. Keep LFM3 Omni for transcription and responses. |

Each candidate needs separate weights. Start with one. For example, “Show my draft about Lisbon” should favor search, while “I’m thinking of drafting something about Lisbon” may just be dictation. Include a **clarify** option and preserve the user’s exact words. Resolve “the second one” from the visible choices. If the scores are close, the transcript and audio disagree, or the service fails, ask a short question and show the options. Never use confidence as permission to edit, publish or change access.

## Local deployment and privacy

- [llama.cpp](https://huggingface.co/LiquidAI/d1-Omni-2B-GGUF) supports a dedicated `POST /v1/systemone` request with `state` and named `questions`. Use a single `choice` with fixed criteria. Liquid’s Q8_0 examples set `-b 8192 -ub 8192` because the whole request must fit in one batch. Use a separate loopback port from the LFM3 chat service.
- [MLX-VLM on Apple Silicon](https://docs.liquid.ai/deployment/on-device/mlx) exposes `model.system_one` and the `decide` command. Its server uses `/v1/decisions` with a different response format. [Upstream M3 Ultra validation](https://github.com/Blaizzy/mlx-vlm/blob/main/mlx_vlm/models/d1_lfm3_vl/README.md) compared answers against reference code. Flow still needs measurements on the target Mac. For MLX, compare 8-bit weights because some upstream 4-bit answers changed.
- Send only the command and necessary visible choices to the trusted local process. Ask before using audio for a second pass. Keep recordings transient and exclude transcripts, note text and tool arguments from diagnostics. Preserve the keyboard path with all models off.
- Check the exact checkpoint’s [LFM Open License v1.0](https://huggingface.co/LiquidAI/d1-Omni-2B/blob/main/LICENSE) before redistribution or commercial release. Sections 4 and 5 cover notices and commercial rights, including a US$10 million annual revenue threshold. Confirm applicability with Liquid if the organization is near or above that threshold.

## Proving an accuracy gain

1. Compare the existing rules against rules plus d1 on identical transcripts. Separately compare direct audio decisions using consented test recordings. Include similar note titles, negations, quoted instructions, noisy rooms, accents, multiple intents and ordinary dictation.
2. Tune confidence and top-two score margins on a development set. Hold out different speakers and paraphrases. Compare wrong-route rates at the same fraction of commands answered without clarification. Report per-intent recall, correct note selection and false actions on dictation. Track transcription errors separately.
3. Measure cold start, median and p95 response times, peak memory and battery impact with LFM3 loaded on each target Mac. Require fewer wrong routes at comparable coverage, no bypass of confirmations, and acceptable resource use before recommending the extra model.

## Reproduce the synthetic comparison

Run from the **full source** directory with a separate Node.js 24 installation. The evaluation imports the app’s TypeScript source. The first command needs no model or network.

```sh
node scripts/evaluate-d1.mjs --baseline
```

For a live comparison, review the [d1-2B license](https://huggingface.co/LiquidAI/d1-2B/blob/main/LICENSE). The [Mac launcher](INSTALL.md) downloads [d1-2B Q4_K_M at the pinned revision](https://huggingface.co/LiquidAI/d1-2B-GGUF/tree/4a181094d1b6addfaa3a0956f78e7ab2aa406a0c) from Hugging Face. This adds approximately 1.1 GB to the standard LFM3 setup. Stop any previous Flow session, then run the following from the built project.

```sh
bash Open-Flow.command --ensemble
```

Once both services are ready, open another terminal at the full source root. If the ensemble is already running from the Mac release, use it directly. The packaged Go launcher leaves your Node.js installation untouched.

```sh
node scripts/evaluate-d1.mjs --port 8087 --min-probability 0.8 --margin 0.1
```

For an isolated benchmark without the editor, run this command from a directory containing the verified checkpoint, with llama.cpp b13171 installed. Then use the same evaluation command in a second terminal. Stop the service with Control-C afterwards.

```sh
llama-server --host 127.0.0.1 --port 8087 --cors-origins http://127.0.0.1:8087 --offline --no-ui --no-agent -m d1-2B-Q4_K_M.gguf -b 8192 -ub 8192 -t 4
```

The CLI sends only the 48 built-in English text examples to `127.0.0.1` on the specified port, using llama.cpp’s [System One API](https://github.com/ggml-org/llama.cpp/blob/v1.0.0/tools/server/README.md). It never executes a command, reads a vault or uses saved phrases. It expects a trusted d1 service and checks the response format. It cannot attest which weights the server loaded. The illustrative default cutoff requires the winning label to receive at least 0.8 probability and beat the runner-up by at least 0.1. Ties, weaker scores and explicit `clarify` answers count as rejections.

The same set tests three strategies. `seeded` runs the exact parser then built-in command memory. `decisionServer` classifies every example independently. `seededThenDecision` uses that prediction only when the baseline abstains. Each of 12 navigation destinations gets an ordinary command, a spelling error and a paraphrase. Another 12 examples should be rejected. Accuracy includes correct rejections. Reject rate counts all abstentions. `falseActions` counts requests routed on the 12 negatives. This small, hand-written set measures text routing only. It cannot establish voice recognition quality, model training independence or accuracy on personal commands.
