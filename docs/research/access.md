# When a mistake costs more

Two writers can hear the same wrong word and face very different work to repair it. A useful test includes the time to notice an error, the effort to fix it and whether the person can return to their idea. A separate risk arises when the correct version of a page is on another device.

## A pause can be part of a word

[Lea and colleagues, CHI 2023](https://doi.org/10.1145/3544548.3581224) report that 36 of 59 survey respondents who stutter experienced a voice assistant cutting them off before they finished talking. This describes a reported experience. It does not estimate the fraction of interrupted turns in Flow.

**Decision.** Give the speaker control over how a turn ends. In Flow, dictation already continues across pauses. The new **Wait through pauses** option extends this behavior to commands. Keep the two-minute ceiling explicit. Optional follow-ups have a shorter, 15-second limit. Test a pause within a name and a sentence, a restart and an intentional stop. Do not infer a disability from timing.

## Hearing the answer can still hide an error

[Hong and colleagues, 2020](https://dl.acm.org/doi/fullHtml/10.1145/3382039) compared 12 blind screen reader users with 12 sighted participants. In short scenarios, the groups identified 42% and 38% of recognition errors, respectively, using audio review. The difference was statistically insignificant. The small adult sample and the specific task limit generalization.

**Decision.** Announce recording state without reading out every provisional word. Offer a focused review before saving by command. Confirm a phrase replacement separately. Test stopping, comparing, correcting and returning to the same place using only a keyboard and VoiceOver. This last check is still open.

## A correct edit can lose a race

[Obsidian’s Sync guide](https://obsidian.md/help/sync/settings) documents automatic merging or separate files for conflicts. The choice is per device. File recovery snapshots stay on the device that made them. The guide describes behavior and provides no estimate of loss frequency.

**Decision.** Keep a conflict visible, stop the affected write, offer to preserve a separate copy and retain the external edit. Test with two disposable versions, a disconnected drive and an interrupted batch. Folder access does not give Flow control of sync software.

This follow-up reviewed 18 Exa results across three searches, including overlapping records. The two primary studies and one product guide above add evidence about barriers that are easy to miss when testing with a single synthetic microphone.
