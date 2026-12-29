# A real place

`3d new NAME --kind place`, then `3d map scenes/NAME "40.7074,-74.0113" --radius 300`. That gets
buildings, streets, water, parks and trees of OpenStreetMap once and saves them as `place.json`.
Asking again uses the saved file. Delete it for newer data.

- **Numbers are best:** latitude, then longitude. A right click in most maps shows them. A name works
  for well-known places that are written exactly as on the map: `"Piazza San Marco"`. The script says
  what it found and offers others.
- **Radius** 250 to 350 m is right for a dense centre, 500 for a park or a small town. At 1000 m nobody
  sees a house any more, and the page gets slow.
- The script says how many heights are real, come from the number of floors, or are guessed. The page
  shows the number of guessed ones. Leave that line and the credit "© OpenStreetMap contributors"
  where they are. The licence of the data (ODbL) asks for the credit, also on a picture or a film.

## Make it look like that city

```js
const city = place(s, data, {
  palette: ['#d98f6a', '#e6b58a', '#ecd3b0'], // walls without a colour in the map
  roof: '#b5603f', // sloping roofs, `flat` for the others
  pitched: true, // small houses without a known roof get a gable: old towns
  usual: 12, // metres, for buildings without a height and without known neighbours
  landmarks: ['Basilica di San Marco', 'Palazzo Ducale'], // or a number
  colors: { water: '#3b8c93', park: '#8fae68', street: '#8b8a8a', ground: '#d9d2c5' },
  from: [0.55, 0.62, 1], // first camera, x east, z south
  cars: 70, // 0 where there are none
})
```

Think of photos of the city and choose five wall colours and one roof. Paris: cream walls, grey-blue
roofs. An old town in Vietnam: ochre walls, dark red tiles, no cars. New York: leave `pitched` out.
`map` lists known places: choose four to six that people look for, in the spelling of the list. Turn
`from` so that the most famous building is in front and nothing high hides it.

`city.light('day' | 'evening' | 'night')` changes the light, `city.visit(city.marks[0])` flies to a
landmark, `city.above()` goes back. Own things such as a marker or a route go into `s.subject`:
`x = (lon - data.lon) * 111320 * cos(lat)`, `z = (data.lat - lat) * 111320`.

## What it can not do

The ground is flat, there are no hills. Facades are patterns, not photos. Buildings that cross the edge
are left out. In many regions most heights are missing: say so. It is no base for planning.

## The server

The script asks `overpass.private.coffee`, a non-profit that allows every kind of project. It is
often busy: the script waits and tries again. If it gives up, try again in some minutes, or name
another Overpass server whose rules fit with `--server https://.../api/interpreter`. Ask for one place
at a time. Saved answers of Overpass (JSON with `out geom`) can be used with `--file answer.json`.
