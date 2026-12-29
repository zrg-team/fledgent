import {
  Box3,
  DirectionalLight,
  Mesh,
  NeutralToneMapping,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Sphere,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { ModelLook } from '@fledgent/contracts'

const sides = {
  start: new Vector3(0.62, 0.42, 1),
  front: new Vector3(0, 0.001, 1),
  side: new Vector3(1, 0.001, 0),
  top: new Vector3(0, 1, 0.001),
}
/** The camera moves this long to another side. */
const flight = 420
const ease = (x: number) => 1 - (1 - x) ** 3
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

/** Light, floor and camera around one model. It draws only when something has changed. */
export class Stage {
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(32, 1, 0.01, 100)
  readonly controls: OrbitControls
  readonly ball = new Sphere()
  private readonly renderer: WebGLRenderer
  private readonly center = new Vector3()
  private asked = 0
  private last = 0
  /** Everything that moves by itself. It says whether it needs another picture. */
  private readonly movers = new Set<(seconds: number) => boolean>()

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** After each picture, for what is drawn over it. */
    private readonly drawn: () => void,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFSoftShadowMap
    const room = new PMREMGenerator(this.renderer)
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.62
    room.dispose()
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.zoomToCursor = true
    this.controls.addEventListener('change', this.draw)
    addEventListener('resize', () => this.fit())
    this.fit()
  }

  /** Puts the model on the floor and looks at all of it. */
  show(model: Object3D, plate: boolean) {
    const box = new Box3().setFromObject(model, true)
    box.getBoundingSphere(this.ball)
    const { radius } = this.ball
    this.center.copy(this.ball.center)
    this.scene.add(model)
    model.traverse((x) => {
      x.castShadow = x.receiveShadow = true
    })
    const sun = new DirectionalLight(0xffffff, 1.55)
    sun.position.copy(this.center).add(new Vector3(-1.1, 2.4, 1.5).multiplyScalar(radius * 2))
    sun.target.position.copy(this.center)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.radius = 5
    sun.shadow.normalBias = radius * 0.006
    Object.assign(sun.shadow.camera, {
      ...{ left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6 },
      ...{ near: radius, far: radius * 12 },
    })
    const shade = new ShadowMaterial({ opacity: 0.4, depthWrite: false })
    const ground = new Mesh(new PlaneGeometry(radius * 12, radius * 12), shade)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(this.center.x, box.min.y - radius * 0.002, this.center.z)
    ground.receiveShadow = true
    // Lines every centimetre for a printer. Otherwise the step fits to the model.
    const step = plate && radius < 200 ? 10 : 10 ** Math.floor(Math.log10(radius))
    const grid = gridOf(radius * 5, step)
    grid.position.copy(ground.position)
    this.scene.add(sun, sun.target, ground, grid)
    this.camera.near = radius / 60
    this.camera.far = radius * 60
    this.controls.minDistance = radius * 0.08
    this.controls.maxDistance = radius * 14
    this.fit()
  }
  /** Where the camera has to be to see everything from one side. */
  private spot(from: keyof typeof sides) {
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * Math.min(1, this.camera.aspect)
    const far = (this.ball.radius / Math.sin(Math.atan(half))) * 1.06
    return sides[from].clone().setLength(far).add(this.center)
  }
  look(from: NonNullable<ModelLook['from']>, now = calm) {
    const to = this.spot(from),
      start = this.camera.position.clone(),
      target = this.controls.target.clone()
    let past = now ? flight : 0
    this.move((seconds) => {
      past += seconds * 1000
      const x = ease(Math.min(1, past / flight))
      this.controls.target.lerpVectors(target, this.center, x)
      // Around the model and not through it.
      const far = start.clone().sub(target).length() * (1 - x) + to.clone().sub(this.center).length() * x
      this.camera.position
        .copy(start.clone().sub(target).normalize())
        .lerp(to.clone().sub(this.center).normalize(), x)
        .setLength(far)
        .add(this.controls.target)
      return x < 1
    })
  }
  /** Turns once in the beginning, so that everybody sees that it can be turned. */
  greet() {
    this.look('start', true)
    if (calm) return
    let left = 5
    const stop = () => (left = 0)
    for (const kind of ['pointerdown', 'wheel', 'keydown', 'message'])
      addEventListener(kind, stop, { once: true, capture: true, passive: true })
    this.move((seconds) => {
      left -= seconds
      if (left <= 0) return false
      const way = this.camera.position.clone().sub(this.controls.target)
      way.applyAxisAngle(new Vector3(0, 1, 0), seconds * 0.5 * Math.min(1, left / 1.5))
      this.camera.position.copy(this.controls.target).add(way)
      return true
    })
  }
  /** Where the camera is, counted in sizes of the model, for the next version of the file. */
  get place() {
    const { radius } = this.ball
    return [this.camera.position, this.controls.target].map((x) =>
      x.clone().sub(this.center).divideScalar(radius).toArray(),
    )
  }
  set place([eye, target]: number[][]) {
    const { radius } = this.ball
    this.camera.position.fromArray(eye).multiplyScalar(radius).add(this.center)
    this.controls.target.fromArray(target).multiplyScalar(radius).add(this.center)
    this.draw()
  }
  turn(across: number, up: number) {
    const way = this.camera.position.clone().sub(this.controls.target)
    const side = new Vector3(0, 1, 0).cross(way).normalize()
    const tilt = way.clone().applyAxisAngle(side, up)
    // Not over the top, where left and right change places.
    if (Math.abs(tilt.angleTo(new Vector3(0, 1, 0)) - Math.PI / 2) < 1.5) way.copy(tilt)
    way.applyAxisAngle(new Vector3(0, 1, 0), across)
    this.camera.position.copy(this.controls.target).add(way)
    this.draw()
  }
  closer(by: number) {
    this.camera.position.sub(this.controls.target).multiplyScalar(by).add(this.controls.target)
    this.draw()
  }
  move(mover: (seconds: number) => boolean) {
    this.movers.add(mover)
    this.draw()
  }
  readonly draw = () => {
    this.asked ||= requestAnimationFrame((now) => {
      this.asked = 0
      const seconds = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016
      for (const mover of this.movers) if (!mover(seconds)) this.movers.delete(mover)
      this.controls.update()
      this.renderer.render(this.scene, this.camera)
      this.drawn()
      this.last = this.movers.size ? now : 0
      if (this.movers.size) this.draw()
    })
  }
  private fit() {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.draw()
  }
}

/** A floor of fine lines that gets lost in the distance. */
function gridOf(reach: number, step: number) {
  const lines = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    uniforms: { step: { value: step }, reach: { value: reach } },
    vertexShader: `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 at; uniform float step; uniform float reach;
      float line(float size) { vec2 x = at / size; vec2 d = abs(fract(x - 0.5) - 0.5) / fwidth(x); return 1.0 - min(1.0, min(d.x, d.y)); }
      void main() {
        float fade = 1.0 - smoothstep(0.15, 1.0, length(at) / reach);
        gl_FragColor = vec4(0.62, 0.78, 0.72, max(line(step) * 0.13, line(step * 10.0) * 0.3) * fade);
      }`,
  })
  const floor = new Mesh(new PlaneGeometry(reach * 2, reach * 2), lines)
  floor.rotation.x = -Math.PI / 2
  return floor
}
