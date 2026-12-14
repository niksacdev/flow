# Flow

**An editor that flows with your thoughts.**

A voice-first local writing workspace that opens folders of Markdown, including Obsidian vaults. This is a browser-based developer preview for Apple Silicon. The app runs independently of Obsidian. No account or subscription is required.

**Cloning this repository?** Start with [Build from source](#build-from-source). The repository contains source and synthetic fixtures. The desktop launcher, built editor and model weights are separate.

## Run the downloaded build on a Mac

Unzip the package and double-click **Open-Flow.command**. Choose **e** for the voice ensemble with LFM3 Omni and d1, **y** for Omni alone or **n** for typing and local commands without downloaded models. The launcher fetches checksum-pinned files and remembers the choice. No prior Node.js or Homebrew installation is needed. This unsigned developer preview targets Apple Silicon and macOS 13.5 or newer. See the [installation guide](docs/INSTALL.md) for downloads, browser requirements and offline use.

The launcher opens http://127.0.0.1:4173/ and manages the optional local model processes. Leave Terminal open while using Flow. After saving, press Control-C to stop the editor and its models. For an editor-only session, use `bash Start-Flow.command` from Resources. The downloaded build uses a native Go launcher.

## Writing comes first

Talk through a rough idea. Keep the words that sound like you, revise one paragraph or turn the piece into a post. Conversation helps resolve an unclear request. Flow aims to return copy you can use straight away. Read the [evidence for four writing situations](docs/research/README.md), [release checks](docs/research/checks.md) and [product principles](PRINCIPLES.md).

Choose **Brain dump** and start typing or press **Dictate**. Try **Edit page** during dictation, **Voice only** to hide the page or **Show page** to return. Select a phrase and use **Formatting → Replace selection by voice** to review a spoken correction. The **Command** mic is separate. Use the arrow beside it for a typed request. Try “Tighten this opening”, “Show my outline and tasks”, “Quiz me” on a definition, “Just my words” or “Remember this layout”. The [voice guide](docs/VOICE.md) explains pauses, revisions and the local model’s limits.

## Try it by voice

Confirm your profile. Flow suggests a default from browser capabilities. Microphone permission is separate. Select **Drop a thought** or **⌘⇧Space**. Use **Type a command** at any time. Say “Show my post that we were writing about Liquid models” in a fresh personal workspace, then “the second one.” The three sample drafts are independent of your vault. Try “show my tasks,” “open graph,” “read this note” or “voice profile.” In the editor, the small charm takes you home.

In the charm picker, choose **Preview** to watch the reactions with the microphone off. The charm tilts while listening and nods once when matches appear. It reacts to Flow’s actions without trying to read your mood.

**Brain dump** treats the recording as dictation for review. **Transcribe** takes an audio file. Use **Settings → Commands** to teach a shortcut, edit a match or forget it. The [voice guide](docs/VOICE.md) covers playback and listening limits. [Decision model tests](docs/DECISIONS.md) include errors made by d1.

During setup, choose what you make and how you want your space to feel. **Find my charm** asks local d1 for a suggestion if available. **Preference match** uses the same three choices without a model. **Choose myself** goes straight to Bloom, Sunny, Jelly, Orbit and Wave. Every charm has a Color and Silver finish. New profiles start with **Face** on. Switch it off for the simpler Classic shapes. Existing profiles keep their selection. Pause motion in your profile or use system reduced motion. The [design research](docs/TEENS.md) explains the teen studies and the limits of public comments about Meta Muse Charm.

Write or dictate an idea. Choose **Save note**, **Add to journal** or **Draft blog post**. The journal appends to the current local day in Daily. Blog drafts use the selected writing style and only the captured text. Review and edit before saving in Writing. To keep recorded commands as literal content, choose **Brain dump** before recording.

## Work with an existing vault

**Start with a copy of your vault.** In Settings, choose **Open Obsidian vault** and select the folder containing your notes. Do not select a whole home directory. The app indexes UTF-8 Markdown recursively and skips dot folders. Use Chrome or Edge on desktop. Safari and Firefox lack the required directory picker.

Vault files stay in memory until you save. **Save** or **⌘S** writes all changed notes. Files are saved individually. A conflict interrupts the batch and previously saved notes remain saved. Resolve a conflict by keeping a separate copy or downloading your version before reopening. Keep backups and avoid concurrent editors. The picker has no cross-app atomic compare-and-swap or live external change feed.

Existing vault files initially use source mode. Select **Rich editor** for supported content. Rich editing can normalize whitespace, HTML, embeds, tables, footnotes and plugin syntax. Keep complex files in source mode. Changing the displayed title edits or inserts a first-level heading and retains the existing filename. Vault stars and covers last one session. Vault deletion is disabled. Download Markdown exports the displayed title and body only.

## Verify inference on an Apple Silicon Mac

After the [model setup](docs/MODELS.md), quit the regular llama-server and run `bash Verify-Apple-Silicon.command`. It checks Metal offload and five synthetic inputs plus a two-step tool call using the local runtime. The test needs no vault, browser or network connection beyond loopback. Full video checks require FFmpeg. Only the Linux control has run so far.

## Try a daily workflow

1. Open **Daily note** and write “I need to check the print proofs tomorrow at 4 pm.” Open **Tasks**, review the suggested task and click **Add** to turn it into a dated checkbox. The bell edits the reminder. Notifications are optional and run only with the workspace open. Save if using a vault.
2. Type `/` on an empty rich-text line to insert a heading, checklist, quote or note link. Select text for formatting or **Ask**. Connect notes with `[[title]]` and hashtags. Click a tag to search, or **Graph view** to see why two notes are connected.
3. Open **Assistant** for an instant summary, task list or tag suggestions. If the local Text model has a timely alternative, choose **Review local AI** to compare. For generative features, follow [the model guide](docs/MODELS.md) to install LFM3 Omni and the matching projector. The weights are separate. Choose **Agents** for a writing, research, planning, media or blog prompt. Review the scope, attach a file if useful, edit the instruction and send. Quick suggestions cannot use tools or apply changes.
4. Select **Publish**, review the filtered preview and edit the export draft. Copy formatted text into a Substack draft or download a dated Jekyll post for the site's `_posts` folder. Check the rendered post and publish it yourself. Flow never contacts either service. Filters cannot identify every private detail.

**Shortcuts** — ⌘K searches, ⌘J toggles the assistant, ⌘⇧Enter creates a note, and ⌘S saves. In source mode, ⌘J with a selection sends it to the composer for review. Use Ctrl on Linux or Windows.

## Local model controls

- **Settings → Models → Improve quick actions with local AI** adds optional suggestions to instant results. Its default follows your choice of launching with or without AI. **Geek mode → Time limits by action** shows the [latency budgets and fallback behavior](docs/LATENCY.md).

- **Settings → Models** lets each of Text, Vision, Audio and Video use LFM3 Omni or a custom local model ID and port. For a custom route, uncheck **Use LFM3 default**, set the port, choose **Find models**, select an ID and press **Save model**. Turn off tools if the server does not support function calling. Start third-party servers separately. See [compatibility and limits](docs/MODELS.md).
- **Assistant → This note** controls the input scope and tool access. Try asking “Use list_tasks to show my open items.” The local model can search the included text, list tasks, inspect links and propose edits. Tool results go back to the model. File changes require review. The [Obsidian MCP adapter](docs/OBSIDIAN.md) adds optional single-note reads with separate confirmation each time.
- **Settings → Geek mode** controls generation limits and optional in-memory run history. Model preferences persist in this browser profile. The last 12 runs contain measured token usage, model ID, timing and tool names. No diagnostic payloads go to Flow or analytics providers. External runtimes can still keep their own logs. [Read the measured example](docs/Flow.pdf).

## What stays local

The Personal workspace auto-saves to localStorage in the current browser profile and origin. Clearing site data removes it. Use one tab and keep independent Markdown copies. Vault text is excluded from localStorage. No application-level encryption is provided. Enable FileVault, review extensions and any automatic sync or clipboard sharing, and avoid shared profiles. A synced folder can transmit files independently. The assistant trusts the process on the selected loopback port. Use a local build and a trusted offline runtime for real notes. Reserve hosted previews for sample content.

## Build from source

Use Node.js 24 and npm to build the React and TypeScript editor. The following commands run the development server.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

To reproduce the release launcher, use Go 1.27.5 or newer and run `bash scripts/build-launcher.sh darwin-arm64`. See [build from source](docs/INSTALL.md#build-from-source) for details. Use http://127.0.0.1:4173/ in desktop Chrome. The first install needs internet. The build bundles its fonts and artwork. No network connection is needed to write. To test with installed Chromium, leave the app running and run the following from a second terminal, setting CHROME to the executable on your machine.

```sh
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
export APP_URL=http://127.0.0.1:4173
node tests/browser.mjs
node tests/charm-browser.mjs
node tests/motion-browser.mjs
node tests/latency-browser.mjs
node tests/match-browser.mjs
# Optional match with the local d1 server running on port 8087
D1_LIVE=1 node tests/match-browser.mjs
node tests/capture-browser.mjs
node tests/notebook-browser.mjs
node tests/writing-views-browser.mjs
node tests/workspace-browser.mjs
node tests/voice-browser.mjs
node tests/conversation-browser.mjs
node tests/memory-browser.mjs
node tests/local-ai-browser.mjs
node tests/obsidian-browser.mjs
# Optional live LFM3 tool check with the model running
node tests/live-agent.mjs
node --import tsx tests/live-writing.mts
# Optional synthetic mic, real d1 and LFM3 ensemble with both models running
node tests/live-ensemble.mjs
node --import tsx scripts/bench.mjs
```

See [product principles](PRINCIPLES.md), [contributor instructions](AGENTS.md), [graph design and sources](docs/CONTEXT.md), and [the Flow report](docs/Flow.pdf). The source repo omits dist. The downloadable archive includes the build.

## Rebuild the illustrated report

With the built preview running and APP_URL and CHROME set as above, run the following from the source directory. Use only synthetic material in the screenshots. The renderer uses local fonts, files and the screenshots captured by these three tests.

```sh
export FLOW_SHOTS="$(mktemp -d)"
node tests/voice-browser.mjs
node tests/writing-views-browser.mjs
node tests/workspace-browser.mjs
node scripts/report.mjs
```

## Contributing

Read [the contributor guide](AGENTS.md) and [security checks](SECURITY.md). For code changes use Node.js 24, Go 1.27.5 or newer and [Gitleaks](https://github.com/gitleaks/gitleaks) 8.30.1 or newer. After installing dependencies, enable the repository hook once per clone. It checks a temporary copy of the staged files without modifying your working tree.

```sh
npm run hooks:install
npm run check
npm run build
npm run test:browser
```

The browser suite starts and stops a local server on port 4173. Close any other instance first. Browser checks use synthetic fixtures. Keep vault data, local settings and weights outside the repository.

After building the launcher, run `npm run test:browser -- --native-smoke` to exercise the built editor, a disposable vault and conflict recovery through the native server. CI runs this on macOS arm64 with Chrome. This check uses simulated inference. The separate Apple Silicon verification above requires local weights and Metal.
