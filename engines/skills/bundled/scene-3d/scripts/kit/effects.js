/*
 * Turns what the camera sees into the final picture: soft dark corners where things meet, glow
 * around bright things, tone mapping, contrast, colour and vignette. One pass each, so that a
 * phone can do it, too.
 */
import * as THREE from 'three'

const screen = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/**
 * Shadows like those of a real lamp: sharp where a thing touches the floor, soft further away. A
 * shadow map only answers "lit or not", so the way to the thing that throws the shadow is found by
 * asking again some steps nearer to the light. `radius` below 1 is the size of the lamp.
 */
const small = matchMedia('(pointer: coarse)').matches
const chunk = THREE.ShaderChunk.shadowmap_pars_fragment
THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(
  /vec2 radius = shadowRadius \* texelSize;[\s\S]*?\) \* 0\.2;/,
  `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  vec2 radius = shadowRadius * texelSize;
  if ( shadowRadius < 1.0 ) {
    float way = 0.0, before = 0.0;
    for ( int i = 0; i < ${small ? 4 : 7}; i ++ ) {
      float ahead = 0.0025 * exp2( float( i ) * ${small ? '2.0' : '1.1'} );
      vec2 at = shadowCoord.xy + vogelDiskSample( i, ${small ? 4 : 7}, phi ) * shadowRadius * 0.16;
      way += ( ahead - before ) * ( 1.0 - texture( shadowMap, vec3( at, shadowCoord.z - ahead ) ) );
      before = ahead;
    }
    radius = max( vec2( min( way * 2.2, 0.16 ) * shadowRadius ), 1.3 * texelSize );
  }
  shadow = 0.0;
  for ( int i = 0; i < ${small ? 8 : 24}; i ++ )
    shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${small ? 8 : 24}, phi ) * radius, shadowCoord.z ) );
  shadow /= ${small ? 8 : 24}.0;`,
)

