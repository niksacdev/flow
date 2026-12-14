# Talking to Flow

To find a draft, press **Drop a thought**, say “Show me my post about liquid models,” then press **Stop recording**. If you see more than one match, say or type “the first one.” For names, dates or other details, check the transcription before using it.

You can use **Type a command** even if your microphone or local model is unavailable. The voice recorder also accepts a short audio file for transcription.

## Set up once

1. Start the local editor and model using the [installation guide](INSTALL.md). Open `http://127.0.0.1:4173` in Chrome or Edge. The local app permits its own page to request microphone access. Camera and location remain disabled.
2. Keep LFM3 Omni as the default or choose an audio-capable model under **Settings → Models → Audio**. The model must be running locally and support WAV audio input in chat completions. Flow checks a custom model ID before sending speech.
3. Press **Drop a thought** to request permission. On a Mac, check the browser’s site permissions and **System Settings → Privacy & Security → Microphone** if recording is blocked.

## Find your charm

After choosing Voice first or Text first, pick your main activity and the mood you want. **Find my charm** starts a short reveal. Five colored lights gather around one shape. It appears first in the picker, with a description and a mark so you can find it again while comparing designs. You can switch shapes or try another combination before confirming your profile. **Choose myself** skips matching. System reduced motion skips the moving reveal.

Use **Face** beside the finish controls to switch between a character and a simple shape. New profiles start with faces on. Saved profiles keep their previous choice. The switch applies to all five charms in both Color and Silver. The large charm keeps its face visible with a small activity icon at the lower right. Classic shapes and the small editor control show the icon in the center.

Choose **Preview** to watch your charm rest, listen, think, find notes and speak. Select any scene to try it again. The preview uses a timer and keeps the microphone off. **Pause motion** and system reduced motion both turn off gestures and autoplay. You can still select each scene to see the icon and label.

The occasional blink is timed. Listening gives the charm a small tilt. When matching notes appear, it nods once and smiles. A failed search leaves it steady. Local rules choose these gestures from the current action and its outcome. They never analyze the tone of your voice or your writing, infer your mood, or track your gaze or cursor.

With the ensemble installed, the local d1 model receives only the input choice, activity and mood alongside the five design descriptions. **Preference match** means Flow used built-in rules. You can keep using the picker without a model. The mic stays closed throughout setup. The chosen profile lives in your browser. Reopening the profile keeps your pick and leaves it up to you to request another match.

## Keeping a turn responsive

Say “summarize this note” for the instant summary. If local improvements are enabled, a second version can appear under **Review local AI summary**. The initial summary stays visible and spoken playback continues uninterrupted. A new turn supersedes the suggestion.

If d1 is choosing a command, start typing to interrupt it. After three seconds without a choice, Flow restores your words to the keyboard. A transcription timeout offers typing. If drafting takes too long, the original thought remains editable. See the [limits for each action](LATENCY.md).

## Everyday controls

The setup screens suggest voice if the microphone API and recording support are available in a secure context. This checks capability only. It never opens a microphone or checks for a physical device. Choose **Text first** to keep the command field visible. Use the sliders on the home screen or **Settings → Workspace → Voice profile** to revisit the choices. The default is saved per browser profile and site.

- **Drop a thought** or **⌘⇧Space** starts a turn. Press the same shortcut again to finish. Commands can end after about 1.75 seconds of silence. Enable **Wait through pauses** in the voice profile to stop them yourself. The two-minute recording and 15-second follow-up limits still apply. Press Escape to cancel.
- **Brain dump** keeps recording through pauses. Both this and **Transcribe** treat the speech as content, even if the recording contains a command. Confirm the transcription to create a note. For an existing note, say “Dictate” followed by the passage.
- **Show my post about Liquid models** ranks notes by title, text, tags, links and the current session. Flow shows up to three choices. Say a title, “the second one,” or “cancel.” No index is sent to the classifier.
- **Remind me to send the draft tomorrow at 4 pm** previews a dated Markdown task. The review shows whether the date was understood. Reminders require an open workspace. Activate system notifications separately in Tasks.
- **Ask** followed by a question about your work uses the current note and up to one previous exchange on that note. Opening another page or dialog clears this short context. **Show Geek mode** opens optional local measurements.
- Editing a vault keeps changes in memory until you save. “Save” asks before writing all changes. Permissions, clipboard export and publication still require manual review.

## A thought can become a note, a journal entry or a post

Choose **Brain dump**, **Journal** or **Blog post**. Type immediately or use **Dictate**. You can pause while thinking. Dictation captures literal words. **Edit page** lets you type while recording or waiting for a transcript. Only the final transcription appends to your latest text. **Voice only** hides the page temporarily. **Show page** brings it back.

Use the **Command** mic for an action or the arrow beside it to type a command. “Show my outline and tasks” combines tools. Say “Just my words” for a quieter page. For a definition like “Orbit: a path around a body”, try “Quiz me” and reveal the answer after trying to recall it. A suggestion can never install code. Remember a layout or style explicitly and forget it from its menu.

Select a phrase in one paragraph and choose **Formatting → Replace selection by voice**. Stop to compare the words, then keep the original or approve the replacement. A command like “save note” in the replacement remains text. Use standard undo to reverse the edit.

