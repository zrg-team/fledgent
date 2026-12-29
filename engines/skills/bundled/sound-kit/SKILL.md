---
name: sound-kit
description: Makes sound as files, without an account or a key. Sound effects for games and apps, instrumental music and seamless loops from notes, and speech from a text for audiobooks and podcasts. Use when the user wants a sound effect, UI sounds, ambience, background music, a jingle, a game soundtrack, a MIDI file, a voice-over, a podcast intro, or a story or article read aloud.
license: MIT
---

# Sound kit

You write a small text file, and a script turns it into sound: WAV, M4A, for music also MIDI, and one
page to listen to it. The same file always gives the same sound.

You can not hear, and nobody has listened before you hand it over. The numbers from `check` and the
picture from `look` are your ears. Use both every time, and tell the user that they are the first to
listen.

## Commands

`node <this folder>/scripts/sound.mjs COMMAND`, in the folder of the project:

| Command | What it does |
| --- | --- |
| `new NAME --kind effects --with coin,door` | A set of effects to start from, in `sounds/NAME/effects.mjs` |
| `new NAME --kind music` | A score to start from, in `sounds/NAME/song.mjs` |
| `new NAME --kind speech --language vi` | A script to start from, in `sounds/NAME/script.md` |
| `list` | All effects, instruments, drum kits, grooves, scales and voices |
| `check DIR` | Faults that can be measured, one `CHECK:` line each |
| `look DIR` | `look/sheet.png`: wave, spectrum, loudness, notes or words. `--at 30-60` shows a part |
| `render DIR` | The finished files and `index.html`. `--stems` gives every track of a piece |
| `speak DIR` | The times of all sentences. `--again 3,7` reads those once more |
| `listen DIR` | Optional, for speech: writes down what is heard and compares it with the text |

## Workflow

1. **Ask what it is for** if that is not clear: which game, app or show, which mood, how long, loop or
   piece with an end. Do not wait for more than that.
2. **Start** with `new` and read the guide for this kind of work, before you write:
   - effects: [references/effects.md](references/effects.md)
   - music: [references/music.md](references/music.md)
   - speech: [references/speech.md](references/speech.md)
3. **Write the file.** Replace the example completely. Effects need layers and their own character,
   music needs a plan of sections and a motif that returns, speech needs a text for the ear.
4. **`check`.** Fix every `CHECK:` line, or say in one sentence why it is meant.
5. **`look`.** Open `look/sheet.png` as an image. In a Fledgent session use
   `freehand look sounds/NAME/look/sheet.png`. Go through the list below. Repeat 3 to 5.
6. **`render`.** Then hand over `index.html`, which opens with a double click, and the files.

## What to look for in the picture

- **Effects:** does the wave start at once and end softly? Do the three takes look like brothers, not
  like copies or strangers? Is there light in the spectrum above 300 Hz, so that a phone plays it?
- **Music:** can you see the sections in the notes and in the loudness curve? Does the melody have
  air, a highest point, and rows that return with a change? Does anything stay the same for more than
  eight bars? Is the lowest part free for the bass?
- **Loops:** do the last and the first second look alike?
- **Speech:** is there a dark gap between sentences and a wider one between paragraphs? Is the
  loudness curve flat while people talk? Does the music lie well below the voice?

## Rules that matter most

- Make it for this project. An effect belongs to a world: material, size, distance. All tones of a
  set stay in one key, the key of the music.
- Fewer layers, each with a job: hit, body, tail. Fewer tracks: melody, chords, bass, drums, one more.
- The script sets the levels. Do not make things louder by hand; use `level` for what stands in front.
- Never copy a known melody, a sound logo or the voice of a real person. "In the style of" is fine.
- Say what is made by a computer voice when the user publishes it.

## What it needs and loads

Node.js 22 and Chrome or Edge. Nothing is sent anywhere. Three things are loaded once, when they are
needed for the first time, into `.cache/sound-kit` and `.cache/reel-voices` in the home folder:

- **Recorded instruments** for music: MuseScore General SoundFont 0.2, 38 MB, from ftp.osuosl.org, MIT
  licence, by S. Christian Collins, Michael Cowgill and Frank Wen. Unpacked parts need up to 300 MB.
  Without a network, calculated instruments play, and `check` says so.
- **Voices** for speech: Piper voices, 63 to 114 MB each, from huggingface.co/rhasspy/piper-voices. This
  part also needs [uv](https://docs.astral.sh/uv), which runs Piper on this computer.
- **A speech recogniser**, only for `listen`: whisper.cpp with the model small-q5_1, 190 MB, from
  huggingface.co/ggerganov/whisper.cpp, MIT licence. It needs uv too.

The files that you make belong to the user and may be sold. Two voices want their name in the
credits (Vietnamese and French); `render` prints the line.

## Limits

- No singing, no lyrics, no real recording of a place or an animal. Say so, and offer what fits.
- MP3 is not possible, M4A plays in the same places. `--opus` writes Ogg Opus.
- Synthetic voices read well but do not act. Jokes, anger and whispering do not work.
- Weak effects, from tests with a listening model: engines, footsteps, splashes and punches are
  recognised less surely than coins, lasers, glass, bells, explosions and birds. Offer more takes.
