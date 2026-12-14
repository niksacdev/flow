# Context you can check

Ask why a page surfaced. If a writer links `[[Kyoto coffee guide]]` in Japan field notes, the guide has a backlink from that page. A trail log tagged `#japan` shares a label. Another page mentioning both “ryokan” and “Hakone” may simply use similar language. Those three relationships deserve different levels of confidence.

## What Flow does

- Build a temporary index of the notes the user opens. Reuse parsed data for unchanged notes. There is no separate graph database or background collection of activity from other apps.
- Resolve wiki targets by title and vault filename, including folder paths, aliases and heading fragments. Prefer a sibling for simple names and skip ambiguous matches. Show the direction of explicit links. Match tags without case distinctions, including nested names such as `#travel/japan`.
- Rank outgoing links and backlinks above shared tags. Language alone needs at least two common terms and a minimum similarity score. The score favors repeated vocabulary, words shared by fewer notes, and greater overlap relative to both vocabularies. Surface the strongest common terms so the writer can spot coincidence. Search separately gives priority to titles and phrases. A hashtag in a query requires that exact tag.
- Extract sentences locally by repeated topic words and original position. Keep source order. Suggestions recognize a small set of English commitments like “I’ll call tomorrow at 4 pm.” Accepting one turns the source line into a checkbox and fixes the relative day to a calendar date.
- Plain checkboxes need an explicit ISO date for reminders. For example, `- [ ] Check proofs 📅 2027-05-05 ⏰ 2027-05-04 14:30` is due May 5 and has a reminder at 2:30 pm on May 4 in local time. With only the date, the default is 9 am. Clearing its reminder adds `⏰ off` to keep the deadline without a notification. Check that a date mentioned in task text is actually a deadline. The parser supplies times to the app and never sends notifications itself.

## Returning to a draft

The voice and keyboard paths share a local search index. For “show my post about Liquid models,” the matcher uses terms, spelling similarity, draft cues, tags and links. It considers recent navigation in the current workspace and presents up to three choices with reasons. “The second one” applies only to the visible list. A workspace switch drops the list and navigation history. The demo includes three linked drafts. None are copied into a vault.

## Research and limits

[Liquid AI’s description of Liquid Context](https://www.liquid.ai/blog/liquid-context-qualcomm) describes a permissioned layer that learns from device signals and shares context with selected agents. Its announcement concerns Snapdragon. Flow independently applies the principle of shared local context within an opened notebook on the Mac. It uses no Liquid Context SDK.

[Edge and colleagues’ GraphRAG paper](https://arxiv.org/html/2404.16130) describes model-extracted entities and community summaries for questions about an entire collection. Flow takes the narrower approach of ranking each note’s neighbors directly from the writer’s links, tags and words. It performs no model-based entity extraction or community detection.

[Manning, Raghavan and Schütze on term weighting](https://www-nlp.stanford.edu/IR-book/html/htmledition/document-and-query-weighting-schemes-1.html) explain log frequency, inverse document frequency and length normalization. Flow uses a lightweight heuristic inspired by those ideas. It cannot infer that two different words mean the same thing. Its stop words and task cues favor English. The line parser skips common fenced examples and comments, with limited support for complex Markdown. Tags in hidden vault frontmatter are outside this index.

Inspect the examples in [the context tests](../tests/context.test.ts). Large vaults still need measurements on real Apple Silicon hardware. In particular, the first parse grows with total text and each neighbor lookup scans the collection. Keep queries out of the typing path.
