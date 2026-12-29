---
name: short-video
description: Makes and edits videos as MP4 files with animation, voice-over, captions and sound effects. Use when the user wants a TikTok, Reel, YouTube Short, ad, teaser or animated explainer, a launch film that shows a website, app or product, an animated story with characters that speak, or an edit of a recording, such as cutting pauses and repeated takes, adding captions, titles and zooms, or making short clips from a long video.
license: MIT
---

# Short videos

You write the video as one web page, and a script turns it into an MP4. Every picture follows from
the time alone, so what you see in the player is exactly what is in the file.

The scripts need Node.js 22 and Chrome or Edge, no account, no key and no installed FFmpeg. Voices and
recordings also need `uv`. Loaded once: a voice (60 to 120 MB) or a speech model (190 MB) from
huggingface.co, and for recordings auto-editor (15 MB) from PyPI.

## Read the guide for the job first

- A website, an app or a product: `reel.mjs new NAME --kind film`, then `capture.mjs`.
  Guide: [references/website.md](references/website.md)
- A story with characters: `reel.mjs new NAME --kind story`.
  Guide: [references/characters.md](references/characters.md)
- Edit a recording, or make clips of it: `cut.mjs words FILE --name NAME`.
  Guide: [references/recording.md](references/recording.md)
- Everything else: `reel.mjs new NAME`. This page is the guide.

The steps below are the same for all.

## Workflow

1. **Write the words first.** One idea for one video. The first sentence says why to keep watching,
   the last one pays that off. Read it aloud: 2.5 words take about a second. Show the user the
   script when they gave you only a topic, and go on without waiting unless they asked to approve it.
2. **Start the page.** `node <this folder>/scripts/reel.mjs new NAME` makes `videos/NAME/index.html`.
   For another format add `--size 1920x1080`. `check`, `look` and `render` take `--size` too.
3. **Build the scenes.** Replace the colours, the font and all scenes of the template. See the page
   format below.
4. **Add the voice** if the video should speak: `... reel.mjs speak videos/NAME`. Scenes become as
   long as their sentence. Details and languages: [references/sound.md](references/sound.md).
5. **Check it.** `... reel.mjs check videos/NAME` measures what a person would miss: text under the
   buttons of the apps, small or weak text, overlaps, empty pictures, stretches without motion.
   Fix or explain every `CHECK:` line.
6. **Look at it.** `... reel.mjs look videos/NAME` writes `look/sheet.png`. Open it as an image. In a
   Fledgent session use `freehand look videos/NAME/look/sheet.png`. For one moment in full size add
   `--at 1.5,4`, for a movement `--strip 3-4.5`. Repeat steps 3 to 6 until the list below is met.
7. **Render it.** `... reel.mjs render videos/NAME`. 15 seconds take about 20 seconds, a story with
   characters up to 10 times its length. Look at `look/result.png`: it comes from the finished file.
8. **Hand over** the path of the MP4, its length, what it says, where voice and music come from, and
   the player: `videos/NAME/index.html` opens in a browser. Say that you have not heard the sound.

## What to look for

- Does the very first picture make sense and raise a question? It is also the picture of the file. No
  logo, no dark or empty background.
- Does anything cover a face: an arm, a title, the captions?
- Is there one clear thing to look at in every scene, and does it change every two to four seconds?
- Do the pictures show what the words say? Text alone on a colour is a slide, not a video.
- Is the text readable in half a second on a phone? Six words at a time are enough.
- Does everything belong together: one font, three colours, one kind of movement?
- Does the end lead back to the start or ask for one thing?

## The page

```html
<html lang="en">
  <main data-size="1080x1920">
    <section data-length="2.5" data-say="The sky is not blue." data-sound="hit@0 whoosh@0.8">
      <h1 class="safe">The sky is blue</h1>
    </section>
    <section data-length="4" data-overlap="0.4">...</section>
    <div class="captions"></div>
    <audio src="music.mp3" data-music data-volume="0.25"></audio>
  </main>
  <script src="voice/voice.js"></script>
  <script src="stage.js"></script>
</html>
```

- Each `section` directly in `main` is a scene. They follow each other. `data-length` is in seconds,
  `data-overlap` starts a scene before the last one is over, for a transition.
- Anything inside can have `data-from` and `data-to`, counted from the start of its scene. Directly
  in `main` they count from the start of the video.
- **Move things with CSS animations.** They start with their scene, and `animation-delay` works. Give
  them `both` as fill mode. There are no transitions, timers, or `requestAnimationFrame`.
- For drawings that no CSS can do (counters, charts, canvas, particles), define
  `window.frame = (t) => { ... }` before `stage.js`. It gets the time in the video, may be called in
  any order, and must draw the same for the same time. No `Math.random()` and no `Date`.
- Own footage: `<video src="clip.mp4" data-begin="7">` starts at second 7 of the clip. Its sound is
  used with `data-sound-on`. Formats that Chrome plays: MP4 with H.264, WebM.
- Fonts: the ones on this computer, or a file next to the page with `@font-face`. The text must look
  right in the language of the user, so check accents in the pictures.
- Draw with inline SVG and CSS, with depth, light and texture, not emoji and icons. Use pictures only
  if the user gave them or you may use them, and keep them in the folder.

## Where text may stand

At 1080x1920 the apps cover the edges with their buttons. Text between `x` 120 and 888 and `y` 288
and 1248 is free in TikTok, Reels and Shorts. Below `y` 840 stop at `x` 780. Pictures may fill
everything. `--for tiktok`, `reels` or `shorts` checks one app only. A text that may be covered gets
`data-free`. Lengths, sizes and habits of each app: [references/platforms.md](references/platforms.md).

## What comes out

In `videos/NAME`:

- `NAME.mp4`: for the upload. H.264, 30 pictures a second, sound at -14 LUFS.
- `NAME.srt`: the captions for the upload form, if there is a voice.
- `NAME-cover.jpg`: a picture for the cover.
- `index.html`: the player, with a view of the buttons. Also the source: keep it.
- `look/`: pictures for checking.
