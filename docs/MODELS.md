# Flow on Apple Silicon

Editing works without weights. For generated responses, run [LiquidAI LFM3-Omni-2B](https://docs.liquid.ai/lfm/models/lfm3-omni-2b) on the same Mac as the browser. By default, Flow uses one local model for writing, audio, images and video and returns text. There is no API key or cloud inference fallback.

## Why this runtime

The Omni mode starts one local llama.cpp server. The ensemble adds an independent d1-2B classifier on port 8087. The Q4_K_M language weights and matching media projector belong to the same model. Unless a custom route is selected, all agents share this instance. A separate transcription or vision server is unnecessary for recorded files. Omni generates text. Optional spoken replies use an explicitly local system voice. The context graph uses local links and words, with no embedding model to install.

[Liquid’s LFM3-Omni guide](https://docs.liquid.ai/lfm/models/lfm3-omni-2b) also documents MLX-VLM 0.8.0 on Apple Silicon. That path uses [MLX weights](https://huggingface.co/LiquidAI/LFM3-Omni-2B-MLX-4bit) and would need its own integration tests, especially for video with a soundtrack. Install only the GGUF files below for this build. Flow uses llama.cpp because its API covers the inputs we tested. The [vLLM-Omni recipe](https://github.com/vllm-project/vllm-omni/blob/main/recipes/LiquidAI/LFM3-Omni-2B.md) targets accelerator deployments on CUDA and Ascend. We have no vLLM or MLX benchmark for this app.

## Recommended setup

Open **Open-Flow.command** from the extracted Mac release. Press **Return** for the offline editor, **y** for Omni or **e** for Omni plus d1. The ZIP includes the native Go launcher and built editor. Only the two AI choices download additional files. You can use all three modes without installing Go or Node.js. See the [installation and tuning guide](INSTALL.md) to change your saved choice.

The launcher starts the selected llama.cpp servers alongside the editor. Each uses one generation slot with the idle prompt cache disabled. A live slot can still retain context. Press **Control-C** in Terminal to stop the editor and the servers it started.

## Instant results and local suggestions

**Settings → Models → Improve quick actions with local AI** controls optional alternatives for summaries, action items and tags. A launch with local AI selected enables this by default. Editor-only launches default to instant results alone. An explicit preference takes priority. The app verifies the configured Text model ID before sending any text for these suggestions. Only the current page or selection is in scope. No extra notes, tools, microphone or prior conversations are included. Click **Review local AI** to compare before adding anything.

The Assistant can reuse one validated suggestion set per quick action for up to a minute in memory. **Reused on this device** means the editor skipped a model request, so there is no new Geek mode trace. Editing the note, changing the selection, model settings or tool permissions, switching notes or closing the Assistant clears this cache.

## Decide which tool to offer

**Settings → Models → Use d1** checks short unresolved commands with a local decision model. Its own ID and port are editable. A custom service must implement the llama.cpp choice protocol on `/v1/systemone`. The classifier only sees the request, allowed actions and a bounded selection of approved phrases. Changes to your shortcuts, profile, screen or tool availability change the choices. No training run or background collection is involved.

D1 can suggest an action. Acceptance narrows the model's tool list to that one operation. Tool calls still go through schema validation and the step limit. The assistant receives the current note for a confirmed note tool. For navigation only, it receives no note. An explicit assistant question, for example “Ask for a shorter introduction,” goes directly to the chosen text model with the current note. See [the evaluation and privacy notes](DECISIONS.md).

## Switch a model for one input

Choose **Settings → Models**, select the input and clear **Use LFM3 default**. Enter the port for a trusted local inference server. Choose **Find models** to query its model list, then choose an ID and **Save model**. Flow stores this preference on this device and checks the custom model ID before each request. The server must advertise it through `GET /v1/models`, accept `POST /v1/chat/completions` and allow the app origin. Use an offline runtime without forwarding. The editor cannot verify what the process behind a loopback port does. There is no automatic retry on a different model.

| Input | Required message format |
| --- | --- |
| Text | Chat messages |
| Vision | JPEG data URLs in image_url |
| Audio | Mono 16 kHz WAV in input_audio |
| Video | Multiple image_url frames or full input_video with FFmpeg |

Flow picks one route per request based on the attachment. A video never silently uses the Audio model. The app sends text and all tool results back to the same selected model. External models may support only a subset of formats. Clear **Allow tools** when the model lacks native function calling. Other model IDs refer to already-running services and do not install weights. Reset all models to restore the original LFM3 defaults.

## Agent execution and diagnostics

An explicit voice approval covers one named tool call. Flow stops if the model skips that tool, asks twice or returns multiple choices. The follow-up uses the same function definitions for local prompt caching, requests text only and blocks further dispatch. For approved task and link lists the tool reads the chosen page directly. The model gets the lookup request and the resulting items. Unrelated paragraphs stay out of both requests. In general follow-ups the previous exchange can help explain the question, but its text is excluded from the tools’ evidence.

Flow sends a [function schema](https://docs.liquid.ai/deployment/on-device/llama-cpp/function-calling) for each enabled tool. The model can answer directly or return one structured call. The app validates the name and arguments, executes the allowlisted function, and returns a result to the model. Ordinary generated text is never executable. Duplicate calls, unrecognized tools and invalid arguments stop the run. The default is up to four model calls. A single [time limit per action](LATENCY.md) covers model verification, media preparation and all model and tool steps. Setting one call disables tools. Each round can resubmit the attachment and prior context, increasing latency and token use.

| Tool | Scope |
| --- | --- |
| list_tasks | Checkbox tasks in the chosen context |
| list_links | Wiki and Markdown links as text |
| search_text | Literal phrase matches in the chosen context |
| propose_change | A Markdown draft for manual review |
| obsidian_note_outline and obsidian_read_note | Optional one-note [Obsidian integration](OBSIDIAN.md), approved per read |

Geek mode keeps the latest 12 traced runs in memory. Each shows the time limit for its action alongside actual elapsed time and distinguishes a timeout from stopping a request. Token counts come from the response usage object and include repeated context. Speed is total generated tokens divided by measured generation time when available. Each step lists request time separately from server prompt and generation time. Missing measurements appear as a dash. Clear history, disable Geek mode, reload or switch workspace to remove the history. The app does not include note or attachment content, keys, prompts, tool arguments or tool results in diagnostic records. Generation controls apply to all model routes. CPU and context overrides are described in [installation](INSTALL.md).

## What the editor asks the model to do

The general text and media route focuses on writing, feedback and questions about the selected work. It asks for usable copy, brief grounded answers and a return to writing when a request is unrelated. A notebook draft calls a separate tool-free routine. The writer chooses the format, tone and revision. Compact extraction queries ask for the specified format alone. Audio recognition uses a separate literal transcription cue. A local model can still misunderstand any of these instructions. They are guidance. Tool permissions and time limits are checked independently in the app.

## Manual setup with an internet connection

The paths below are for fresh installations. If upgrading, read [where Flow keeps its settings](INSTALL.md#where-flow-keeps-its-settings) first.

Use a recent arm64 [llama.cpp release](https://github.com/ggml-org/llama.cpp/releases) with Metal. The model requires v0.8.0 or later. The additional privacy flags below require a recent build with `--cors-origins`, `--offline` and `--no-agent`. Check `llama-server --help` and upgrade if needed.

Review the [official model card and license](https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF). The example pins the 4-bit model and its matching multimodal projector. Allow about 1.4 GB of disk space for those two files plus space for the runtime and working memory. With Homebrew already installed, run these commands in Terminal. FFmpeg is optional for the default video sampling mode.

```sh
brew install llama.cpp ffmpeg
mkdir -p "$HOME/Library/Application Support/Flow/Models"
cd "$HOME/Library/Application Support/Flow/Models"
base=https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF/resolve/d508b88f08a5b4286f2d2805a6a8d69a0ff44c72
curl -fL "$base/LFM3-Omni-2B-Q4_K_M.gguf" -o model.gguf
curl -fL "$base/mmproj-LFM3-Omni-2B-Q4_K_M.gguf" -o mmproj.gguf
shasum -a 256 -c <<'HASHES'
9f8d30e9d4fd7a9349d586e077988229b3ca0a0e4ad730897563d1eccc9893e2  model.gguf
0a746c0794782a16d4456b230c2a0b5888a2d94a6677211edbed7d7a4177a39a  mmproj.gguf
HASHES
```

Stop if either checksum fails. The digests are from the model repository's LFS metadata at the pinned revision. Downloads contact Homebrew, Hugging Face and their distribution services. No notes are needed during setup.

## Start the model offline

For a manual installation, open Terminal in **Resources** in the small Mac package, or at the [built project root](INSTALL.md#build-from-source). Run `bash Start-Flow.command` to open the editor at `http://127.0.0.1:4173` without changing your saved startup mode. In another Terminal window in the same directory, run `bash scripts/Start-Flow-AI.command`. The script verifies both files before starting inference and never downloads weights. Keep both windows open. Stop each process with Control-C when done.

To launch a separately installed `llama-server` directly, use this equivalent command in the second window in place of the AI script.

```sh
cd "$HOME/Library/Application Support/Flow/Models"
llama-server -m model.gguf --mmproj mmproj.gguf \
  --host 127.0.0.1 --port 8080 --alias lfm3-omni \
  --offline --no-agent --no-ui --cors-origins http://127.0.0.1:4173 \
  --reasoning off --temp 0 --jinja --parallel 1 --cache-ram 0 -c 8192
```

Use `lfm3-omni` and port `8080` in the editor. For another local app port, adjust the exact origin in `--cors-origins`. Keep the allowlist narrow. If macOS or Chrome asks for local network access, verify the app URL first. Test with a disposable note and ask for a two-sentence summary. Stop the server with Control-C when finished.

## What the assistant receives

- Each inference request sends the instruction, selected context and optional attachment to `http://127.0.0.1:<port>/v1/chat/completions`. Model discovery reads `/v1/models` without note data. The client rejects redirects, omits credentials and excludes attachment filenames.
- Images are rendered to JPEG at up to 1,280 pixels on the longer side. Audio is decoded in the browser and converted to 16 kHz mono WAV, limited to three minutes. For transcription, name the language in the request.
- Video sampling sends up to six evenly spaced JPEG frames in order, without sound. It may miss brief events. The optional client setting `video: 'native'` sends the complete clip, including audio and metadata, as an [input_video part](https://github.com/ggml-org/llama.cpp/pull/24299) for local FFmpeg decoding. Choose only trusted files.
- The client limits attachments to 50 MiB and text to 32,000 characters. The example server has an 8,192-token context shared between text, media and output. For context errors or a timeout, use a shorter selection or clip. A text-only runtime cannot interpret media.
- The model is fallible. Review generated passages, dates and tasks. Model output alone cannot authorize vault edits or publishing.

## Privacy boundary

Use a trusted local runtime. A process listening on the selected port can read the request and may keep logs, cache prompts or forward data. A loopback address alone cannot authenticate a process. The example restricts browser access by origin. Other programs on the same Mac can still call the service. Keep the server bound to loopback, avoid shared machines, and stop it after use. For sensitive work, use a local build, disable network access after setup and review any sync or backup settings on the vault.

Additional references include [Liquid AI's llama.cpp integration](https://docs.liquid.ai/deployment/on-device/llama-cpp/multimodal) and [Apple Silicon MLX guidance](https://docs.liquid.ai/deployment/on-device/mlx). The client targets the llama.cpp HTTP API. MLX is not required.

## Apple Silicon verification

This optional developer check requires **native arm64 Node.js 24** plus `ffmpeg` and `ffprobe` on your PATH. Install them separately from trusted sources. No npm packages are required. Complete [Omni setup](INSTALL.md), then stop your regular Flow session to avoid loading a second copy of the model.

Run these commands in Terminal at the project root or in **Resources** in the smaller Mac package. The first command should print `arm64` and a version starting with `24.`. The next two should print the paths to the media tools.

```sh
node -p 'process.arch + " " + process.versions.node'
command -v ffmpeg
command -v ffprobe
bash Verify-Apple-Silicon.command
```

The verifier checks for native macOS arm64, an Apple CPU, a Metal device and evidence of nonzero GPU layer offload in the launcher logs. It runs the same verified weights on a temporary loopback port, 18186, checks the model alias and CORS preflight, and tests text, an image, recorded speech, silent video and video with speech. The last check requires both a color and the words from the soundtrack. A sixth check requires an actual tool call, a follow-up answer and measured usage from the model. All fixtures are synthetic and bundled. No vault is opened. The process stops the test server on exit. Any failed assertion gives a nonzero exit code. A changed llama.cpp log format can prevent the check from confirming offload.

This checks inference through the HTTP API. The browser workflow, long sessions, native file picker, and battery impact need separate testing. The prototype has no recorded Apple Silicon result yet.

## Verification on Linux

A Linux CPU smoke test used the pinned weights and llama.cpp b13171 via the real client in headless Chromium. The model answered a simple arithmetic question, identified a red PNG, transcribed a short synthesized WAV, and recognized a green clip in sampled and native video modes. These checks used synthetic inputs. They do not establish accuracy on real notes, macOS compatibility, memory use on Apple Silicon or general video soundtrack quality. A follow-up run of the included verifier in Linux control mode passed all five media and text cases plus the native list_tasks round trip on the same build, including the green video with synthesized English speech.

To repeat the fact-extraction test with the example server running, execute `LFM3_TEST_PORT=8080 npm test` in the project folder. Without that variable, the AI client tests use disposable fixtures and mock responses.
