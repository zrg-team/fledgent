// Boxes are instanced in world space. The sun gets its own orthographic
// depth pass. Redraw the terrain only when the camera or geometry changes.
function voxelRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })
  if (!gl) return painter(canvas)
  function program(vertex, fragment) {
    const p = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    return p
  }
  const base =
    '' +
    'layout(location=0)in vec3 corner;layout(location=1)in vec3 n;' +
    'layout(location=2)in vec3 pos;layout(location=3)in vec3 size;layout(location=4)in vec3 paint;' +
    'const vec3 sun=normalize(vec3(-.57,.84,.38));' +
    'const vec3 right=normalize(vec3(.38,0,.57));' +
    'vec3 shadow(vec3 p){return vec3(dot(right,p),dot(cross(sun,right),p),-dot(sun,p))/52.;}'
  const depth = program(
    base + 'void main(){gl_Position=vec4(shadow(pos+corner*size),1.);}',
    'void main(){}',
  )
  const lit = program(
    base +
      'uniform vec3 across, up, viewer;uniform vec2 offset;' +
      'out vec3 color, coord;out float haze,emissive;' +
      'void main(){' +
      'vec3 p=pos+size*corner;' +
      'gl_Position=vec4(dot(p,across)+offset.x,dot(p,up)+offset.y,-dot(p,viewer)/90.,1.);' +
      'coord=shadow(p+n*.039)*.5+.5;' +
      'emissive=step(1.5,paint.r);' +
      'vec3 rgb=paint-vec3(emissive*2.,0,0);' +
      'float bright=.63+.39*max(0.,dot(sun,n))+.085*n.y-.045*n.x;' +
      'float ao=mix(.82,1.,corner.y);' +
      'color=mix(rgb*bright*ao+vec3(.018,.022,.067)*(1.-n.y),rgb,emissive);' +
      'haze=smoothstep(12.,46.,-dot(p,viewer));' +
      '}',
    'uniform highp sampler2DShadow map;uniform vec3 fog;' +
      'in vec3 color,coord;in float haze,emissive;out vec4 frag;' +
      'void main(){' +
      'float d=texture(map,coord-vec3(0.,0.,.0002));' +
      'vec3 rgb=mix(color*vec3(.61,.7,.81)+vec3(.018,.023,.046),color,max(d,emissive));' +
      'frag=vec4(mix(rgb,fog,haze*.96),1.);' +
      '}',
  )
  const verts = []
  for (const axis of [0, 1, 2])
    for (const sign of [-1, 1]) {
      if (axis === 1 && sign < 0) continue
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const p = [0, 0, 0],
          normal = [0, 0, 0]
        normal[axis] = sign
        p[axis] = sign > 0 ? 1 : 0
        p[(axis + 1) % 3] = k === 1 || k === 2 ? 1 : 0
        p[(axis + 2) % 3] = k >= 2 ? 1 : 0
        verts.push(...p, ...normal)
      }
    }
  const cube = gl.createBuffer(),
    mesh = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, cube)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW)
  for (let i = 0; i < 5; i++) {
    if (i === 2) gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, i < 2 ? 24 : 36, (i < 2 ? i : i - 2) * 12)
    gl.vertexAttribDivisor(i, i < 2 ? 0 : 1)
  }
  const map = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, map)
  const N = 1536
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, N, N)
  for (const t of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, t, gl.LINEAR)
  for (const t of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, t, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.enable(gl.DEPTH_TEST)
  let count
  const draw = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, verts.length / 6, count)
  function set(boxes) {
    count = boxes.length / 9
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(boxes), gl.STATIC_DRAW)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, N, N)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.useProgram(depth)
    draw()
    gl.flush()
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  const uniform = (name) => gl.getUniformLocation(lit, name)
  function render(v) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(lit)
    gl.uniform3fv(
      uniform('across'),
      v.right.map((a) => (a * v.scale * 2) / v.w),
    )
    gl.uniform3fv(
      uniform('up'),
      v.up.map((a) => (a * v.scale * 2) / v.h),
    )
    gl.uniform3fv(uniform('viewer'), v.eye)
    gl.uniform2f(uniform('offset'), (v.ox * 2) / v.w - 1, 1 - (v.oy * 2) / v.h)
    gl.uniform3fv(uniform('fog'), v.fog)
    draw()
  }
  return { set, render }
}

// A projected face renderer keeps the same village usable without WebGL2.
function painter(canvas) {
  const ctx = canvas.getContext('2d')
  let data
  function render(v) {
    const s = canvas.width / v.w
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.clearRect(0, 0, v.w, v.h)
    const visible = []
    for (let i = 0; i < data.length; i += 9) {
      const [x, y, z, w, h, d, r, g, b] = data.slice(i, i + 9)
      const p = v.project(x + w / 2, y + h / 2, z + d / 2),
        size = ((w + h + d) * v.scale) / 2
      if (p.x < -size || p.x > v.w + size || p.y < -size || p.y > v.h + size) continue
      visible.push({ x, y, z, w, h, d, r: r % 2, g, b, zOrder: p.depth })
    }
    visible.sort((a, b) => a.zOrder - b.zOrder)
    for (const { x, y, z, w, h, d, r, g, b } of visible) {
      function side(a, u, k, f) {
        ctx.fillStyle = 'rgb(' + [r, g, b].map((c) => Math.round(c * f * 255)).join(',') + ')'
        ctx.beginPath()
        for (const [i, j] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          const p = v.project(...a.map((n, l) => n + i * u[l] + j * k[l]))
          ctx.lineTo(p.x, p.y)
        }
        ctx.closePath()
        ctx.fill()
      }
      side([x, y, z + (v.eye[2] > 0 ? d : 0)], [w, 0, 0], [0, h, 0], 0.81)
      side([x + (v.eye[0] > 0 ? w : 0), y, z], [0, 0, d], [0, h, 0], 0.65)
      side([x, y + h, z], [w, 0, 0], [0, 0, d], 1)
    }
  }
  return {
    render,
    set: (boxes) => {
      data = boxes
    },
  }
}
