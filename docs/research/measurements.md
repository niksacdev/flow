# What the local tests show

## From voice to a draft

A single trial ran in Chromium 156 with a synthetic microphone and the Go launcher on shared Linux x86-64 hardware. The preloaded llama.cpp b13171 server ran LFM3 Omni 2B Q4_K_M on four CPU threads. These times include browser work up to the visible text update in the document. Display timing was unmeasured.

| Action | First words | Completed result |
| --- | --- | --- |
| Dictate a repeated weather sentence | 3.39 s from Record, including initial audio collection | 2.95 s after Stop, both sentences transcribed |
| Draft from a separate Kyoto travel note | 3.35 s from Draft | 7.43 s from Draft, source restored afterward |

These are single observations. A separate recording went through transcription, d1 routing and approval, followed by one task lookup and a grounded local response. Other runs show the limits. A synthetic voice saying “twelve tickets” became “well tickets” across three prompt arrangements. A useful time budget still needs a review step.

## Recommendations under load

With background browser work, four of seven d1 requests and one of seven LFM3 requests for writing tools expired. On a quieter repeat both completed all seven. Rules rejected four LFM3 outline suggestions on pages without headings. The final arrangement included the intended aid or kept the journal quiet in seven cases with d1 and six with LFM3 or the rules alone. This small set cannot establish accuracy.

## What the Mac package includes

Open the unsigned developer preview on Apple Silicon with macOS 13.5 or newer. The editor and native launcher are bundled. Local AI downloads the optional runtime and weights separately. Try the synthetic pages before opening a copy of a vault. The Mac launcher was cross-compiled. Physical Apple Silicon performance, microphone quality, VoiceOver and usability with young writers remain unverified.
