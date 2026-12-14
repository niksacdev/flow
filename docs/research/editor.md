# Help the writer finish the page

A writer can ask a question, think aloud, or talk through a revision. The useful result is the work they take away. When the request is clear, Flow should return writing they can use immediately. When one detail is missing, a single question can unlock the next sentence.

## One small edit

**Spoken draft**

> I think what I really want to say is that our reading room opens on June 7. We still need 12 chairs.
>
> The windows face the river.

**Request** — “Tighten this opening.”

**Local result**

> Our reading room opens on June 7. We still need 12 chairs.
>
> The windows face the river.

Flow sent the first paragraph to the model. The editor kept the second paragraph, including its spacing, outside that request. Before this change, the model had merged both paragraphs. A first attempt at limiting the scope preserved the filler. A shorter, more specific editing instruction removed it.

## How to judge the work

For a journal, check whether the writer still recognizes their voice. For a note, check whether the facts, uncertainty and open questions remain intact. For a post, look for a specific opening and a clear point. A title and slightly tidier punctuation alone may add little value.

Eight synthetic checks used local LFM3 Omni on Linux. They covered an opening, a journal, a post, a one-sentence edit, a question about a note and three unrelated prompts. With the revised instructions, the unrelated prompts returned “What would you like to write or revise?” A previous version followed a request for sports chat. These are examples of model behavior. They provide no guarantee for other prompts or models.

For the next usability trial, compare the first draft with the final piece. Ask which wording the writer kept, what felt unlike them and what took too long to repair. Keep private drafts out of telemetry. See [the live examples](../../tests/live-writing.mts) and [scope checks](../../tests/editor.test.ts).
