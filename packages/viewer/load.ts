import {
  AnimationClip,
  Box3,
  FileLoader,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { buildMesh, VOXLoader } from 'three/examples/jsm/loaders/VOXLoader.js'
import type { ModelFacts } from '@fledgent/contracts'

/** `model` has the coordinates of the file. Its parent turns it, so that up is up. */
export type Loaded = {
  model: Object3D
  clips: AnimationClip[]
  unit?: ModelFacts['unit']
  up: 'y' | 'z'
}

type Voxels = { scene?: Object3D | null; chunks: Parameters<typeof buildMesh>[0][] }
/** Files without colours look like a part from a printer. */
const plain = () => new MeshStandardMaterial({ color: 0xb9c6c0, roughness: 0.62, side: 2 })

/** The part of a binary STL file before its first triangle. */
const header = 84
/** The loader expects this part in a text too, but a text without a triangle is shorter. */
async function printed(url: string) {
  const loader = new FileLoader().setResponseType('arraybuffer')
  let data = (await loader.loadAsync(url)) as ArrayBuffer
  if (data.byteLength < header) {
    const longer = new Uint8Array(header).fill(32)
    longer.set(new Uint8Array(data))
    data = longer.buffer
  }
  return new STLLoader().parse(data)
}

export async function load(url: string, end: string): Promise<Loaded> {
  if (end === 'glb' || end === 'gltf') {
    const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
    // A file does not need to have a scene.
    return { model: scene ?? new Group(), clips: animations, unit: 'm', up: 'y' }
  }
  if (end === 'stl') {
    const shape = await printed(url),
      material = plain()
    material.vertexColors = shape.hasAttribute('color')
    return { model: new Mesh(shape, material), clips: [], unit: 'mm', up: 'z' }
  }
  if (end === '3mf')
    return { model: await new ThreeMFLoader().loadAsync(url), clips: [], unit: 'mm', up: 'z' }
  if (end === 'vox') {
    // Only files with several models say how they stand together.
    const { scene, chunks } = (await new VOXLoader().loadAsync(url)) as unknown as Voxels
    const model = scene ?? new Group().add(...chunks.map(buildMesh))
    return { model, clips: [], up: 'y' }
  }
  const model = await new OBJLoader().loadAsync(url)
  model.traverse((x) => {
    if (x instanceof Mesh) x.material = plain()
  })
  return { model, clips: [], up: 'y' }
}

export function meshesOf(model: Object3D) {
  const found: Mesh[] = []
  model.traverse((x) => {
    if (x instanceof Mesh && x.geometry.hasAttribute('position')) found.push(x)
  })
  return found
}
export function factsOf({ model, clips, unit }: Loaded): ModelFacts {
  const meshes = meshesOf(model)
  let triangles = 0
  for (const x of meshes) {
    const { index, attributes } = x.geometry
    const copies = 'count' in x && typeof x.count === 'number' ? x.count : 1
    triangles += ((index?.count ?? attributes.position.count) / 3) * copies
  }
  const size = new Box3().setFromObject(model, true).getSize(new Vector3())
  return {
    size: [size.x, size.y, size.z],
    unit,
    triangles: Math.round(triangles),
    parts: meshes.length,
    clips: clips.map((x, i) => x.name || String(i + 1)),
  }
}
