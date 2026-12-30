/**
 * The page that shows a 3D file. It runs in a frame of its own and says to the page around it
 * `{ fledgent: { model: ModelFacts | null } }`, and hears `{ fledgent: { look: ModelLook } }`.
 */
import { AnimationMixer, Group, Mesh, MeshBasicMaterial, type AnimationAction } from 'three'
import type { ModelFacts, ModelLook, Places } from '@fledgent/contracts'
import { factsOf, load, meshesOf } from './load'
import { placesOf } from './places'
import { Stage } from './stage'

declare global {
  interface Window {
    fledgentPlaces?: Places
  }
}
const canvas = document.querySelector('canvas')!
const { src = '', end = '', empty = '', unreadable = '' } = canvas.dataset
const kept = 'fledgent-camera:' + src

function tell(model: ModelFacts | null) {
  if (parent !== window) parent.postMessage({ fledgent: { model } }, '*')
}
/** In place of a picture in which nothing can be seen. The program has put the words into the page. */
function say(text: string) {
  const note = document.createElement('p')
  note.role = 'status'
  note.textContent = text
  canvas.replaceWith(note)
  tell(null)
}

async function start() {
  const loaded = await load(src, end).catch((e) => console.error(e))
  if (!loaded) return say(unreadable)
  const { model, clips, up, unit } = loaded,
    facts = factsOf(loaded)
  // A file can also have a part without a single triangle.
  if (!facts.triangles) return say(empty)
  // Up is up: a printer counts it with z, and the picture with y.
  const turned = new Group()
  if (up === 'z') turned.rotation.x = -Math.PI / 2
  turned.add(model)
  turned.updateMatrixWorld(true)
  let timer = 0
  const stage = new Stage(canvas, () => {
    // The numbers of the marked places move along.
    dispatchEvent(new Event('scroll'))
    clearTimeout(timer)
    timer = window.setTimeout(() => sessionStorage.setItem(kept, JSON.stringify(stage.place)), 250)
  })
  stage.show(turned, unit === 'mm')
  // After a new version of the file the user looks from the same place.
  const before = sessionStorage.getItem(kept)
  if (before) stage.place = JSON.parse(before)
  else stage.greet()
  window.fledgentPlaces = placesOf(stage, loaded)

  const mixer = new AnimationMixer(model)
  let action: AnimationAction | undefined
  function play(clip: number | null) {
    if (action) action.paused = true
    if (clip === null || !clips[clip]) return (action = undefined)
    mixer.stopAllAction()
    action = mixer.clipAction(clips[clip])
    action.paused = false
    action.play()
    const mine = action
    stage.move((seconds) => {
      if (action !== mine) return false
      mixer.update(seconds)
      return true
    })
    return
  }
  const lines = new MeshBasicMaterial({
    color: 0x0b2a20,
    wireframe: true,
    transparent: true,
    opacity: 0.38,
  })
  const meshes = meshesOf(model)
  let drawn: Mesh[] = []
  function net(on: boolean) {
    drawn.forEach((x) => x.removeFromParent())
    drawn = []
    if (on)
      for (const x of meshes) {
        const copy = x.clone(false)
        copy.material = lines
        copy.castShadow = copy.receiveShadow = false
        copy.position.set(0, 0, 0)
        copy.rotation.set(0, 0, 0)
        copy.scale.set(1, 1, 1)
        copy.raycast = () => {}
        x.add(copy)
        drawn.push(copy)
      }
    stage.draw()
  }
  addEventListener('message', (e) => {
    const look: ModelLook | undefined = e.source === parent && e.data?.fledgent?.look
    if (!look) return
    if (look.from) stage.look(look.from)
    if (look.lines !== undefined) net(look.lines)
    if (look.clip !== undefined) play(look.clip)
  })
  addEventListener('keydown', (e) => {
    const steps: Record<string, () => void> = {
      ArrowLeft: () => stage.turn(-0.12, 0),
      ArrowRight: () => stage.turn(0.12, 0),
      ArrowUp: () => stage.turn(0, -0.1),
      ArrowDown: () => stage.turn(0, 0.1),
      '+': () => stage.closer(0.9),
      '-': () => stage.closer(1.1),
      Home: () => stage.look('start'),
    }
    const step = !e.ctrlKey && !e.metaKey && !e.altKey && steps[e.key]
    if (!step) return
    e.preventDefault()
    step()
  })
  document.body.dataset.ready = ''
  tell(facts)
}
void start()