const aoShader = `
varying vec2 vUv;
uniform sampler2D depth;
uniform mat4 lens, back;
uniform vec2 size;
uniform float radius, strength;
vec3 place(vec2 at) {
  vec4 p = back * vec4(vec3(at, texture2D(depth, at).x) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  if (texture2D(depth, vUv).x >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec2 e = 1.0 / size;
  vec3 p = place(vUv);
  vec3 l = p - place(vUv - vec2(e.x, 0.0)), r = place(vUv + vec2(e.x, 0.0)) - p;
  vec3 b = p - place(vUv - vec2(0.0, e.y)), t = place(vUv + vec2(0.0, e.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float far = lens[2][3] == 0.0 ? 1.0 : -p.z;
  float reach = min(radius * lens[1][1] * 0.5 * size.y / far, size.y * 0.16);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  float sum = 0.0, r2 = radius * radius;
  for (int i = 0; i < 14; i++) {
    float part = (float(i) + 0.5) / 14.0, a = float(i) * 2.399963 + turn;
    vec3 v = place(vUv + vec2(cos(a), sin(a)) * part * reach * e) - p;
    float vv = dot(v, v), f = max(r2 - vv, 0.0);
    sum += f * f * f * max((dot(v, n) - 0.012 * radius - 0.0006 * far) / (0.0001 * r2 + vv), 0.0);
  }
  gl_FragColor = vec4(max(0.0, 1.0 - sum * strength * radius * 5.0 / (r2 * r2 * r2 * 14.0)));
}`
const blurShader = `
varying vec2 vUv;
uniform sampler2D image, depth;
uniform vec2 dir, range;
float far(vec2 at) { float z = texture2D(depth, at).x; return range.x * range.y / (range.y - z * (range.y - range.x)); }
void main() {
  float here = far(vUv), sum = 0.0, all = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 at = vUv + dir * float(i);
    float w = exp(-0.18 * float(i * i)) * max(0.0, 1.0 - abs(far(at) - here) / (0.03 * here));
    sum += texture2D(image, at).r * w;
    all += w;
  }
  gl_FragColor = vec4(sum / max(all, 0.0001));
}`
const downShader = `
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 e;
uniform float least;
void main() {
  vec3 c = texture2D(image, vUv).rgb * 4.0;
  c += texture2D(image, vUv + e).rgb + texture2D(image, vUv - e).rgb;
  c += texture2D(image, vUv + vec2(e.x, -e.y)).rgb + texture2D(image, vUv - vec2(e.x, -e.y)).rgb;
  c = min(c / 8.0, vec3(30.0));
  float light = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * (least > 0.0 ? smoothstep(least, least * 2.2, light) : 1.0), 1.0);
}`
const upShader = `
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 e;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    c += texture2D(image, vUv + vec2(cos(a), sin(a)) * e * 1.6).rgb;
  }
  gl_FragColor = vec4(c / 8.0, 1.0);
}`
const lastShader = `
varying vec2 vUv;
uniform sampler2D image, shade, glow;
uniform float ao, bloom, contrast, color, vignette, time;
uniform vec2 size;
uniform vec3 tint;
#include <tonemapping_pars_fragment>
void main() {
  vec4 all = texture2D(image, vUv);
  vec3 c = all.rgb;
  if (ao > 0.0) {
    // Light that comes from a surface itself is not dimmed.
    float light = max(c.r, max(c.g, c.b));
    c *= mix(mix(vec3(1.0), pow(vec3(texture2D(shade, vUv).r), 1.0 - tint), ao), vec3(1.0), smoothstep(1.2, 3.0, light));
  }
  if (bloom > 0.0) { vec3 g = texture2D(glow, vUv).rgb * bloom; c += g; all.a = max(all.a, min(1.0, max(g.r, max(g.g, g.b)))); }
  vec2 off = (vUv - 0.5) * vec2(min(1.0, size.x / size.y), min(1.0, size.y / size.x));
  c *= 1.0 - vignette * smoothstep(0.12, 0.75, length(off) * 1.2);
  c = TONE(c);
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, color);
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  // A trace of noise, so that soft gradients show no steps.
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy + time, vec2(0.06711056, 0.00583715)))) - 0.5) / 200.0;
  gl_FragColor = vec4(c, all.a);
}`
/** Softens the steps that are left on slanted edges. For screens with large pixels. */
const edgeShader = `
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 e;
float light(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec4 mid = texture2D(image, vUv);
  float m = light(mid.rgb);
  float a = light(texture2D(image, vUv + vec2(-1.0, -1.0) * e).rgb), b = light(texture2D(image, vUv + vec2(1.0, -1.0) * e).rgb);
  float c = light(texture2D(image, vUv + vec2(-1.0, 1.0) * e).rgb), d = light(texture2D(image, vUv + vec2(1.0, 1.0) * e).rgb);
  float low = min(m, min(min(a, b), min(c, d))), high = max(m, max(max(a, b), max(c, d)));
  if (high - low < max(0.04, high * 0.1)) { gl_FragColor = mid; return; }
  vec2 dir = vec2((c + d) - (a + b), (a + c) - (b + d));
  float less = max((a + b + c + d) * 0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + less), -8.0, 8.0) * e;
  vec4 near = 0.5 * (texture2D(image, vUv - dir / 6.0) + texture2D(image, vUv + dir / 6.0));
  vec4 wide = near * 0.5 + 0.25 * (texture2D(image, vUv - dir * 0.5) + texture2D(image, vUv + dir * 0.5));
  float w = light(wide.rgb);
  gl_FragColor = w < low || w > high ? near : wide;
}`
const tones = { neutral: 'NeutralToneMapping', agx: 'AgXToneMapping', aces: 'ACESFilmicToneMapping' }

