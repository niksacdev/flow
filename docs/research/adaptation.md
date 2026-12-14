# Keeping the writer’s place as Flow adapts

**Keep the page, caret and core commands stable. Let the current goal change which writing aid is easiest to reach.** Give the writer a direct way to show, dismiss or keep that aid. The strongest evidence concerns finding commands and repeating small edits. The effects on sustained writing, voice use and returning to a draft remain open questions.

## A writing session to test

A writer dictates “I’ll send Mina the draft on Friday.” The sentence appears immediately. At the next pause, Flow can offer **Tasks** beside the draft and show which sentence prompted it. The writer can check the wording, say “hide tasks” or keep typing. Creating a reminder still requires a separate choice.

The writer starts adding headings and says “show outline.” The outline stays available as they refine the piece. A late model answer cannot displace that choice. “Remember this layout” makes the preference durable. “Forget saved layout” removes it. The same controls should be reachable by keyboard and touch. This is a proposed interaction for evaluation.

## What helps people find controls

| Evidence | Result and boundary | Implication for Flow |
| --- | --- | --- |
| [Findlater and McGrenere, CHI 2004](https://www.cs.ubc.ca/~joanna/papers/CHI2004_Findlater.pdf) | In a within-person lab study, 27 participants selected items from split menus. The top four entries were fixed, user-chosen or updated automatically by frequency and recency. The fixed menu was significantly faster than the automatic one. Fifteen participants ranked the user-customized menu first. Presentation order affected performance. | Preserve familiar positions for record, stop and save. Give explicit show and hide choices priority over predictions. |
| [Gajos and colleagues, CHI 2008](https://dl.acm.org/doi/10.1145/1357054.1357252) | A study varied prediction accuracy and predictability. Both improved satisfaction. Accuracy had the stronger effect on performance and use of adaptive features. The published abstract supports the direction of these effects. The sample size could not be verified. | Measure how often an aid actually helps and whether writers can anticipate where it will appear. Track those outcomes separately. |
| [Findlater and colleagues, CHI 2009](https://www.cs.ubc.ca/~joanna/papers/CHI2009_Findlater.pdf) | Two controlled studies with 48 participants kept menu positions fixed. Predicted items appeared immediately and the rest faded in. Selection was faster at 79% prediction accuracy. At 50%, the authors found no significant overall slowdown relative to a static menu. In the second study, incorrect predictions cost time on individual trials. | Test emphasis within a stable space. Keep every control immediately usable. Measure wrong guesses separately because averages can hide their cost. |

The 2009 percentages describe how often the target appeared in a predicted set. They provide no calibrated confidence threshold for a local language model. These studies also leave open how a voice user discovers a control they cannot see.

## What makes a change feel continuous

[Elmqvist and colleagues, 2011](https://www.cs.au.dk/~elm/pdf/fluidity.pdf) derived fluid interaction principles from visualization examples. They recommend immediate feedback, direct manipulation and continuity across transitions. This is a design framework. For Flow, keep the transcript readable from the first words, preserve the selection as recording controls shrink and reserve space for optional aids. Test the same transition with motion switched off.

[Amershi and colleagues, CHI 2019](https://dl.acm.org/doi/pdf/10.1145/3290605.3300233) evaluated 18 human–AI interaction guidelines in several rounds. In one round, 49 design practitioners applied them to 20 AI products. Their guidance covers easy dismissal and correction, explanations, cautious adaptation and global controls. In Flow, a writer should be able to ask why a tool appeared, dismiss it for this page and decide separately whether Flow should remember that choice. The evaluation assessed the guidelines’ applicability. Flow still needs its own user study.

## What generative prototypes add

| Prototype and evaluation | Observed benefit and failure mode | Design hypothesis |
| --- | --- | --- |
| [DynaVis, CHI 2024](https://dl.acm.org/doi/full/10.1145/3613904.3642639) | In a within-person visualization study with 24 participants, persistent generated widgets reduced mean language commands per task from 8.4 to 2.67. Completion time showed no significant difference. Nine participants encountered at least one erroneous widget. | After a spoken request, leave a small editable control for repeated refinements. Count repeat commands and correction time. |
| [Jelly, CHI 2025](https://hci.ucsd.edu/papers/jelly.pdf) | Eight daily generative AI users tried a prototype that maps a changing task model to interface components. Learning and planning prompted different kinds of changes. Three of 120 follow-up messages failed, including a text-size request outside the supported controls. This was an exploratory study with a small university sample. | Keep the current goal editable. Map suggestions to supported controls and explain unavailable actions. A request to change appearance should leave the writing intact. |
| [DuetUI, CHI 2026](https://dl.acm.org/doi/full/10.1145/3772318.3790441) | A formative study with 12 participants informed a prototype where direct edits guide subsequent generation. In a within-person comparison with Stitch, 24 participants completed six tasks. Mean System Usability Scale scores were 73.65 for DuetUI and 63.5 for Stitch. Overall workload showed no significant difference. Participants described the risk of disorientation from unpredictable layout changes. | Let direct choices steer the next suggestion. Keep a visible way back. Test whether a familiar layout survives a change of goal and a later visit. |

## How to evaluate Flow

Compare a fixed layout, a writer-customized layout and a stable page with optional suggestions. Counterbalance order and use equivalent tasks across sessions. Include a journal entry, a post that develops headings and a note with a commitment. Have each writer return to a draft after a break. Include voice-first and keyboard-first writers, reduced-motion users and people who navigate by keyboard or screen reader.

Measure time to first visible words, time to resume writing after a suggestion, repeated commands, accidental actions, lost focus or scroll position and recovery after deliberately wrong predictions. Report misses separately from helpful suggestions. Ask writers to predict where a tool will appear and which preferences will persist. Use synthetic drafts and consented observations. Keep private writing and recordings out of diagnostics.

## Review scope

On 14 December 2026, five targeted Exa searches returned 36 results. Multiple pages described the same papers. This review uses eight distinct primary works, including three recent prototype studies. It gives the greatest weight to controlled task comparisons and identifies design proposals separately. None of the studies establishes a speed advantage for Flow or a preference specific to teenagers.
