# Edit a recording

A talking head, a screen recording or a conversation becomes a clean video. You edit it as text.

## Steps

1. `cut.mjs words FILE --name NAME --language en` prepares the recording and writes down what is said.
   The recording itself is never changed.
2. Read `videos/NAME/edit.txt` and decide what stays. Show the user what you cut when it is more than
   pauses, slips and repeats.
3. `cut.mjs cut videos/NAME` makes the cut and a page. After every change of `edit.txt` run it again.
4. Add titles and zooms in `videos/NAME/index.html`. Then `reel.mjs check`, `look` and `render`.
5. Short clips: `cut.mjs short videos/NAME 4-6,9 --name tip` makes an upright video from these lines.
   Both folders belong together. Then `cut`, and so on.

It needs `uv`. The first run loads auto-editor 31.13.0 from PyPI (about 15 MB, Unlicense; it has
FFmpeg's libraries inside, so FFmpeg does not have to be installed) and one speech model from huggingface.co
(Whisper, MIT) into `~/.cache/reel-models`. Then it works offline. Say the size before you start.

| `--model` | Download | Good for                                                             |
| --------- | -------- | -------------------------------------------------------------------- |
| `base`    | 60 MB    | a quick look at clear English                                        |
| `small`   | 190 MB   | English and other large languages (default)                          |
| `turbo`   | 574 MB   | Vietnamese and other languages, accents, noise. About 3 times slower |

`--prompt "Lea, Fledgent"` helps with names. Measured on a busy computer: one minute of
recording took about four minutes with `small`.

## edit.txt

```
3  0:05.9-0:10.7  Hi, I am Lea, and today I show you why your basil always dies.
# 4  0:12.3-0:16.3  Most people water it, oh no, sorry.  <- said again in 5
8  0:34.8-0:38.7  So put the pot into water for [about] ten minutes.
fast 60-95 x8
```

- `#` in front cuts a line. The order of the lines is the order of the video.
- `[words]` in brackets are cut out. Only do this where the speaker makes a small pause, and look at
  the cut: inside of fast speech it can be heard.
- Any other change corrects only the captions. Correct names and wrong words, never the meaning.
- `keep 12.5-14` keeps a part without words. `fast 60-95 x8` shows it quickly and without sound: good
  for waiting in a screen recording.
- Lines that are said again are marked with `#`. The later one is mostly better, but read both.
- "Um" and "uh" are cut only when the transcript has them. Whisper often leaves them out, and then
  they stay in the video. Tell the user that you cannot hear them.

Pauses become 0.3 s (`--pause 0.2` is faster, `0.5` calmer). Borders lie in silence, never in a word,
and the sound gets soft ends.

## Titles and zooms

`@8` is line 8 of `edit.txt`, `@8.end` its end, `@8:water` a word in it.

```html
<div class="footage" data-moves="0 1; @5 1.3 at 47 36; @6 1; @9 to 300,200,640,360 in 0.6">
  <video src="clip.mp4" data-cut></video>
</div>
<h2 class="title" data-in="rise" data-out="fade" data-from="@8:pot" data-to="@8.end">
  10 minutes in water
</h2>
```

- `data-moves`: time, zoom, `at` x y in percent of the recording, `in` seconds. Without `in` it is a
  hard cut. `to x,y,w,h` shows a rectangle of the recording, `whole` the whole picture.
- **People:** hide the jumps between lines with a hard change between 1 and 1.2 to 1.4. The eyes stay
  at a third of the height. Look where the face is before you write `at`.
- **Screens:** glide with `in 0.6` to the place that is spoken about, and stay until the next one.
  Text on the screen has to be 26 px high in the video.
- Start with the sentence that says why to watch, even when it was said later. Greetings can go.
- A title says the point in at most five words, never what the caption says. It never lies over a
  face: the check cannot see faces in a recording, so look at the sheet.
- Upright: `data-moves-tall="0 1 at 44 50"` chooses the part of a wide picture that is seen.
