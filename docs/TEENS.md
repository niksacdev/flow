# Designing a notebook teens can make their own

The audience for this first design pass is ages 13–17. This is a review of published studies, with design hypotheses to test. Flow has not conducted interviews or usability sessions with minors. These findings do not cover younger children and cannot tell us which mascot, colors, name or slang an individual will like.

## What informed the design

| Finding | Design choice to test |
| --- | --- |
| [Pew Research Center, April 2025](https://www.pewresearch.org/internet/2025/04/22/teens-social-media-and-mental-health/) surveyed 1,391 U.S. teens and their parents in 2024. On social media, 68% of girls and 58% of boys said they had a place to show their creative side. Pressure to post popular content affected 36% of girls and 26% of boys. | Let anyone personalize a private creative space. Everyone sees the same five options, with no gender or age question. Keep likes, streaks and public posting out of the capture flow. This survey concerns social media, so its percentages do not measure notebook preferences. |
| [Boston Children’s Digital Wellness Lab, April 2026](https://digitalwellnesslab.org/wp-content/uploads/DWL-Report-AI-Chatbots-Apr-2026.pdf) surveyed roughly 2,850 teens ages 13–17 in the U.S., Brazil and France who had already used an AI chatbot. The report found differences in how personal creative work felt, as well as concerns about privacy and accuracy. | Preserve the original words, let people choose a writing style, and make a draft optional. Restoring the original should be immediate. Keep the assistant’s scope visible. These participants are a selected group of AI users. |
| [Nielsen Norman Group, March 2019](https://www.nngroup.com/articles/usability-of-websites-for-teenagers/) found that teens in qualitative usability sessions objected to childish or patronizing presentation, and excessive animation could get in the way. | Offer both expressive and understated designs. Preview each motion, provide a quiet setting and respect reduced motion. Keep casual wording sparse. Use plain labels for consent and changes to files. |
| [Pew Research Center, February 2026](https://www.pewresearch.org/internet/2026/02/24/how-teens-use-and-view-ai/) found 57% of 1,458 U.S. teens had used chatbots to search for information and 54% for schoolwork. | Keep retrieval and links to original notes one step away from creative writing. “Find my notes about…” is a first-class use. This survey does not measure demand for a particular app. |

## Five options, no assigned audience

The five charms use matte pastels. Bloom unfolds seven peach-pink petals. Sunny is butter yellow, Jelly is mint, Orbit is lavender and Wave is a blue curl. Each charm has the same capabilities.

New profiles start with **Face** on. It adds broad, rounded eyes with warm accents, a little smile and a hint of blush. Turn **Face** off in the voice profile for the **Classic** look. The switch applies to all five charms. Existing profiles keep their saved choice. Flow still stores it locally under the `eyes` key. Profiles saved before that setting existed keep the Classic look until the writer turns Face on.

### How the charm responds

On the large charm, the face stays visible and the activity icon appears at the lower right. The small dock and Classic view keep the icon in the center. Text labels also tell the writer what Flow is doing.

The face blinks once every so often and tilts slightly while Flow listens. When matching notes appear, the charm gives a small nod and briefly closes its eyes in a smile. It stays steady on errors. **Pause motion** and the system reduced-motion setting each turn off these animations. The status icons and labels remain visible.

Local rules choose each reaction from the current activity and whether results are available. These rules never analyze voice, notes or personal text, infer a writer’s mood or track their gaze. Changing the artwork leaves microphone access and follow-up listening unchanged.

“Drop a thought,” “Brain dump” and “Lock in” are candidates for testing. The studies do not endorse those words. Keep direct language like “Stop recording,” “Save note” and “Add to journal” available. Never infer that someone wants slang in their writing.

## Test next with teens

Recruit a small, balanced range of 13–15 and 16–17 year olds with appropriate guardian permission and teen assent. Include teens who prefer a keyboard, use assistive technology, speak with different accents or share space with family. Use fictional prompts, skip real journals, allow opt-out throughout and avoid collecting recordings or account information.

1. Show the same five charms in varied order. Ask for a favorite and a least favorite, then ask what each motion communicates. Offer a motion-free version.
2. Ask participants to capture an idea privately, find a draft, add a journal entry, undo a generated draft and stop listening. Observe missed controls, completion, unintended saves and time to find the keyboard.
3. Compare “Drop a thought” with “New note,” “Brain dump” with “Record,” and “Lock in” with “Focus mode.” Ask participants to describe the result they expect before clicking. Prefer comprehension over novelty.
4. Say “Flow” once and ask participants how they would spell it. Ask what the name suggests without a logo. Track confusion with “DayLead” before deciding the final name.
5. Ask which text and audio the app keeps. Revise onboarding wherever a participant misunderstands storage, optional follow-up listening, or the difference between saving and publishing.
6. Let one group choose manually and another ask for a match. Check if people can describe the three inputs, understand what stays private, find the other choices and reverse the recommendation. Ask again after a week whether they kept the design.
7. Show the Face and Classic versions of each charm. Vary which version appears first. Ask what participants think the app can see or hear, then have them identify when recording starts and stops. Check whether participants can find the activity icon on the large charm and in the small dock.
8. Ask participants what the nod means when a list of notes appears. Check whether they can tell that the app found possible matches and still needs them to choose one. Repeat with motion paused.

## Should the app have charms?

**Keep the choice and make its behavior predictable.** A charm gives the writer a recognizable control for recording, review and tool use. It should never imply a friendship, claim to understand a writer’s emotions or suggest that a microphone is listening while idle. Its style must never change on its own.

This is qualitative feedback, gathered from public discussions in December 2026. Muse refers here to Meta’s agent and its wearable, which differ from a Markdown editor. Direct Reddit results were unavailable through the search service. I read public r/MuseAgent posts in indexed Redlib snapshots. The feed URLs can change. No age or identity was inferred, no accounts were contacted and no personal details are used here.

- In the [indexed r/MuseAgent top feed](https://redlib.freedit.in/r/MuseAgent/top), the post “Awesome!” praised customizing the avatar by voice. The [rising feed](https://redlib.freedit.in/r/MuseAgent/rising) included “Are there just 3 animations?” The writer wanted more variety. In [Avatar creator issues](https://www.reddit.com/r/MuseAgent/comments/1ye9lht/avatar_creator_issues/) ([indexed discussion](https://redlib.freedit.in/r/MuseAgent/comments/1ye9lht/avatar_creator_issues/)), people described inconsistent changes and an unrequested change of appearance. Flow keeps the selected charm across screens and reloads. Activity cues correspond to a real task.
- [MacRumors readers](https://forums.macrumors.com/threads/meta-launches-299-muse-charm.2495650/page-4) ranged from impressed by the execution to wary of a disarming character attached to an AI microphone. [Hacker News commenters](https://news.ycombinator.com/item?id=49825341) also questioned trust with personal information. These comments describe individual perceptions. Flow uses deliberate recording, one visible stop control and separate consent for follow-up listening.
- A [SpaceHey discussion](https://forum.spacehey.com/topic?id=163034) criticized shallow customization in another app, NoSpace. A [separate community thread](https://forum.spacehey.com/topic?id=179298) cautioned against relying on AI chatbots for companionship. These are adjacent concerns from mixed-age forums. Neither is direct evidence about Muse or a verified youth sample.
- Searches for direct Muse Charm reactions in r/GenAlpha, teen subreddits, SpaceHey and The Student Room did not yield a verifiable Gen Alpha sample. [WIRED reported Meta’s 18+ position](https://www.wired.com/story/meta-muse-is-adults-only-why-does-it-look-like-a-cute-kids-toy/). App users’ opinions cannot stand in for minors’ views. A [hands-on review in The Verge](https://www.theverge.com/tech/1053803/meta-muse-charm-ai-review) also illustrates how a cute character can delight and distract the same person.

Color, Silver, Face and Pause motion are available for every shape. The matte palette, initial Face setting and reactions are design choices to test. The studies and public comments leave open which versions adults and teens prefer. Check whether participants can distinguish listening, processing and speaking without relying on the artwork.
