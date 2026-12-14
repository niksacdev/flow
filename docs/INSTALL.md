# Install Flow on Apple Silicon

## Drag and drop

1. Open **Flow-Apple-Silicon.dmg** on macOS 13.5 or newer. Drag **Flow** to **Applications**. Eject the disk image.
2. Open **Flow** in Applications. This developer preview has an ad hoc signature. Apple has not verified the developer or notarized this build. Gatekeeper may block it. Only install a build you trust. See [Apple’s guide to opening downloaded apps](https://support.apple.com/en-us/102445) and follow your organization’s policies. Do not disable Gatekeeper.
3. Choose your setup in the app. You can start writing without a model or internet connection. The microphone permission is separate and only needed when you record.
4. Quit from the Flow menu or press **⌘Q**. Flow stops the model processes it started. Save vault edits first.

| Choice | Additional download | Features |
| --- | --- | --- |
| Write without AI | None | Typing, search, graph and local note tools |
| LFM3 Omni | Up to 1.4 GB | Dictation, media and assisted writing |
| LFM3 Omni + d1 | Up to 2.5 GB total | Also suggests commands and writing tools |

The disk image includes Electron and a checksum-pinned llama.cpp runtime. Review the [Omni](https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF) and [d1](https://huggingface.co/LiquidAI/d1-2B-GGUF) model terms before downloading. Only a download choice contacts Hugging Face and its distribution hosts. They receive normal file requests, including your IP address. No note, voice clip or prompt goes with those requests.

**Continue in background** leaves setup running while you write. The progress bar reports bytes and the current file. Flow checks SHA-256 before installing each file and verifies model identity before enabling requests. **Cancel setup** discards the partial transfer and keeps verified files. Use **Settings → Models** to retry, switch or turn off AI. Retry reuses full verified files and starts an incomplete file again. If another program is using port 8080 or 8087, close that server and retry. Use other loopback ports for custom models.

The default cache is `~/Library/Application Support/Flow/Models`. Flow can reuse the older Dayleaf Models folder when the current one is absent. Normal launches only check local files. If files are missing, use setup to approve a download again. A fresh app profile has its own personal notes. Export important personal notes from the old browser workspace before moving. Vault files remain in the folder you select.

## Browser edition and earlier ZIP builds

Use the **complete Mac release ZIP** on an Apple Silicon Mac. This preview targets macOS 13.5 or newer. Keep the extracted folder together. **The editor works offline on first launch.** The ZIP includes a native Go launcher and the built editor. You can open it without installing Go, Node.js or a package manager.

For an Obsidian folder, use a recent Chrome or Edge. The launcher tries Chrome, Edge and then your default browser. Safari can open the personal workspace but lacks the folder picker. Allow about 2 GB of free space for the editor and Omni, or 3 GB for both models. Loading two models uses more unified memory.

The small Mac ZIP puts **Open-Flow.command** at the top level. Its scripts, manual launchers and verification command are inside **Resources**. A [source checkout](#build-from-source) needs a build first.

## First run

1. Double-click **Open-Flow.command** in Finder. If the archive lost its executable bit, open Terminal in the extracted Flow folder and run `bash Open-Flow.command`. This is an unsigned developer preview. Review the source and download origin before running it. Respect macOS security warnings and any organization policy.
2. Choose a startup mode from the table below. Only the optional AI setup needs an internet connection. It downloads llama.cpp from GitHub and model files from Hugging Face through their distribution services. Review the linked model licenses before installing. Setup never opens a vault and requires no administrator rights.
3. Keep Terminal open. Flow opens at [127.0.0.1:4173](http://127.0.0.1:4173/). If the window does not appear, open that address in Chrome or Edge. The editor opens while the local models check their files. Wait for loading to finish before trying **Assistant** with a sample note.
4. Save your changes. Press **Control-C in Terminal** to stop the editor and any model processes it started. Closing the browser tab alone leaves them running.

| First launch | What starts | Additional downloads |
| --- | --- | --- |
| **Return** or **n** | Editor only. Typing, search and local note tools work without a model. | None |
| **y** | Editor and [LFM3 Omni](https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF) for voice transcription, media and writing | About 1.4 GB |
| **e** | Editor, Omni and the [d1 decision model](https://huggingface.co/LiquidAI/d1-2B-GGUF) for optional command and charm suggestions | About 2.5 GB in total |

Use the same launcher next time. It reads your saved choice and starts the installed components offline. Keep using the same browser profile to see your personal workspace. For vault editing, first try a copy of your folder and read the [saving and file format notes](../README.md).

## Change your choice

After stopping Flow, run one of these commands from the extracted folder. Each choice persists for subsequent double-clicks.

| Goal | Terminal command |
| --- | --- |
| Install or retry Omni and start the editor with Omni | `bash Open-Flow.command --with-ai` |
| Install or retry both models and start the editor with both | `bash Open-Flow.command --ensemble` |
| Start just the editor and retain any cached models | `bash Open-Flow.command --editor-only` |

For a **one-time editor-only session** that leaves your saved mode unchanged, run `bash Start-Flow.command` from **Resources** in the small Mac ZIP or from the built project root. This uses the same bundled launcher. [Manual AI setup](MODELS.md) is also available.

## Where Flow keeps its settings

New installations save the startup choice and optional AI files in `~/Library/Application Support/Flow`. The installer leaves the system PATH unchanged and starts no services at login.

**Upgrading from Dayleaf?** If only `~/Library/Application Support/Dayleaf` exists, Flow keeps using that folder for your models, startup choice and runtime settings. This avoids a second download. Use that folder for the settings and recovery steps below. If both folders exist, the launcher uses the Flow folder and leaves the older one untouched. Keep using the same browser profile for your personal notes.

## Build from source

For the desktop app on an Apple Silicon build machine, install Node.js 24, Xcode command line tools and the locked dependencies with `npm ci --ignore-scripts`. Run `npm run package:mac` to produce `.desktop/Flow.app`, `.desktop/Flow-Apple-Silicon.dmg` and its SHA-256 file. Packaging downloads and verifies Electron and llama.cpp. No weights or signing secrets are included. Run `npm run test:desktop` after `npm run build:desktop` for the isolated application test. The test uses an Electron development binary, a disposable profile and a loopback fixture.

### Browser launcher

Skip this section for the prebuilt Mac ZIP. To reproduce the Finder launchers from source, install Node.js 24 with npm and Go 1.27.5 or newer. Run these commands at the project root.

```sh
npm ci --ignore-scripts
npm run build
bash scripts/build-launcher.sh darwin-arm64
bash Open-Flow.command
```

The first build creates `dist/`. The Go build creates `bin/flow-darwin-arm64` from the standard library. Keep both alongside `scripts/`. The launcher loads the built assets once at startup. Restart it after rebuilding the editor.

## What runs locally

The launcher serves the built editor at `127.0.0.1:4173`. It accepts only GET and HEAD requests for the assets loaded at startup. Your browser handles folder access. The managed assistant binds to `127.0.0.1:8080` as `lfm3-omni`, with offline mode, a single generation slot, the idle prompt cache disabled, the server’s built-in agent and web UI disabled, and browser access limited to the editor origin. A loopback address does not authenticate a process. If the server cannot start or another program occupies its port, check the Terminal output before sending any private text. Flow never stops a server started separately. A synced vault or browser extension can transmit data independently.

The ensemble choice also starts a separate llama.cpp b13171 server on `127.0.0.1:8087` as `d1-2b`. It has the same loopback, origin, offline and cache restrictions. Flow uses `POST /v1/systemone` to classify eligible typed or transcribed commands against available actions. The request can include saved command phrases. Review suggestions before accepting. See the [decision model evaluation](DECISIONS.md) for examples of mistakes. The launcher sets this preference only in the served editor page. Your explicit decision model setting takes precedence. A static preview does not start either server.

Choosing **Find my charm** in setup asks d1 to consider your input choice, activity and preferred mood. This separate request contains no command history or writing. Select **Choose myself** to bypass it. If d1 is unavailable, a **Preference match** works entirely within the editor.

The default video path samples still frames. Recorded audio, images and text use the same local model. Full native video decoding with sound requires trusted `ffmpeg` and `ffprobe` executables on the PATH, such as a local FFmpeg installation in `/opt/homebrew/bin`. The optional **Verify-Apple-Silicon.command** suite needs these tools and a separately installed native arm64 Node.js 24. The launcher installs neither FFmpeg nor Node.js. See [verification instructions](MODELS.md#apple-silicon-verification).

## Optional CPU and context settings

To override defaults, save a plain UTF-8 file named `runtime.env` in the [active settings folder](#where-flow-keeps-its-settings) and restart. For example, to try a larger context and six CPU threads, use the following two lines.

```ini
CONTEXT=16384
THREADS=6
```

Omit a line to keep its default. Omni’s context defaults to 8192 tokens and accepts 4096, 8192, 16384 or 32768. Larger values need more memory. Omni lets llama.cpp choose the thread count. The optional d1 server uses four threads by default and a fixed 8192-token context. The THREADS setting applies to each server and accepts integers from 1 through 32. More threads may increase heat and battery use without improving speed. The parser accepts only these exact assignments, blank lines and comments beginning with `#`. It never executes the file. Move the file aside to restore defaults.

## Recovery and integrity

- If the launcher or built editor is missing, extract the complete Mac ZIP again. Keep `bin/`, `dist/` and `scripts/` together. For a source checkout, follow the [build steps](#build-from-source).
- If Omni installation fails, the launcher saves editor-only mode. If only d1 installation fails, it saves Omni mode. Use the appropriate command above to retry. Completed files are reused. An interrupted download restarts from the beginning.
- If a checksum fails, stop and verify the source. The launcher leaves existing files untouched. In Finder choose **Go → Go to Folder** and enter the [active settings folder](#where-flow-keeps-its-settings). Move the affected file or versioned runtime directory aside and repeat setup. Keep an independent backup of any files you installed manually.
- To remove the managed installations, stop Flow and move its versioned runtime folders, `start-mode`, and any model files you installed out of this folder. Check for shared files before removing them. Personal notes live in the browser profile. Keep a Markdown copy before clearing browser storage.

The installer checks each HTTPS download against a fixed SHA-256 before moving it into place. Each model launcher rechecks its weights on every start. Cached executable directories are trusted after installation, so keep the macOS account and its Application Support directory private. These upstream references match the pins in [install-mac.sh](../scripts/install-mac.sh).

| Component | Upstream checksum source |
| --- | --- |
| llama.cpp b13171, macos-arm64.tar.gz | [GitHub release asset digest](https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b13171) |
| LFM3-Omni-2B Q4_K_M and its Q4_K_M projector | [Liquid AI LFS metadata for revision d508b88](https://huggingface.co/api/models/LiquidAI/LFM3-Omni-2B-GGUF/tree/d508b88f08a5b4286f2d2805a6a8d69a0ff44c72) |
| d1-2B Q4_K_M | [Liquid AI LFS metadata for revision 4a18109](https://huggingface.co/api/models/LiquidAI/d1-2B-GGUF/tree/4a181094d1b6addfaa3a0956f78e7ab2aa406a0c) |

## What has been verified

The arm64 Go launcher was cross-compiled on Linux with Go 1.27.5. Its Mach-O metadata declares a minimum macOS version of 13.0. The pinned llama.cpp server and libraries declare 13.3. These are build targets. Finder launch, Metal inference and the full setup still need testing on an Apple Silicon Mac.

Linux tests cover concurrent asset reads, request restrictions, model process shutdown and restricted child environments. Installer tests simulate a Mac with disposable files and stub executables. The Mac llama.cpp archive and model digests were checked on Linux. A separate Linux x86-64 test ran the pinned d1 weights with llama.cpp b13171 and a temporary port. The server advertised `d1-2b`, permitted the editor origin and selected tasks for “Show my tasks.”
