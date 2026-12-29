# Games

One idea, one screen, one minute. The player understands it from one sentence and wants to try again.

## Plan before code

1. **What does the hand do?** Steer, jump, aim, or time a tap. One or two keys are enough.
2. **What is good, what is bad, when is it over?** Doing nothing has to lose.
3. **How does it get harder?** Speed, distance or number, slowly. The first ten seconds are easy.
4. **What does the world look like?** A place with a mood: a river at night, a desk, a roof. Not a grid
   with cubes. Choose the light rig first.

## Parts from `kit/play.js`

```js
const s = stage({ light: 'golden', orbit: false, fov: 45 })
const keys = controls(s) // keys.x and keys.y from -1 to 1, keys.hit('jump'), keys.held('jump')
const g = game(s, keys, {
  name: 'my-game', // the best score is kept under this name
  start() {}, // everything back to the beginning
  update(dt, time) {}, // rules. g.score++, g.end(true) is won, g.end(false) is lost
  idle(dt) {}, // the world before and after a round
  bot(dt) {}, // plays: keys.steer(x, y), keys.press('jump')
  lose(dt) {}, // plays badly, only needed when doing nothing does not lose
})
s.run((dt, time) => { g.step(dt); /* move the pictures and the camera */ }, { area: box })
```

- `bot` is not a toy. `look` films it, and `check` proves with it that the game can be won, lost and
  started again. Write it like a careful player: look ahead, take the best lane, avoid what is near.
- Keep rules and pictures apart: `update` changes numbers, `run` puts objects where the numbers say.
- `slide(body, radius, walls)` keeps a round body out of boxes and circles. `near(a, b, far)` for
  things to collect. Make hits smaller than they look and things to collect larger.
- `follow(value, goal, speed, dt)` for everything that should feel soft: speed, camera, turning.
- `sparks(s).burst(at, {...})`, `shaker(s).hit(0.4)` and `sound.take(row)` answer every event. A thing
  without an answer feels broken. Sounds are made in code: `take`, `jump`, `land`, `hit`, `splash`,
  `whoosh`, `win`, `lose`, `tone(from, { to, length })`, `hiss({...})`, `music(notes)`.
- `area` in `run` is a `THREE.Box3` around the place where shadows are needed. For a long way call
  `s.light.cover(middle, radius)` in every picture.

## The page

`page.html` shows the states with `data-game` on `<html>`: `ready`, `playing`, `won`, `lost`, and
`data-paused`. `[data-score]`, `[data-best]` and `[data-start]` are filled and connected by the kit,
others with `g.show('lives', '...')`. Keep the score small and at the edge. A button for touch gets
`data-key="jump"`, `[data-stick]` shows the stick. `controls(s, { whole: true })` makes the whole
picture a stick, good when there is only steering. The game stops when the window loses the focus.

## Looks

- The first screen is a picture of the world with the hero in it, not a menu. Let the camera move.
- The hero is the brightest or most colourful thing. Things to collect glow. Dangers have another
  colour and another outline, so that one does not need the colour.
- The camera stands behind and above, looks ahead of the hero and follows with `follow`. In a tall
  window it goes up and back.
- For a long world cut everything into pieces and hide what the fog covers.
- Water at night: draw each light once more as a soft streak below a half clear `water({ clear: 0.4 })`.