export class Effects {
  /** @param {THREE.WebGLRenderer} renderer */
  constructor(renderer, look, samples = 4) {
    Object.assign(this, { renderer, look, on: { ao: true, bloom: true } })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    this.quad.frustumCulled = false
    this.eye = new THREE.Camera()
    const half = (more) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...more })
    this.main = half({ samples, depthTexture: new THREE.DepthTexture(1, 1) })
    this.shade = [half({ depthBuffer: false }), half({ depthBuffer: false })]
    this.glow = Array.from({ length: 5 }, () => half({ depthBuffer: false }))
    this.flat = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
    const pass = (fragmentShader, uniforms, more) =>
      new THREE.ShaderMaterial({
        vertexShader: screen,
        fragmentShader,
        uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
        depthTest: false,
        depthWrite: false,
        ...more,
      })
    const v = () => new THREE.Vector2(),
      m = () => new THREE.Matrix4()
    this.ao = pass(aoShader, { depth: null, lens: m(), back: m(), size: v(), radius: 1, strength: 1 })
    this.blur = pass(blurShader, { image: null, depth: null, dir: v(), range: v() })
    this.down = pass(downShader, { image: null, e: v(), least: 0 })
    this.up = pass(upShader, { image: null, e: v() }, { blending: THREE.AdditiveBlending })
    this.edge = pass(edgeShader, { image: null, e: v() }, { blending: THREE.NoBlending })
    this.last = pass(
      lastShader.replace('TONE', tones[look.tone] ?? tones.neutral),
      {
        image: null,
        shade: null,
        glow: null,
        ao: 0,
        bloom: 0,
        contrast: 0,
        color: 1,
        vignette: 0,
        time: 0,
        size: v(),
        tint: new THREE.Color(),
        toneMappingExposure: 1,
      },
      { blending: THREE.NoBlending },
    )
  }
  resize(w, h, ratio = 1) {
    this.main.setSize(w, h)
    this.edges = ratio < 1.5
    this.flat.setSize(this.edges ? w : 1, this.edges ? h : 1)
    for (const x of this.shade) x.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    this.glow.forEach((x, i) => x.setSize(Math.ceil(w / 2 ** (i + 1)), Math.ceil(h / 2 ** (i + 1))))
  }
  draw(material, target, values) {
    for (const k in values) {
      const u = material.uniforms[k]
      if (Array.isArray(values[k])) u.value.set(...values[k])
      else if (u.value?.isMatrix4) u.value.copy(values[k])
      else u.value = values[k]
    }
    this.quad.material = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.quad, this.eye)
  }
  render(scene, camera, time) {
    const { renderer, look, main, shade, glow, on } = this
    renderer.setRenderTarget(main)
    renderer.render(scene, camera)
    const auto = renderer.autoClear,
      depth = main.depthTexture
    renderer.autoClear = false
    const ao = on.ao ? (look.ao ?? 0) : 0,
      bloom = on.bloom ? (look.bloom ?? 0) : 0
    if (ao) {
      const size = [shade[0].width, shade[0].height],
        range = [camera.near, camera.far]
      const back = camera.projectionMatrixInverse
      this.draw(this.ao, shade[0], {
        depth,
        back,
        size,
        lens: camera.projectionMatrix,
        radius: look.aoRadius ?? 0.4,
        strength: look.aoStrength ?? 1,
      })
      this.draw(this.blur, shade[1], { image: shade[0].texture, depth, range, dir: [1 / size[0], 0] })
      this.draw(this.blur, shade[0], { image: shade[1].texture, depth, range, dir: [0, 1 / size[1]] })
    }
    if (bloom) {
      let from = main
      for (const [i, to] of glow.entries()) {
        const e = [0.75 / from.width, 0.75 / from.height]
        this.draw(this.down, to, { image: from.texture, e, least: i ? 0 : (look.bloomFrom ?? 1) })
        from = to
      }
      for (let i = glow.length - 1; i > 0; i--) {
        const e = [1 / glow[i].width, 1 / glow[i].height]
        this.draw(this.up, glow[i - 1], { image: glow[i].texture, e })
      }
    }
    this.draw(this.last, this.edges ? this.flat : null, {
      image: main.texture,
      shade: shade[0].texture,
      glow: glow[0].texture,
      ao,
      bloom: bloom * 0.3,
      contrast: look.contrast ?? 0,
      color: look.color ?? 1,
      vignette: look.vignette ?? 0,
      time: (time * 60) % 64,
      size: [main.width, main.height],
      tint: look.aoTint ?? this.last.uniforms.tint.value,
      toneMappingExposure: look.exposure ?? 1,
    })
    if (this.edges)
      this.draw(this.edge, null, { image: this.flat.texture, e: [1 / main.width, 1 / main.height] })
    renderer.autoClear = auto
  }
}
