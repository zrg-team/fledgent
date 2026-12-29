/*
 * A house from a plan. Change plan.json and not this file, until the house is right. Colours,
 * floors and furniture can be set here, and parts of your own can be added to the scene.
 */
import { stage } from './kit/stage.js'
import { floor } from './kit/shape.js'
import { controls } from './kit/play.js'
import { house } from './kit/house.js'
import plan from './plan.json'

const s = stage({ light: 'studio', fov: 32 })
s.ground = floor({ power: 0.3, y: -0.31 })
s.scene.add(s.ground)

const keys = controls(s)
const home = house(s, plan, {
  // walls: { Bath: '#d5e2df' }, floors: { Living: 'walnut' }, names: false, furnish: false
})

// The buttons of the page: from above, and one for each room.
const nav = document.querySelector('nav')
const button = (text, act) => {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = act
  nav.append(b)
  return b
}
for (const room of home.rooms) if (room.spot) button(room.name, () => home.enter(room.name))
document.querySelector('[data-above]').onclick = () => home.above(undefined, 1.2)
document.querySelector('[data-walk]').onclick = () => home.enter()
document.querySelectorAll('[data-area]').forEach((e) => (e.textContent = Math.round(home.area)))

s.run((dt) => home.update(dt, keys))