**Revise** and **Draft blog post** request finished writing on the local Text route, with tools disabled. For a plain opening or closing paragraph, try “Tighten this opening” or “Shorten the ending” in Command. These exact directions send only the requested paragraph. Broader requests can send the full current draft. Check suggested wording, possible changes to numbers and dates, and your original. Undo the last revision or restore the original before saving. Model output may change meaning even without a warning.

**Save note** keeps your edits. **Add to journal** appends under a time heading in today’s Daily note. **Save draft** creates a private post in Writing. A save requested through Command asks for confirmation. Direct save buttons apply your choice. Vault changes still need **Save** to reach disk. Closing an unsaved notebook asks before discarding. Refreshing the tab or closing the app can lose it.

With local improvements enabled, d1 can suggest a writing view using up to the first 320 UTF-16 code units of visible prose. A tool suggestion can use up to the last 320. Current text can also be used to suggest tags. See [the latency and input limits](LATENCY.md).

The five charm designs have different motion. The active symbol reflects what Flow is doing. A waveform indicates listening, pages identify matches, a branching arrow indicates a decision, a wrench indicates tool use, and a pencil indicates writing. The current action appears in text alongside it. In **Voice profile**, choose **Silver** for a more restrained finish and **Pause motion** for a still display. Your selections stay on this device. Say “lock in” to focus on writing.

## Teaching a phrase

Try “What’s on my plate?” and choose **Confirm and remember**. Regular confirmation accepts the suggestion without creating a shortcut. You can also manage phrases in **Settings → Commands**. Allowed targets are navigation and reviewed tools. Note tools must be enabled for your profile and selected text model. Each suggested tool still requires confirmation. Changes to suggested text need separate review.

Up to 64 phrases, their destinations and acceptance counts live in this browser profile, shared across its workspaces. Use generic phrases and avoid private details. Forget individual entries or clear the list. An accepted shortcut moves to the front. The optional decision model can see examples from the last 12 approved entries, with at most two per available destination. This updates the choices on each request without changing model weights. [See evaluation limits](DECISIONS.md).

## What happens to your voice

Select the microphone to start a conversation. If you enable **Listen for follow-ups**, Flow can reopen the microphone after a question for up to 15 seconds. There are at most three automatic follow-ups per initial recording. Each follow-up must start within two minutes of a completed recording. Leave this option off to press the button each time. The level indicator shows sound intensity, without playing the microphone back through your speakers. A recording stops after two minutes at most. Cancelling or hiding the tab during recording releases the microphone and discards the unfinished clip. If you cancel while a browser permission prompt is pending, the browser may still show that prompt. Flow releases any late permission grant without recording.

During dictation, supported browsers can send a first audio snapshot after two seconds, then one every three seconds through the first 20 seconds. Quiet or busy intervals are skipped. A fresh home-screen command can start previews after five seconds. A provisional transcript may change. It cannot execute commands. Stop cancels the preview and begins the full transcription with a separate 30-second budget.

Flow converts captured audio to mono 16 kHz WAV in the browser. LFM3 Omni receives the system cue “Perform ASR.” and the WAV. A custom Audio model also receives “Transcribe the audio.” Imported audio must be decodable by the browser, up to three minutes long and at most 50 MiB. The transcription request contains audio and instructions only. It excludes note content, filenames, previous questions and tool definitions. The local model receives the recording at `http://127.0.0.1:<port>/v1/chat/completions`. Flow uses the chosen Audio route and has no cloud recognizer fallback.

The recorder keeps the clip in memory. A transcript may subsequently be used as a command or as text you choose to save. Use only a trusted local inference server. A local process can retain logs and caches, and cancellation cannot recall data it has already received. See the [model privacy boundary](MODELS.md#privacy-boundary).

## Spoken responses

Playback uses the browser’s speech synthesizer with an explicit voice marked as local by the operating system. If the browser only offers network voices, Flow leaves the answer as text. On macOS, check **System Settings → Accessibility** for system voices and install an offline voice if needed. Check whether others can hear your computer before playing sensitive information aloud.

## Release checks

The recorder tests in `npm test` use simulated browser APIs. They check permission, release, cancellation, route selection, data minimization and voice selection. To exercise real model inference with synthetic input, close the editor server, start the standalone model using [the model guide](MODELS.md), and run the following from the installed project.

```sh
node tests/live-voice.mjs
```

This test hosts a temporary recorder page on loopback port 4173, uses a fresh Chromium profile and supplies the synthetic speech fixture as a fake microphone. It checks both a WAV file and a captured recording for the same spoken sentence. It accepts `CHROME` for the browser executable, `LFM3_TEST_PORT` for the model port and `VOICE_TEST_PORT` for the temporary origin port. If changing the origin, allow that exact origin on the model server.

The live check passed in Linux Chromium with the pinned LFM3 Omni model. The test uses no physical microphone. It does not verify Apple Silicon, room acoustics, recognition accuracy across languages, or an installed macOS speech voice.


The optional live ensemble check in `tests/live-ensemble.mjs` plays the synthetic speech in `tests/fixtures/command.wav` into Chromium. FFmpeg’s flite filter generated the question “Which checkboxes are unfinished in this text?” with the slt voice. The test requires an exact transcription, a d1 decision, user confirmation, only the list_tasks tool in scope and a second LFM3 call containing the result. It passed on Linux CPU with the pinned GGUF models. Responding correctly to one synthetic request is a functional check. Measure other accents, environments, languages and target hardware separately.
