# Speech: audiobook, podcast, voice-over

`script.md` has its settings at the top and then the text.

```
---
title: The Keeper of an Empty Light
series: The Night Shift, episode 12
author: Name
about: One line for the page
language: en
voice Mara: en_US-kristin-medium, speed 0.85
voice Theo: en_US-norman-medium, pitch -1
read Nguyen: Nwen
pace: normal
music: ../night-shift-theme
music-start: 5
music-under: 11
music-end: 8
look: #f6ead2 #1a2140 #c4481f
---

# First chapter

Mara: Somewhere in your city, a person is baking the bread that you will eat at seven.

Theo: And you have never met them.

[pause 1.5]

[music 5]
```

- `voice NAME: id`, then `speed` (0.6 to 1.6), `pitch` (-5 to 5 half steps), `pan` if wanted. A paragraph
  that starts with `NAME:` changes the voice, and it stays until the next name.
- `read WORD: how` changes only what is spoken, not what is shown. For names and abbreviations.
- `pace`: calm, normal or lively. It moves all pauses.
- `# Title` starts a chapter. `titles: read` or `silent`: with one voice they are read, with several not.
- `music`: the folder of a song of this skill, or a WAV file. It plays alone for `music-start` seconds,
  lies under the voice until the first sentence that ends after `music-under` seconds, and comes back
  at the end for about `music-end` seconds, at the start of its last section. `[music 5]` is a break.
- `look`: colours of paper, text and accent.

## Voices

Only voices whose model card allows commercial work. `list voices` shows all.

| Language | Voices |
| --- | --- |
| English (US) | `en_US-ljspeech-high` woman, clear, for reading. `en_US-kristin-medium` woman, friendly. `en_US-norman-medium` man, deep. Also `john`, `bryce`, `joe` (men, medium) |
| English (UK) | `en_GB-cori-high` woman |
| Vietnamese | `vi_VN-vais1000-medium` woman. The only one with a free licence. It wants credit: "Voice: VAIS-1000 (CC BY 4.0)" |
| German, French, Spanish | `de_DE-thorsten-high` man, `fr_FR-siwis-medium` woman (credit: SIWIS, CC BY 4.0), `es_ES-davefx-medium` man |

Not for commercial work: `en_US-hfc_male`, `en_GB-alan`, `vi_VN-vivos`. For a second Vietnamese speaker use
the same voice with `pitch -3, speed 0.95`, and tell the user that it is the same person.

## A text for the ear

- **Rewrite an article before it is read.** A listener can not go back: one idea in a sentence, 8 to 18
  words, the subject early. Tables, lists, links and brackets become sentences.
- Write what is hard to say as words: "ten percent", "in May", not "10%", "05/2025". Vietnamese voices
  stumble over English words; write them as they sound with `read`.
- **The first sentence is a scene or a question,** not "Welcome to". Say who speaks after 10 to 20
  seconds. Say at the end what comes next.
- **Two voices need two roles:** one knows, one asks for the listener. Turns of 5 to 20 seconds. Short
  answers in between. Nobody says more than 40 seconds in a row.
- Full stops make pauses, commas make small ones. Use `[pause 1.5]` before the sentence that matters,
  once or twice, not everywhere.
- Sentences of one word are the weak place. Some voices (norman most of all) get stuck in "Yes." for
  seconds, others cut it off; `check` finds both. Join it with what follows: "Yes, every night."
- About 150 to 170 English words make one minute, about 200 to 250 Vietnamese syllables.

## What the script does

Each sentence is read alone and kept in `voice/`, so a small change reads only that sentence. The pauses:
0.4 s between sentences, 0.8 s between paragraphs, 0.3 s between two speakers, 1.9 s before a chapter,
each a little different. All voices get one level, a light compressor and the same small room.

| Target | Value | Source |
| --- | --- | --- |
| Loudness | -16 LUFS, 1 dB around | Apple Podcasts, audio requirements |
| True peak | below -1 dB | the same |
| Music under a voice | 20 dB below it | WCAG 2, success criterion 1.4.7 |
| Captions | 2 lines, 42 letters each | Netflix timed text guide |

The files: M4A with chapters, WAV, transcript as TXT, captions as SRT and VTT, and `index.html`, which
marks each word while it is spoken. The page and the M4A have to stay in one folder.

## Compare it with the text

`listen DIR` lets a speech recogniser write down every sentence and shows the words that differ. It is
optional and slow, and loads 190 MB the first time. In English nearly every difference is a real one or
a name: in a test 89 of 90 words came back right. **In Vietnamese it is only a hint:** in a test 238 of 280
came back right, and most of the others were near misses in tone ("đèn" as "đen"). Look only at sentences
where the sense is lost, and do not tell the user that the voice is wrong because of it.

## When something sounds wrong

`check` names sentences that are read much faster than the rest or cut off. Read them again with
`speak DIR --again 3,7`: every reading is a little different. If a word is wrong, `check` shows how it is
read in phonetic signs for names in capitals; for all others use `read`. A user who hears a mistake
only has to tell you the sentence.
