/*
 * Turns the subject into a file for other programs: GLB for Blender, game engines and Android, USDZ
 * for iPhone and iPad. Copies that were drawn at once become real shapes again.
 */
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function plain(object) {
  let left = 0
  const out = new THREE.Group()
  out.name = object.name || 'subject'
  object.updateWorldMatrix(true, true)
  const back = object.matrixWorld.clone().invert()
  object.traverseVisible((o) => {
    if (!o.isMesh || o.userData.helper) return
    if (!o.material.isMeshStandardMaterial) return left++
    let g = o.geometry
    if (o.isInstancedMesh) {
      const list = [],
        m = new THREE.Matrix4(),
        c = new THREE.Color()
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m)
        const one = g.clone().applyMatrix4(m)
        if (o.instanceColor) {
          o.getColorAt(i, c)
          const n = one.attributes.position.count,
            old = one.attributes.color,
            colors = new Float32Array(n * 3)
          for (let k = 0; k < n; k++)
            colors.set(
              [c.r * (old?.getX(k) ?? 1), c.g * (old?.getY(k) ?? 1), c.b * (old?.getZ(k) ?? 1)],
              k * 3,
            )
          one.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        }
        list.push(one)
      }
      g = mergeGeometries(list)
    }
    let material = o.material
    if (g.attributes.color && !material.vertexColors)
      ((material = material.clone()), (material.vertexColors = true))
    if (material.normalMap && material.userData.move)
      ((material = material.clone()), (material.onBeforeCompile = () => {}))
    const mesh = new THREE.Mesh(g, material)
    mesh.name = o.name || o.material.name
    mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld))
    out.add(mesh)
  })
  return { out, left }
}
export async function save(object, kind) {
  const { out, left } = plain(object)
  if (!out.children.length) return { bytes: new Uint8Array() }
  const box = new THREE.Box3().setFromObject(out),
    middle = box.getCenter(new THREE.Vector3())
  // Files stand on the floor in the middle, which is where AR puts them.
  out.position.set(-middle.x, -box.min.y, -middle.z)
  const holder = new THREE.Scene()
  holder.add(out)
  holder.updateMatrixWorld(true)
  let triangles = 0
  out.traverse(
    (o) =>
      o.isMesh && (triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3),
  )
  const bytes =
    kind === 'glb'
      ? new Uint8Array(
          await new GLTFExporter().parseAsync(holder, { binary: true, maxTextureSize: 1024 }),
        )
      : new Uint8Array(await new USDZExporter().parseAsync(holder, { maxTextureSize: 1024 }))
  return { bytes, triangles, left, size: box.getSize(new THREE.Vector3()).toArray() }
}
