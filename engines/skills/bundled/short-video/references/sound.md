# Voice, captions, effects and music

## Voice

Put the sentence into `data-say` of its scene, then run `reel.mjs speak videos/NAME`. It needs `uv`
and downloads the voice once (60 to 120 MB). After that it works offline, and no text leaves the
computer. The language comes from `<html lang="...">`.

| Language   | Voice used without `--voice` | Licence of the voice                                      |
| ---------- | ---------------------------- | --------------------------------------------------------- |
| English    | `en_US-ljspeech-high`        | public domain                                             |
| Vietnamese | `vi_VN-vais1000-medium`      | CC BY 4.0: name VAIS-1000 in the description of the video |
| German     | `de_DE-thorsten-high`        | CC0                                                       |
| French     | `fr_FR-siwis-medium`         | CC BY 4.0: name SIWIS                                     |
| Spanish    | `es_ES-davefx-medium`        | CC0                                                       |

More English voices whose licence allows videos that earn money. All are in the public domain, except
`joe`, which is CC0. Women: `en_US-kristin-medium`, `en_GB-cori-high`. Men: `en_US-norman-medium`,
`en_US-john-medium`, `en_US-bryce-medium`, `en_US-joe-medium`. Not allowed there: `ryan`, `hfc_male`,
`hfc_female`, `alan` and the Vietnamese `vivos`.

- Several lines in one scene, or several speakers: `<p data-say="..." data-from="1.2" data-who="bo"
data-voice="en_US-norman-medium" data-pitch="0.86" data-speed="0.95"></p>` inside of the section.
  Without `data-from` a line follows the one before after `data-gap` seconds. `data-pitch` 0.6 to 1.7
  makes a second person from the same voice. `speak` prints a number for each line. `data-from="@3"`
  is its start, `@3.end` its end, `@3:word` a word in it. The captions get `data-who`.
- Other voices: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md. Read the licence in
  the model card before a video earns money. Some voices are for private use only.
- Write numbers, units and short forms as they are spoken: "twenty percent", not "20%".
- A changed sentence needs `speak` again. Until then its scene has no voice.
- A recording of the user is better than any of these voices. Save it as `voice/01.wav` and so on,
  and list it in `voice/voice.js` with its scene (from 0), text and length in seconds.

## Captions

`<div class="captions"></div>` in `main` shows the spoken words, two to five at a time. The word that
is being said has the attribute `data-now`. Style both in the page. The times are estimated from the
length of the words. They fit well, but not to the letter.

Most people watch without sound, so a video that speaks always gets captions. Do not repeat the
captions as a headline in the same scene. The headline says the point, the captions what is said.

## Effects

`data-sound="pop@0.3 whoosh@1"` plays effects at these seconds of the scene. There are `pop` for
something that appears, `tick` for counting, `whoosh` for a change of scene, `hit` for the hook and
`rise` before a surprise,
`click` and `key` for a mouse and a keyboard, and `step` for a foot. They are made by the script, so they need no licence. One sound for one
visible event is enough. `data-volume` changes how loud they are.

## Music

`<audio src="music.mp3" data-music data-volume="0.25">` repeats, steps back while somebody speaks and
fades out at the end. There is no music in this skill. Say so, and name the choices:

- a file of the user
- the music library of the app, added after the upload. This is the safest choice for TikTok and
  Reels, and helps a video to be found.
- the YouTube Audio Library, or incompetech.com with its credit line

Never take music from a video or a song. It can get the video blocked.
