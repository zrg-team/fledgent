import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  RingGeometry,
  Vector2,
  Vector3,
  type Object3D,
} from 'three'
import type { Places } from '@fledgent/contracts'
import type { Loaded } from './load'
import { meshesOf } from './load'
import type { Stage } from './stage'

const accent = new Color(0x2fbf95)
/** A click that has moved further than this has turned the model. */
const still = 5
const plain = (text: string) => text.replace(/[`\s[\]]+/g, ' ').trim()

/**
 * Lets the user point at a model. A place has the name of the part and the coordinates of the file,
 * so that an agent finds both in the program that made it, and so that it is found again after a
 * new version of the file.
 */
export function placesOf(stage: Stage, { model, unit, up }: Loaded): Places {
  const meshes = meshesOf(model),
    ray = new Raycaster()
  const ring = new Mesh(
    new RingGeometry(0.62, 1, 40),
    new MeshBasicMaterial({ color: accent, depthTest: false, transparent: true, side: DoubleSide }),
  )
  ring.renderOrder = 10
  ring.visible = false
  stage.scene.add(ring)
  /** The part under the pointer, once more in green. */
  const glow = new MeshBasicMaterial({
    ...{ color: accent, transparent: true, opacity: 0.28, depthWrite: false },
    ...{ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
  })
  let lit: Mesh | undefined, shell: Object3D | undefined
  let from: [number, number] | undefined
  addEventListener('pointerdown', (e) => (from = [e.clientX, e.clientY]), true)

  function hit(x: number, y: number) {
    ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), stage.camera)
    return ray.intersectObjects(meshes, false)[0]
  }
  function light(mesh?: Mesh) {
    if (mesh === lit) return
    shell?.removeFromParent()
    lit = mesh
    // One part alone needs no colour to be told from others.
    if (!mesh || meshes.length < 2) return
    const copy = mesh.clone(false)
    copy.material = glow
    copy.castShadow = copy.receiveShadow = false
    copy.position.set(0, 0, 0)
    copy.rotation.set(0, 0, 0)
    copy.scale.set(1, 1, 1)
    mesh.add((shell = copy))
  }
  const nameOf = (mesh: Object3D) => {
    const names: string[] = []
    for (let x: Object3D | null = mesh; x && x !== model.parent && names.length < 2; x = x.parent)
      if (x.name) names.unshift(plain(x.name))
    return names.join(' / ')
  }
  const digits = unit === 'mm' ? 1 : 3
  return {
    over(x, y, picking) {
      const found = picking ? hit(x, y) : undefined
      light(found?.object as Mesh | undefined)
      const seen = ring.visible
      ring.visible = !!found
      if (found) {
        const normal = found.face?.normal.clone().transformDirection(found.object.matrixWorld)
        ring.position.copy(found.point)
        ring.lookAt(found.point.clone().add(normal ?? new Vector3(0, 1, 0)))
        ring.scale.setScalar(stage.camera.position.distanceTo(found.point) * 0.012)
      }
      if (found || seen) stage.draw()
    },
    at(x, y) {
      if (from && Math.hypot(x - from[0], y - from[1]) > still) return
      const found = hit(x, y)
      if (!found) return
      const name = nameOf(found.object)
      const point = model.worldToLocal(found.point.clone())
      const at = (['x', 'y', 'z'] as const).map((a) => `${a} ${point[a].toFixed(digits)}`).join(', ')
      const selector = `${name && name + ' '}[${at}${unit ? ' ' + unit : ''}, ${up} is up]`
      return { selector, text: '' }
    },
    where(selector) {
      const at = selector.match(/\[x (-?[\d.]+), y (-?[\d.]+), z (-?[\d.]+)/)
      if (!at) return
      const point = model.localToWorld(new Vector3(+at[1], +at[2], +at[3])).project(stage.camera)
      if (point.z > 1) return
      const x = ((point.x + 1) / 2) * innerWidth,
        y = ((1 - point.y) / 2) * innerHeight
      return x < 0 || y < 0 || x > innerWidth || y > innerHeight ? undefined : { x, y }
    },
  }
}
