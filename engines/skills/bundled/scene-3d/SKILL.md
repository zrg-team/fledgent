---
name: scene-3d
description: Makes 3D scenes for the web with three.js, with light, materials, shadows and camera already tested. Every result is one HTML file. Use when the user wants a 3D product viewer, a 3D hero for a website, a diorama, a 3D browser game, a floor plan as a house to walk through, or a real place from the map as a 3D city model, or asks for three.js, WebGL, GLB or USDZ.
license: MIT
---

# 3D scenes for the web

You write one JavaScript file with the help of a small kit, look at pictures of it, and improve it.
The script builds one HTML file that opens by double click and works on any web server.

It needs Node.js 22 and Chrome or Edge, no account and no key. The first run gets three.js 0.188
(MIT, 4.5 MB) from registry.npmjs.org, checks it and keeps it in `~/.cache/scene-3d`. Only `map` asks
another server, for map data. Nothing else leaves the computer.

## Workflow

`3d` below stands for `node <this folder>/scripts/scene.mjs`.

1. **Start.** `3d new NAME --kind scene` makes `scenes/NAME` with `main.js`, `page.html` and `kit/`.
   Then read the guide for its kind:

   | Kind | For | Guide |
   | --- | --- | --- |
   | `scene` | product viewer, hero, diorama, model | [references/scene.md](references/scene.md) |
   | `game` | a game with start, win, lose and sound | [references/game.md](references/game.md) |
   | `house` | a floor plan: view from above and walk | [references/house.md](references/house.md) |
   | `place` | streets and buildings of a real place | [references/place.md](references/place.md) |

2. **Decide the look first.** One sentence: which subject, which light, which three colours, which
   feeling. The start scene shows how the kit is used. Its speaker, its island and its words are
   examples: replace them all.
3. **Build** the subject in `main.js` and the words in `page.html`, in the language of the user.
4. **Check.** `3d check scenes/NAME` measures errors, a dark or washed-out picture, a subject that is
   cut off, text on the subject, and the costs. It plays a game: start, lose, start again. Fix or
   explain every `CHECK:` line.
5. **Look.** `3d look scenes/NAME` writes `look/sheet.png` with several cameras and a phone. Open it
   as an image, in a Fledgent session with `freehand look scenes/NAME/look/sheet.png`. For one camera
   in full size add `--view "Start,Close"`, for the phone `--phone`.
6. **Repeat 3 to 5** until the list below is fine. The first version never is. Three rounds are normal.
7. **Hand over** `scenes/NAME/index.html`, what one can do in it, and what is made up. `check` and
   `look` build it each time, `3d build scenes/NAME` builds it alone. Say that you did not hear the
   sound and did not try it on a real phone.

`3d glb scenes/NAME` and `3d usdz scenes/NAME` save the subject for 3D programs and for AR on iPhones.

## What to look for

- Does one see at once what it is? Compare with photos of the real thing in your mind: proportions,
  how parts meet, what holds what. Wrong proportions are worse than missing details.
- Are there details in three sizes: the big form, its parts, and small things such as seams, screws
  and edges? Plain boxes and balls look like a test.
- Do edges catch light? Nothing real has a perfectly sharp edge.
- Do things stand on the ground, with a dark spot where they touch it?
- Is there a clear light side and a dark side, and one strongest place in the picture?
- Are there at most three colours and one accent? Is the background part of them?
- Is the subject large enough, and is the text readable beside it, on the phone, too?
- Does something move, slowly and for a reason?

## Rules

- Write positions in metres. Small products may be ten times larger.
- Use `shape`, `paint`, `mesh` and `group` from the kit. Raw `MeshStandardMaterial` boxes look cheap.
- Put what the scene is about into `s.subject`. It is measured, framed and exported.
- Give `s.views` a camera for every state worth seeing: `look` takes a picture of each one.
- Time comes from `s.run((dt, time) => ...)` and `s.move(seconds, each)`, never from
  `requestAnimationFrame`, timers or `Date`. Otherwise the pictures of `look` are wrong.
- `join()` what does not move by itself, `copies()` for the same thing many times.
- Import only from `three`, `three/addons/...`, `./kit/...` and files in the folder. JSON, pictures,
  sounds and `.glb` can be imported and end up inside the page. No links to other servers.
- Models and pictures from others: only with a licence that allows it, and name them on the page.

Costs, numbers for phones, and how to put a scene into an existing website:
[references/costs.md](references/costs.md).
