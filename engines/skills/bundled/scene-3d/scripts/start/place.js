/*
 * A real place as a model. First get its data: scene.mjs map DIR "LAT,LON" --radius 300
 * Then give it the colours of the city: walls, roofs, water.
 */
import { stage } from './kit/stage.js'
import { place } from './kit/place.js'
import data from './place.json'

const s = stage({ light: 'day', fov: 30, near: 2 })
const city = place(s, data, {
  // palette: ['#efe4cf', '#e6d5b8'], roof: '#b26a4a', pitched: true, landmarks: 7, from: [0.55, 0.62, 1]
})

for (const button of document.querySelectorAll('[data-light]'))
  if (button.matches('button')) button.onclick = () => city.light(button.dataset.light)
document.querySelector('[data-above]').onclick = () => city.above(undefined, 2)

s.spin(3)
s.run((dt) => city.update(dt))
