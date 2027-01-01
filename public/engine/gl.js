/** A thin layer over WebGL2: programs, textures and the pictures that one step hands to the next. */
Fl.gl = (canvas) => {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    // Without a graphics card the processor would need seconds for each picture.
    failIfMajorPerformanceCaveat: true,
  })
  if (!gl) return null
  const hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float')
  gl.getExtension('OES_texture_float_linear')
  // Without this, the graphics card takes a detour on Windows for values that a whole side shares.
  const first = gl.getExtension('WEBGL_provoking_vertex')
  first?.provokingVertexWEBGL(first.FIRST_VERTEX_CONVENTION_WEBGL)

  const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DShadow;
`
  const beside = gl.getExtension('KHR_parallel_shader_compile'),
    waiting = new Set()
  const stage = (type, source) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    return s
  }
  /** Compiles in the background where the browser can. `ready` reports a mistake with its line. */
  function program(vertex, fragment, defines = '') {
    const p = gl.createProgram(),
      v = stage(gl.VERTEX_SHADER, head + defines + vertex),
      f = stage(gl.FRAGMENT_SHADER, head + defines + fragment)
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.linkProgram(p)
    waiting.add(p)
    const at = {},
      slots = {}
    return {
      use() {
        if (!this.ok) {
          if (!gl.getProgramParameter(p, gl.LINK_STATUS))
            throw Error(gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p) || 'WebGL')
          this.ok = true
          for (const [name, slot] of [
            ['Frame', 0],
            ['Groups', 1],
          ]) {
            const i = gl.getUniformBlockIndex(p, name)
            if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, i, slot)
          }
        }
        gl.useProgram(p)
        return this
      },
      at: (name) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))),
      set(values) {
        for (const name in values) {
          const u = this.at(name),
            v = values[name]
          if (!u) continue
          if (typeof v === 'number') gl.uniform1f(u, v)
          else if (v.length === 16) gl.uniformMatrix4fv(u, false, v)
          else if (v.length === 4) gl.uniform4fv(u, v)
          else if (v.length === 3) gl.uniform3fv(u, v)
          else gl.uniform2fv(u, v)
        }
        return this
      },
      /** Puts a texture into a slot and tells the program about it. */
      bind(name, slot, texture, kind = gl.TEXTURE_2D) {
        gl.activeTexture(gl.TEXTURE0 + slot)
        gl.bindTexture(kind, texture)
        if (slots[name] !== slot) gl.uniform1i(this.at(name), (slots[name] = slot))
        return this
      },
    }
  }

  const color = hdr
    ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]
    : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]
  // The world itself: half the memory, and as fine as the eye because it is kept as a root.
  const world = [gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV]
  const small = [gl.R8, gl.RED, gl.UNSIGNED_BYTE]
  const depth = [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT]
  function texture(w, h, [inside, format, type], { nearest, data = null } = {}) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, data)
    const filter = nearest ? gl.NEAREST : gl.LINEAR
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  /** A picture to draw into. `free` gives its memory back, because the size of the window changes. */
  function target(w, h, format = color, withDepth = false) {
    const fb = gl.createFramebuffer(),
      tex = texture(w, h, format),
      z = withDepth && texture(w, h, depth, { nearest: true })
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (z) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, z, 0)
    return {
      fb,
      tex,
      z,
      w,
      h,
      free() {
        gl.deleteFramebuffer(fb)
        gl.deleteTexture(tex)
        if (z) gl.deleteTexture(z)
      },
    }
  }
  /** The same with several samples for each pixel, for smooth edges. */
  let most = -1
  function smoothTarget(w, h, wanted) {
    // Asking takes a moment, so it happens once.
    if (most < 0) most = gl.getInternalformatParameter(gl.RENDERBUFFER, world[0], gl.SAMPLES)?.[0] ?? 0
    const samples = Math.min(wanted, most)
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    const parts = [
      [gl.COLOR_ATTACHMENT0, world[0]],
      [gl.DEPTH_ATTACHMENT, depth[0]],
    ].map(([slot, format]) => {
      const r = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, r)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, r)
      return r
    })
    return {
      fb,
      w,
      h,
      samples,
      free() {
        gl.deleteFramebuffer(fb)
        for (const r of parts) gl.deleteRenderbuffer(r)
      },
    }
  }
  function shadowTarget(size) {
    const fb = gl.createFramebuffer(),
      z = texture(size, size, depth)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, z, 0)
    gl.drawBuffers([gl.NONE])
    return { fb, z, size }
  }

  const buffer = (kind, data, use = gl.STATIC_DRAW) => {
    const b = gl.createBuffer()
    gl.bindBuffer(kind, b)
    gl.bufferData(kind, data, use)
    return b
  }
  /** Numbers that all programs share. */
  function block(slot, length) {
    const data = new Float32Array(length),
      b = buffer(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, slot, b)
    return {
      data,
      send() {
        gl.bindBuffer(gl.UNIFORM_BUFFER, b)
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data)
      },
    }
  }
  /** Whether all programs are compiled. Whoever waits for this never blocks the page. */
  function ready() {
    if (beside) for (const p of waiting) if (gl.getProgramParameter(p, beside.COMPLETION_STATUS_KHR)) waiting.delete(p)
    return !beside || !waiting.size
  }
  /** Waits until the graphics card has done everything so far. */
  const spot = new Uint8Array(4)
  function finish() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, spot)
  }
  const nothing = gl.createVertexArray()
  /** One triangle that covers the whole picture. */
  function cover() {
    gl.bindVertexArray(nothing)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return {
    gl, hdr, program, ready, finish, texture, target, smoothTarget, shadowTarget, buffer, block, cover,
    /** For what a program makes up on its own, without any numbers from here. */
    nothing: () => gl.bindVertexArray(nothing),
    formats: { color, world, small, depth },
  }
}
