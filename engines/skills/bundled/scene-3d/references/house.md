# From a floor plan to a house

One edits `plan.json` and gets walls, doors, windows, furniture, daylight, a view from above and a
walk with collisions. All numbers are metres. `x` goes right and `y` goes down, as on paper, from the
top left corner of the plan.

## From a table

`3d plan scenes/NAME rooms.csv` turns a table into `plan.json`. CSV, tabs, semicolons and Markdown
tables work. The first line names the columns:

```
name,        x,   y,   w,   d
Living room, 0,   0,   5.6, 4.6
Kitchen,     5.6, 0,   3.8, 4.6
Hall,        3.4, 4.6, 2.8, 1.6
front door,  4.8, 6.2, 1
window,      0,   2.3, 1.6
```

`x` and `y` are the top left corner of a room, for doors and windows the middle of the opening. A
column `use` or `floor` may be added. Without doors or windows in the table the script adds usual ones
and says which. Read that list: they are guesses, and the user should know.

If the user has only sizes, arrange the rooms yourself, draw the plan with letters in your answer, and
ask only when two arrangements are really different. From a photo of a plan, read the numbers, add them
up, and compare the sums of both sides before you go on.

## plan.json

```json
{
  "height": 2.6,
  "rooms": [
    { "name": "Living", "use": "living", "x": 0, "y": 0, "w": 5.6, "d": 4.6 },
    { "name": "Studio", "use": "office", "points": [[5.6, 0], [9, 0], [9, 3], [7, 3], [7, 5], [5.6, 5]] }
  ],
  "open": [["Living", "Studio"]],
  "doors": [{ "at": [2.8, 0], "width": 2.4, "kind": "glass" }],
  "windows": [{ "at": [0, 2.3], "width": 1.6, "sill": 0.8, "height": 1.4 }],
  "items": [{ "kind": "sofa", "at": [2, 3], "turn": 180, "w": 2.2 }]
}
```

- Rooms touch each other exactly. The script finds the walls: thin between rooms, thick outside.
- `use`: living, kitchen, dining, bedroom, child, bath, office, laundry, hall. Without it the name
  decides, in several languages. Other rooms get a plant.
- `open` removes the wall between two rooms. Doors: no `kind`, `front` or `glass`.
- Every room is furnished by itself. As soon as `items` has something inside a room, that room gets
  only those. `"furnish": false` in a room leaves it empty. In `items`, `at` is the middle of the back
  edge and `turn` 0 looks down on the plan. Kinds are in `kit/furniture.js`.
- Also: `outer` 0.3, `inner` 0.12, `outside`, `trim`, `frame`, `door` (colours), `start` ([x, y]).

## Style

```js
house(s, plan, {
  back: ['#dfe4dd', '#aab8ae'], // background from above
  walls: { living: '#efe9dc', Bath: '#dbe6e4' }, // by use or by name
  floors: { living: 'walnut', bath: 'stone' }, // oak, walnut, tiles, stone, carpet, concrete
  style: { wood: '#9a6a45', cloth: '#2f6266', accent: '#d9a03c' }, // furniture
})
```

Choose one wood, one cloth colour and one accent for the whole house, and light walls.

## Check it

`check` says which rooms nobody can enter, which doors are on no wall and where openings overlap.
`look` shows the whole, the plan and every room at eye height. Compare the picture "Plan" with the
drawing of the user, room by room. Tell the user that this is a picture and no building plan: walls,
stairs and rules for building are not checked. One floor per house: make a scene for each floor.
