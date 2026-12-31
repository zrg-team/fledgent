/** Everything that runs on the graphics card. */
Fl.shaders = (() => {
  // What all programs know about the current picture. engine/render.js fills it in the same order.
  const frame = `
layout(std140) uniform Frame {
  mat4 uView;        // world to screen
  mat4 uBack;        // screen to world
  mat4 uShade;       // world to the picture of the shadows
  vec4 uEye;         // w: seconds
  vec4 uSun;         // direction to the sun, w: how bright the lamps are
  vec4 uSunColor;    // w: stars
  vec4 uTop;         // sky above, w: how far the horizon moves with the camera
  vec4 uMiddle;      // w: size of the sun
  vec4 uLow;         // horizon, w: haze for each unit
  vec4 uDeep;        // below the horizon, w: where the haze begins
  vec4 uAbove;       // light from above, w: shade of the clouds
  vec4 uBelow;       // light from below, w: size of a shadow pixel
  vec4 uVolume;      // corner of the volume with the light, w: size of a cell
  vec4 uVolumeSize;
  vec4 uPoint[4];    // lights that move, w: how far they reach
  vec4 uPointColor[4];
  vec4 uWave;        // where order spreads from, x and z. z: how far it has come, w: how thick the fog around it is
  vec4 uLead;        // where the visitor is, x and z. z: how far one sees from there, w: how well
  vec4 uRing;        // how bright the edge of the wave is, and the circle around the visitor
  vec4 uRoof;        // the new color of the roofs, below 0 their own one. w: how far it has come, 0 is not at all
  vec4 uRoofWas;     // the color before, w: 0 is their own one
};
/** 1 where everything has its place already. */
float ordered(vec2 at) { return 1. - smoothstep(uWave.z - 1.5, uWave.z + .5, length(at - uWave.xy)); }
/** 0 in the fog, 1 where somebody knows what to do: behind the wave, and around the visitor, but not far below. */
float clear(vec3 at) {
  float near = uLead.w * (1. - smoothstep(uLead.z * .7, uLead.z, length(at.xz - uLead.xy))) * smoothstep(-3.4, -.9, at.y);
  return max(1. - uWave.w, max(ordered(at.xz) * smoothstep(-26., -14., at.y), near));
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 turned(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`
  // Several samples become one pixel. A very bright one would win over all others there and leave steps at the edges,
  // so until then light is kept between 0 and 1, and as a root so that ten bits are enough.
  const keep = `
vec3 kept(vec3 c) { c = max(c, 0.); return sqrt(c / (1. + max(c.r, max(c.g, c.b)))); }
`

  const sky = `
/** The horizon follows the camera a little, so there is always a sky behind the village. */
vec3 sky(vec3 d) {
  float e = d.y + uTop.w;
  vec3 c = mix(uLow.rgb, uMiddle.rgb, smoothstep(-.03, .15, e));
  c = mix(c, uTop.rgb, smoothstep(.08, .4, e));
  c = mix(c, uDeep.rgb, smoothstep(.02, -.42, e));
  float s = max(dot(normalize(vec3(d.x, e, d.z)), normalize(vec3(uSun.x, max(uSun.y * .6, .06), uSun.z))), 0.);
  return c + uSunColor.rgb * (pow(s, 5.) * .07 + pow(s, 48.) * .16) * uMiddle.w;
}
`

  const light = `
uniform sampler2DShadow uShadow;
uniform sampler3D uLight, uMess;     // the light when everything has its place, and before
const vec2 around[12] = vec2[](
  vec2(-.326, -.406), vec2(-.840, -.074), vec2(-.696, .457), vec2(-.203, .621),
  vec2(.962, -.195), vec2(.473, -.480), vec2(.519, .767), vec2(.185, -.893),
  vec2(.507, .064), vec2(.896, .412), vec2(-.322, -.933), vec2(-.792, -.598));
float sunlight(vec3 at, vec3 n) {
  float wide = clamp(.12 / uBelow.w, 1.9, 5.);
  vec3 p = (uShade * vec4(at + n * uBelow.w * (.6 + wide * .6), 1.)).xyz;
  if (any(lessThan(p, vec3(.002))) || any(greaterThan(p, vec3(.998)))) return 1.;
  vec2 r = wide / vec2(textureSize(uShadow, 0));
  float s = 0.;
  for (int i = 0; i < 12; i++) s += texture(uShadow, vec3(p.xy + around[i] * r, p.z - .0007));
  return s / 12.;
}
vec3 haze(vec3 c, vec3 at) {
  vec3 d = at - uEye.xyz;
  float far = length(d);
  float f = 1. - exp(-max(far - uDeep.w, 0.) * uLow.w);
  f = max(f, smoothstep(-5., -44., at.y) * .82);
  return mix(c, sky(d / far), f);
}
/** The sun with its shadows, the sky as far as it can be seen from here, lamps, and a little shine. */
vec3 lit(vec3 at, vec3 n, vec3 side, vec3 base, float shine, vec3 glow) {
  vec3 v = normalize(uEye.xyz - at);
  float d = max(dot(n, uSun.xyz), 0.);
  float s = d > 0. ? sunlight(at, side) : 0.;
  vec2 c = at.xz * .035 + uEye.w * vec2(.012, .007);
  s *= mix(1., smoothstep(.3, .62, noise(c) * .65 + noise(c * 2.7) * .35), uAbove.w);
  vec3 uvw = (at + side * uVolume.w * .85 - uVolume.xyz) / uVolumeSize.xyz;
  vec3 inside = smoothstep(vec3(0.), vec3(.04), uvw) * smoothstep(vec3(1.), vec3(.96), uvw);
  float in3 = inside.x * inside.y * inside.z;
  vec4 around3 = texture(uLight, clamp(uvw, 0., 1.));
  if (uWave.w > 0.) around3 = mix(texture(uMess, clamp(uvw, 0., 1.)), around3, ordered(at.xz));
  float open = mix(1., around3.a, in3);
  vec3 lamps = around3.rgb * around3.rgb * 5. * uSun.w * in3;
  vec3 soft = mix(uBelow.rgb, uAbove.rgb, n.y * .5 + .5) * open;
  // Light that the ground throws back.
  soft += uSunColor.rgb * open * .055 * (1.2 - n.y);
  vec3 sum = soft + uSunColor.rgb * d * s + lamps;
  float gleam = pow(max(dot(n, normalize(v + uSun.xyz)), 0.), 36.) * s;
  vec3 more = uSunColor.rgb * gleam * .35;
  for (int i = 0; i < 4; i++) {
    if (uPoint[i].w <= 0.) continue;
    vec3 to = uPoint[i].xyz - at;
    float r = length(to), k = max(1. - r / uPoint[i].w, 0.);
    sum += uPointColor[i].rgb * k * k * (.35 + .65 * max(dot(n, to / r), 0.));
  }
  float rim = pow(1. - max(dot(n, v), 0.), 4.);
  more += soft * rim * .5;
  return haze(base * sum + more * shine + glow, at);
}
`

  /** Boxes are most of the world. Only the three sides that the camera can see are drawn. */
  const boxVertex = `
${frame}
layout(location = 0) in vec4 aAt;    // middle, w: when it comes
layout(location = 1) in vec4 aHalf;  // half of its size, w: group
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aKind;  // glow, pattern, shine, wind
layout(location = 4) in vec4 aTurn;
layout(location = 5) in vec4 aFrom;  // where it comes from, w: how long it needs
layout(std140) uniform Groups { vec4 uGroup[288]; };
uniform vec4 uClock;                 // x: time of this batch, y: height of the flight, z: turns, w: 1 it leaves, 2 it waits
#ifndef DEPTH
out vec3 vAt, vIn, vHome;
flat out vec3 vHalf;
flat out vec4 vColor, vKind, vTurn, vSide;
#endif
vec4 joined(vec4 a, vec4 b) {
  return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  vec3 at = aAt.xyz, h = aHalf.xyz;
  vec4 q = aTurn;
  float flash = 0., t = uClock.x - aAt.w;
  if (uClock.w > .5 && uClock.w < 1.5) {
    // An old brick stays until the new one is there.
    float gone = clamp((t - aFrom.w * .4) * 9., 0., 1.);
    if (gone >= 1.) return;
    h *= 1. - gone;
  } else if (uClock.w > 1.5) {
    // Before there is a project, everything lies around somewhere. Its time is how far the wave has come. What needs
    // less than nothing is not there yet, and grows.
    float p = aFrom.w == 0. ? 1. : clamp(t / abs(aFrom.w), 0., 1.);
    if (aFrom.w < 0.) {
      if (p <= 0.) return;
      float u = p - 1., e = 1. + 2.4 * u * u * u + 1.4 * u * u;
      at = mix(aFrom.xyz, at, e);
      h *= e;
    } else if (p < 1.) {
      float e = p * p * (3. - 2. * p), far = length(aAt.xz - aFrom.xz);
      at = mix(aFrom.xyz, at, e);
      at.y += (uClock.y + far * .11) * 4. * p * (1. - p);
      if (far > .1) {
        float a = (hash(aAt.xz + aAt.y) - .5) * 5.;
        q = joined(vec4(0., sin(a * (1. - e)), 0., cos(a * (1. - e))), q);
      }
    }
    if (aFrom.w != 0. && p >= 1.) flash = exp((abs(aFrom.w) - t) * .55) * .34;
  } else if (aFrom.w > 0.) {
    if (t <= 0.) return;
    float p = clamp(t / aFrom.w, 0., 1.);
    if (p < 1.) {
      float e = p * p * (3. - 2. * p);
      at = mix(aFrom.xyz, at, e);
      at.y += uClock.y * 4. * p * (1. - p);
      h = mix(min(h, vec3(.17)), h, smoothstep(.5, 1., p)) * smoothstep(0., .12, p);
      vec2 r = vec2(hash(aAt.xz), hash(aAt.yz + 7.)) - .5;
      float a = (1. - e) * uClock.z * 3.;
      q = joined(vec4(normalize(vec3(r.x, .4, r.y)) * sin(a), cos(a)), q);
    } else {
      float land = t - aFrom.w;
      flash = exp(-land * 6.) * .5 * step(.001, uClock.z);
      h *= 1. + .22 * exp(-land * 9.) * sin(land * 26. + 1.2) * step(.001, uClock.z);
    }
  }
  at.xz += aKind.w * .16 * vec2(sin(uEye.w * 1.3 + at.x * .7 + at.y), cos(uEye.w * 1.1 + at.z * .8 + at.y));
  int g = int(aHalf.w + .5) * 3;
  vec4 move = uGroup[g], roll = uGroup[g + 1], pivot = uGroup[g + 2];
  if (move.w <= 0.) return;
  at = pivot.xyz + move.xyz + turned(roll, (at - pivot.xyz) * move.w);
  h *= move.w;
  q = joined(roll, q);

#ifdef DEPTH
  vec3 toward = turned(vec4(-q.xyz, q.w), uSun.xyz);
#else
  vec3 toward = turned(vec4(-q.xyz, q.w), uEye.xyz - at);
#endif
  int axis = gl_VertexID / 6, i = gl_VertexID % 6;
  vec2 c = vec2(i == 1 || i == 2 || i == 4 ? 1. : -1., i == 2 || i == 4 || i == 5 ? 1. : -1.);
  vec3 n = vec3(0.), p;
  if (axis == 0) { n.x = toward.x < 0. ? -1. : 1.; p = vec3(n.x, c); }
  else if (axis == 1) { n.y = toward.y < 0. ? -1. : 1.; p = vec3(c.y, n.y, c.x); }
  else { n.z = toward.z < 0. ? -1. : 1.; p = vec3(c, n.z); }
  vec3 inside = p * h;
  vec3 world = at + turned(q, inside);
#ifdef DEPTH
  gl_Position = uShade * vec4(world, 1.);
  gl_Position.xyz = gl_Position.xyz * 2. - 1.;
#else
  gl_Position = uView * vec4(world, 1.);
  vAt = world;
  vIn = inside;
  vHome = aAt.xyz + inside;
  vHalf = h;
  vColor = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a * 255.);
  vKind = aKind;
  // Windows and lamps with more than half of the scale glow only when it is dark.
  vKind.x = (aKind.x > .5 ? (aKind.x - .5) * 2. * (.12 + 1.5 * uSun.w) * mix(1., ordered(at.xz), uWave.w) : aKind.x * 2.) * pivot.w;
  vTurn = q;
  vSide = vec4(n, flash);
#endif
}
`

  const boxFragment = `
${frame}
${keep}
${sky}
${light}
in vec3 vAt, vIn, vHome;
flat in vec3 vHalf;
flat in vec4 vColor, vKind, vTurn, vSide;
out vec4 color;
void main() {
  vec3 n = vSide.xyz, edge = vHalf - abs(vIn), base = vColor.rgb, m = n;
  float unit = length(fwidth(vIn)) * .7;                       // how much of the world one pixel shows
  int kind = int(vKind.y * 255. + .5);
  vec2 uv = abs(n.y) > .5 ? vHome.xz : abs(n.x) > .5 ? vHome.zy : vHome.xy;
  float near = clamp(1.55 - unit * 13., 0., 1.);
  float shine = vKind.z;
  vec3 glow = vec3(0.);

  if (kind == 9) {
    // Water: slow blocks of light, foam at the shore, and the sky in it.
    vec2 cell = floor(vHome.xz * 8.) / 8.;
    float t = uEye.w;
    float a = noise(cell * 1.3 + vec2(t * .32, t * .21)), b = noise(cell * 2.9 - vec2(t * .27, -t * .36));
    float wave = a * .6 + b * .4;
    base = mix(base * .82, base * 1.16, smoothstep(.25, .8, wave));
    float line = smoothstep(.045, .0, abs(wave - .52));
    base += line * vec3(.10, .17, .17);
    float foam = smoothstep(.62, .95, vKind.z + (b - .5) * .7 + sin(t * .9 + cell.x * 1.7 + cell.y) * .07);
    m = normalize(vec3((a - .5) * .5, 1., (b - .5) * .5));
    vec3 v = normalize(uEye.xyz - vAt), r = reflect(-v, m);
    float f = .06 + .74 * pow(1. - max(dot(v, m), 0.), 3.);
    vec3 c = lit(vAt, vec3(0, 1, 0), vec3(0, 1, 0), mix(base, vec3(.86, .97, .95), foam * .75), 0., vec3(0.));
    r.y = abs(r.y);
    vec3 mirror = mix(uTop.rgb, uMiddle.rgb, .5) * .55 + sky(vec3(r.x, r.y * .4 - uTop.w + .06, r.z)) * .45;
    float glint = pow(max(dot(r, uSun.xyz), 0.), 90.) * step(.5, b) * sunlight(vAt, vec3(0, 1, 0));
    c = mix(c, haze(mirror, vAt), f * (1. - foam)) + uSunColor.rgb * glint * 1.6;
    color = vec4(kept(c), 1.);
    return;
  }
  if (kind == 10) {
    // A waterfall.
    vec2 cell = floor(vec2(abs(n.x) > .5 ? vHome.z : vHome.x, vHome.y) * vec2(7., 3.5)) / vec2(7., 3.5);
    float t = uEye.w, w = noise(vec2(cell.x * 5., cell.y * .75 + t * 3.1)) * .6 + noise(vec2(cell.x * 11., cell.y * 1.7 + t * 4.7)) * .4;
    base = mix(base, vec3(.88, .98, 1.), smoothstep(.42, .74, w + smoothstep(-9., -20., vHome.y) * .3));
    color = vec4(kept(lit(vAt, normalize(n + vec3(0, .6, 0)), n, base, .5, base * .12)), 1.);
    return;
  }

  if (uWave.w > 0. && (kind == 1 || kind == 4 || kind == 3)) {
    // In the fog nothing grows: trampled soil, dry leaves and dust on the roads.
    float soil = noise(vAt.xz * .33) * .6 + noise(vAt.xz * 1.1 + 7.) * .4;
    vec3 dry = kind == 1 ? mix(vec3(.13, .078, .045), vec3(.27, .19, .10), soil) : kind == 4 ? mix(base, vec3(.23, .15, .07), .8) : base * .74;
    base = mix(base, dry, uWave.w * (1. - clear(vAt)));
  }
  if (kind == 1) {
    // Grass on top, with an edge that hangs over the soil.
    float h = hash(floor(uv * 7.));
    if (n.y > .5) base *= 1. + near * (h > .86 ? .08 : h < .14 ? -.06 : 0.);
    else {
      float drop = .13 + .17 * hash(vec2(floor(uv.x * 6.), 3.));
      float soil = step(drop, vHalf.y - vIn.y);
      float layer = hash(floor(uv * vec2(4., 6.)));
      base = mix(base * .9, vec3(.215, .108, .055) * (.92 + .16 * layer), soil);
    }
  } else if (kind == 2) {
    // Planks along the longer side.
    vec2 s = vHalf.x > vHalf.z || abs(n.z) > .5 ? uv.yx : uv;
    float row = floor(s.x * 3.6), gap = abs(fract(s.x * 3.6) - .5);
    base *= 1. + near * ((hash(vec2(row, 4.)) - .5) * .13 - smoothstep(.42, .5, gap) * .2);
  } else if (kind == 3) {
    // Stone in rows.
    vec2 s = uv * vec2(1.9, 3.4);
    s.x += .5 * mod(floor(s.y), 2.);
    vec2 g = abs(fract(s) - .5);
    base *= 1. + near * ((hash(floor(s)) - .5) * .1 - max(smoothstep(.43, .5, g.x), smoothstep(.4, .5, g.y)) * .13);
  } else if (kind == 4) {
    // Leaves.
    float h = hash(floor(uv * 6.) + floor(vHome.y * 2.));
    base *= 1. + near * ((h - .5) * .09 + step(.94, h) * .12);
  } else if (kind == 5) {
    // Roof tiles. The visitor may want another color, and it runs over the island as well.
    float l = .45 + dot(base, vec3(.4, .5, .3)) * 2.2, d = length(vAt.xz - uWave.xy) - uRoof.w;
    vec3 was = mix(base, uRoofWas.rgb * l, uRoofWas.w), next = uRoof.r < 0. ? base : uRoof.rgb * l;
    base = mix(next, was, uRoof.w > 0. ? smoothstep(-1.4, 0., d) : 1.);
    if (uRoof.w > 0.) glow += vec3(.7, 1., .5) * exp(-d * d * .7) * .9;
    vec2 s = uv * vec2(2.7, 3.);
    s.x += .5 * mod(floor(s.y), 2.);
    base *= 1. + near * ((hash(floor(s)) - .5) * .1 - smoothstep(.36, .5, abs(fract(s.x) - .5)) * .1);
  } else if (kind == 6) {
    // Rock.
    float h = hash(floor(uv * vec2(2.1, 2.7))), f = hash(floor(uv * 6.));
    base *= 1. + (h - .5) * .16 + near * (f - .5) * .06;
  } else if (kind == 7) {
    // Snow.
    base *= 1. + near * step(.97, hash(floor(uv * 8.))) * .25;
  } else if (kind == 8) {
    // A screen: lines that run over it.
    float row = floor(uv.y * 8.);
    glow = base * (.55 + .45 * step(.4, noise(vec2(uv.x * 3. + uEye.w * (hash(vec2(row, 1.)) + .4) * 3., row * 7.)))) * .8;
  }
  // A little lighter at the top of each side, as if the light came around the corner.
  if (kind < 12 && abs(n.y) < .5) base *= 1. + .07 * vIn.y / max(vHalf.y, .2);

  // Round edges, as long as they are wider than a pixel.
  float w = min(.09, .34 * min(vHalf.x, min(vHalf.y, vHalf.z)));
  int seam = int(vColor.a + .5);
  if ((seam & (vIn.x < 0. ? 1 : 2)) != 0) edge.x = 9.;
  if ((seam & (vIn.z < 0. ? 4 : 8)) != 0) edge.z = 9.;
  vec3 k = clamp(1. - edge / w, 0., 1.) * (1. - abs(n)) * sign(vIn);
  float round_ = clamp(w / unit - .3, 0., 1.);
  m = normalize(n + k * k * sign(k) * .95 * round_);
  base *= 1. + .13 * max(max(abs(k.x), abs(k.y)), abs(k.z)) * round_;
  n = turned(vTurn, n);
  m = turned(vTurn, m);
  glow += base * vKind.x * 3.2 + (base * 1.4 + .25) * vSide.w;
  color = vec4(kept(lit(vAt, m, n, base, shine, glow)), 1.);
}
`

  /**
   * Bits: flat figures that always look at the camera, like figures of paper on a stage. When they turn around one
   * sees their edge for a moment. Seen from above they lean back, so that nobody becomes a line.
   */
  const spriteVertex = `
${frame}
#ifndef DEPTH
${sky}
${light}
#endif
layout(location = 0) in vec4 aAt;    // where the feet are, w: size of one pixel
layout(location = 1) in vec4 aLook;  // pose, turn of the paper, squeeze, lean
layout(location = 2) in vec4 aMore;  // jump, glow
uniform vec4 uFace;                  // to the right: x and z, w: how much longer it gets
uniform vec3 uUp;
out vec2 vTexel;
#ifndef DEPTH
out vec3 vLight, vRim;
out vec4 vHaze;
flat out vec3 vWay;
#endif
void main() {
  int i = gl_VertexID;
  vec2 c = vec2(i == 1 || i == 2 || i == 4 ? 1. : 0., i == 2 || i == 4 || i == 5 ? 1. : 0.);
  float cell = floor(aLook.x + .5);
  vTexel = (vec2(mod(cell, 64.), floor(cell / 64.)) + vec2(c.x, 1. - c.y)) * 32.;
  vec2 p = vec2((c.x - .5) * 32. * aLook.y * (2. - aLook.z), (c.y * 32. - 1.) * aLook.z);
  float s = sin(aLook.w), k = cos(aLook.w);
  p = vec2(k * p.x + s * p.y, k * p.y - s * p.x) * aAt.w;
  vec3 right = vec3(uFace.x, 0., uFace.y), feet = aAt.xyz + vec3(0., aMore.x, 0.);
  vec3 world = feet + right * p.x + uUp * p.y * uFace.w;
#ifdef DEPTH
  gl_Position = uShade * vec4(world, 1.);
  gl_Position.xyz = gl_Position.xyz * 2. - 1.;
#else
  gl_Position = uView * vec4(world, 1.);
  // One light for the whole figure, a little darker at the feet.
  vec3 at = feet + vec3(0., aAt.w * (c.y > .5 ? 17. : 5.), 0.);
  vec3 v = uEye.xyz - at;
  float sun = sunlight(at + uSun.xyz * .3, vec3(0.));
  vec2 q = at.xz * .035 + uEye.w * vec2(.012, .007);
  sun *= mix(1., smoothstep(.3, .62, noise(q) * .65 + noise(q * 2.7) * .35), uAbove.w);
  vec3 uvw = (at + vec3(0., uVolume.w * .4, 0.) - uVolume.xyz) / uVolumeSize.xyz;
  vec3 in3 = smoothstep(vec3(0.), vec3(.04), uvw) * smoothstep(vec3(1.), vec3(.96), uvw);
  float inside = in3.x * in3.y * in3.z;
  vec4 around3 = textureLod(uLight, clamp(uvw, 0., 1.), 0.);
  if (uWave.w > 0.) around3 = mix(textureLod(uMess, clamp(uvw, 0., 1.), 0.), around3, ordered(at.xz));
  float open = mix(1., around3.a, inside);
  float facing = dot(normalize(v.xz + .0001), normalize(uSun.xz + .0001));
  vec3 sum = mix(uBelow.rgb, uAbove.rgb, .8) * (.3 + .85 * open)
    + uSunColor.rgb * sun * (.62 + .26 * facing)
    + around3.rgb * around3.rgb * 5. * uSun.w * inside * 1.1;
  for (int j = 0; j < 4; j++) {
    if (uPoint[j].w <= 0.) continue;
    float near = max(1. - length(uPoint[j].xyz - at) / uPoint[j].w, 0.);
    sum += uPointColor[j].rgb * near * near * .85;
  }
  vLight = sum * (c.y > .5 ? 1.04 : .8);
  // The edge that looks at the sun gets a line of light, more of it when the sun is behind.
  vec2 way = vec2(dot(uSun.xyz, right), dot(uSun.xyz, uUp));
  way /= max(length(way), .001);
  vWay = vec3(way.x * (aLook.y < 0. ? -1. : 1.), -way.y, aMore.y);
  vRim = uSunColor.rgb * sun * (.15 - .1 * facing) + uAbove.rgb * .05;
  float far = length(v), f = 1. - exp(-max(far - uDeep.w, 0.) * uLow.w);
  vHaze = vec4(sky(-v / far), max(f, smoothstep(-5., -44., at.y) * .82));
#endif
}
`
  /** Pixels stay sharp from close by, and get soft when they are smaller than the ones of the screen. */
  const spriteFragment = `
${keep}
uniform sampler2D uSheet;
in vec2 vTexel;
in vec3 vLight, vRim;
in vec4 vHaze;
flat in vec3 vWay;
out vec4 color;
void main() {
  vec2 size = vec2(textureSize(uSheet, 0)), d = fwidth(vTexel), seam = floor(vTexel + .5);
  vec2 q = seam + clamp((vTexel - seam) / max(d, vec2(.0001)), -.5, .5), dx = dFdx(vTexel) / size, dy = dFdy(vTexel) / size;
  vec4 t = textureGrad(uSheet, q / size, dx, dy);
  if (t.a < .05) discard;
  vec3 base = pow(t.rgb / t.a, vec3(2.2));
  float unit = max(d.x, d.y), near = clamp(1.7 - unit, 0., 1.);
  float edge = (1. - textureGrad(uSheet, (q + vWay.xy) / size, dx, dy).a) * near;
  float dark = (1. - textureGrad(uSheet, (q - vWay.xy) / size, dx, dy).a) * near;
  vec3 c = base * vLight * (1. - dark * .16) + (base * .8 + .06) * vRim * edge + base * vWay.z;
  color = vec4(kept(mix(c, vHaze.rgb, vHaze.a)), smoothstep(.2, .8, t.a));
}
`
  const spriteShade = `
uniform sampler2D uSheet;
in vec2 vTexel;
void main() { if (texture(uSheet, vTexel / vec2(textureSize(uSheet, 0))).a < .5) discard; }
`

  /** The sea of clouds below the village: columns that grow and sink with the wind. */
  const cloudVertex = `
${frame}
${sky}
uniform vec4 uCloud;                 // x: height, y: size of a column, z: columns in a row, w: how much
uniform vec4 uCloudAt;               // middle
uniform vec3 uCloudLit, uCloudDark;
out vec3 vColor;
float puff(vec2 c) {
  vec2 p = c * .034 + uEye.w * vec2(.010, .004);
  float n = noise(p) * .56 + noise(p * 2.3 + 5.) * .29 + noise(p * 5.1 + 11.) * .15;
  return smoothstep(.34, .84, n);
}
void main() {
  int row = int(uCloud.z);
  vec2 cell = vec2(gl_InstanceID % row, gl_InstanceID / row) - .5 * uCloud.z + floor(uCloudAt.xz / uCloud.y);
  vec2 at = cell * uCloud.y;
  float n = puff(at), h = floor(n * 15. * uCloud.w / .9) * .9;
  float slope = n - puff(at + normalize(uSun.xz + .001) * 5.);
  vec3 toward = uEye.xyz - vec3(at.x, uCloud.x + h, at.y);
  int axis = gl_VertexID / 6, i = gl_VertexID % 6;
  vec2 c = vec2(i == 1 || i == 2 || i == 4 ? 1. : -1., i == 2 || i == 4 || i == 5 ? 1. : -1.);
  vec3 p, s = vec3(0.);
  if (axis == 0) { s.x = sign(toward.x); p = vec3(s.x, c); }
  else if (axis == 1) { s.y = 1.; p = vec3(c.y, 1., c.x); }
  else { s.z = sign(toward.z); p = vec3(c, s.z); }
  vec3 world = vec3(at.x + p.x * uCloud.y * .5, p.y > 0. ? uCloud.x + h : uCloud.x - 14., at.y + p.z * uCloud.y * .5);
  gl_Position = uView * vec4(world, 1.);
  float bright = clamp(n * .85 + slope * 2.4 + .12, 0., 1.) * (axis == 1 ? 1. : .55 + .4 * max(dot(s, uSun.xyz), 0.));
  vec3 base = mix(uCloudDark, uCloudLit, bright);
  if (p.y < 0.) base = uCloudDark * .8;
  vec3 d = world - uEye.xyz;
  float far = length(d), f = 1. - exp(-max(far - uDeep.w - uCloudAt.w, 0.) * uLow.w * 1.5);
  vColor = mix(base, sky(d / far), clamp(max(f, 1. - smoothstep(.02, .2, n)), 0., 1.));
}
`
  const cloudFragment = `
${keep}
in vec3 vColor;
out vec4 color;
void main() { color = vec4(kept(vColor), 1.); }
`

  const cover = `
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1., .99999, 1.);
}
`
  const skyFragment = `
${frame}
${keep}
${sky}
in vec2 uv;
out vec4 color;
void main() {
  vec4 a = uBack * vec4(uv * 2. - 1., 1., 1.);
  vec3 d = normalize(a.xyz / a.w - uEye.xyz);
  vec3 c = sky(d);
  float e = d.y + uTop.w;
  // Stars in small squares, as everything here.
  if (uSunColor.w > 0.) {
    vec2 s = vec2(atan(d.x, -d.z), e) * 95.;
    vec2 cell = floor(s), in_ = abs(fract(s) - .5);
    float h = hash(cell + 40.), size = .06 + .12 * hash(cell + 3.);
    float star = step(.955, h) * step(max(in_.x, in_.y), size) * (.6 + .4 * sin(uEye.w * (1. + h * 3.) + h * 60.));
    c += star * uSunColor.w * smoothstep(-.02, .22, e) * vec3(.9, .95, 1.1);
  }
  color = vec4(kept(c), 1.);
}
`

  const depthTools = `
uniform sampler2D uDepth;
uniform vec4 uLens;      // 1 / scale x, 1 / scale y, near, far
uniform vec2 uShift;
float away(float d) { return 2. * uLens.z * uLens.w / (uLens.w + uLens.z - (2. * d - 1.) * (uLens.w - uLens.z)); }
`
  /** Corners and gaps get darker, because less light reaches them. */
  const aoFragment = `
${depthTools}
uniform float uReach;
in vec2 uv;
out vec4 color;
vec3 spot(vec2 p) {
  float z = away(texture(uDepth, p).r);
  return vec3((p * 2. - 1. - uShift) * uLens.xy * z, -z);
}
void main() {
  vec2 px = 1. / vec2(textureSize(uDepth, 0));
  vec3 p = spot(uv);
  if (-p.z > uLens.w * .8) { color = vec4(1.); return; }
  vec3 r = spot(uv + vec2(px.x, 0)) - p, l = p - spot(uv - vec2(px.x, 0));
  vec3 u = spot(uv + vec2(0, px.y)) - p, d = p - spot(uv - vec2(0, px.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float size = min(uReach / (-p.z * uLens.y) * .5, .12), r2 = uReach * uReach, sum = 0.;
  float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec2 stretch = vec2(px.x / px.y, 1.);
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + .5) / float(TAPS), t = a + k * 6.2832 * 7.;
    vec3 v = spot(uv + vec2(cos(t), sin(t)) * k * size * stretch) - p;
    float vv = dot(v, v), f = max(r2 - vv, 0.);
    sum += f * f * f * max((dot(v, n) - .015 - .0004 * -p.z) / (vv + .01), 0.);
  }
  color = vec4(vec3(max(0., 1. - sum * 5. / (r2 * r2 * r2 * float(TAPS)) * uReach)), 1.);
}
`
  const aoBlur = `
${depthTools}
uniform sampler2D uImage;
in vec2 uv;
out vec4 color;
void main() {
  vec2 px = 1. / vec2(textureSize(uImage, 0));
  float z = away(texture(uDepth, uv).r), sum = 0., all = 0.;
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 o = uv + (vec2(x, y) + .5) * px;
    float w = max(1. - abs(away(texture(uDepth, o).r) - z) * 1.6, .02);
    sum += texture(uImage, o).r * w;
    all += w;
  }
  color = vec4(vec3(sum / all), 1.);
}
`

  /** The fine picture of the world becomes one of the size of the screen, with even edges and its real light. */
  const evenFragment = `
uniform sampler2D uImage;
uniform vec2 uStep;
in vec2 uv;
out vec4 color;
void main() {
  vec3 c = texture(uImage, uv).rgb;
  if (uStep.x > 0.) {
    c = texture(uImage, uv + uStep).rgb + texture(uImage, uv - uStep).rgb;
    c += texture(uImage, uv + uStep * vec2(1, -1)).rgb + texture(uImage, uv + uStep * vec2(-1, 1)).rgb;
    c *= .25;
  }
  c *= c;
  color = vec4(c / max(1. - max(c.r, max(c.g, c.b)), .002), 1.);
}
`
  const downFragment = `
uniform sampler2D uImage;
uniform float uFirst;
in vec2 uv;
out vec4 color;
void main() {
  vec2 p = 1. / vec2(textureSize(uImage, 0));
  vec3 c = texture(uImage, uv).rgb * 4.;
  c += texture(uImage, uv + p * vec2(-1, -1)).rgb + texture(uImage, uv + p * vec2(1, -1)).rgb;
  c += texture(uImage, uv + p * vec2(-1, 1)).rgb + texture(uImage, uv + p * vec2(1, 1)).rgb;
  c /= 8.;
  if (uFirst > 0.) {
    float l = max(c.r, max(c.g, c.b));
    c = min(c, vec3(12.)) * smoothstep(uFirst, uFirst + .9, l);
  }
  color = vec4(c, 1.);
}
`
  const upFragment = `
uniform sampler2D uImage;
uniform float uMuch;
in vec2 uv;
out vec4 color;
void main() {
  vec2 p = 1. / vec2(textureSize(uImage, 0));
  vec3 c = texture(uImage, uv).rgb * 4.;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.);
    c += texture(uImage, uv + p * o).rgb;
    c += texture(uImage, uv + p * (i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1))).rgb * 2.;
  }
  color = vec4(c / 16. * uMuch, 1.);
}
`

  /** Out of focus, the way a lens draws small models. */
  const lensFragment = `
${depthTools}
uniform sampler2D uImage;
uniform vec4 uFocus;     // distance, strength, most, blur of everything
in vec2 uv;
out vec4 color;
float blur(float z) { return clamp(abs(1. - uFocus.x / z) * uFocus.y + uFocus.w, 0., uFocus.z); }
void main() {
  vec2 px = 1. / vec2(textureSize(uImage, 0));
  float z = away(texture(uDepth, uv).r), own = blur(z);
  vec3 c = min(texture(uImage, uv).rgb, 9.);
  float all = 1., r = STEP;
  for (float a = 0.; r < uFocus.z; a += 2.39996323) {
    vec2 o = uv + vec2(cos(a), sin(a)) * px * r;
    float oz = away(texture(uDepth, o).r), size = blur(oz);
    if (oz > z) size = min(size, own * 2.);
    c += mix(c / all, min(texture(uImage, o).rgb, 9.), smoothstep(r - .5, r + .5, size));
    all += 1.;
    r += STEP / r;
  }
  color = vec4(c / all, 1.);
}
`

  /** Rays from the sun: what is bright near it, drawn out away from it. */
  const raysFragment = `
uniform sampler2D uImage;
${depthTools}
uniform vec4 uSource;    // where on the screen, strength
in vec2 uv;
out vec4 color;
void main() {
  vec2 d = (uSource.xy - uv) / 28.;
  vec2 p = uv + d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec3 c = vec3(0.);
  float w = 1.;
  for (int i = 0; i < 28; i++) {
    p += d;
    float free = step(.99999, texture(uDepth, p).r);
    c += texture(uImage, p).rgb * free * w;
    w *= .965;
  }
  color = vec4(c / 28. * uSource.z * smoothstep(1.1, .1, length((uSource.xy - uv) * vec2(1.3, 1.))), 1.);
}
`

  /** Brings all steps together and turns light into colors for the screen. */
  const lastFragment = `
${frame}
${depthTools}
uniform sampler2D uImage, uAo, uBloom, uSoft, uRays;
uniform vec4 uFocus, uGrade, uFade;  // grade: exposure, color, glow, dark corners. fade: color and how much
uniform vec4 uUse;                   // ao, lens, rays
uniform vec4 uVeil, uVeil2;          // how dark: left, right, top, bottom. everywhere, where the top and the bottom end, and the edge of the words
in vec2 uv;
out vec4 color;
vec3 film(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04;
  c -= o;
  float p = max(c.r, max(c.g, c.b));
  if (p < .72) return c;
  float n = 1. - .0784 / (p + .28 - .72);
  c *= n / p;
  return mix(c, vec3(n), 1. - 1. / (.12 * (p - n) + 1.));
}
void main() {
  vec3 c = texture(uImage, uv).rgb;
  if (uUse.x > 0.) c *= mix(1., texture(uAo, uv).r, uUse.x);
  if (uUse.y > 0.) {
    float z = away(texture(uDepth, uv).r);
    float b = clamp(abs(1. - uFocus.x / z) * uFocus.y + uFocus.w, 0., uFocus.z);
    c = mix(c, texture(uSoft, uv).rgb, smoothstep(.35, 1.5, b));
  }
  c += texture(uBloom, uv).rgb * uGrade.z;
  if (uUse.z > 0.) c += texture(uRays, uv).rgb;
  c = film(c * uGrade.x);
  float grey = dot(c, vec3(.2126, .7152, .0722));
  c = max(mix(vec3(grey), c, uGrade.y), 0.);
  c = pow(c, vec3(1. / 2.2));
  if (uWave.w + uRing.x + uRing.y > 0.) {
    // Fog lies over everything that nobody leads. The edge of the wave and the circle around the visitor are drawn on
    // whatever is there: the ground, roofs and hats.
    float d = texture(uDepth, uv).r;
    vec4 a = uBack * vec4(vec3(uv, d) * 2. - 1., 1.);
    vec3 all = a.xyz / a.w;
    vec2 at = all.xz;
    float air = step(.99999, d), k = mix(clear(all), 1. - uWave.w, air);
    float g = dot(c, vec3(.2126, .7152, .0722));
    c = mix(mix(vec3(g), c, .3) * vec3(.7, .73, .92) + vec3(.012, .018, .05), c, k);
    float r = length(at - uWave.xy) - uWave.z;
    float edge = exp(-r * r * .9) + exp(-r * r * .09) * .3 + (r < 0. ? exp(r * .3) * .22 : 0.);
    c += vec3(.62, 1., .3) * edge * uRing.x * (1. - air);
    vec2 to = at - uLead.xy;
    float l = length(to) - uLead.z * .8, dash = smoothstep(.12, .2, abs(fract(atan(to.y, to.x) * 2.546 + uEye.w * .22) - .5));
    c += vec3(.62, 1., .3) * (smoothstep(.17, .05, abs(l)) * dash * .75 + exp(-l * l * 1.6) * .1) * uRing.y * (1. - air) * smoothstep(-3.4, -.9, all.y);
  }
  vec2 q = uv - .5;
  c *= 1. - dot(q, q) * uGrade.w;
  // A little night behind the words, on the side where they are. It is dark enough where they begin.
  float edge = uVeil2.w;
  float veil = max(uVeil.x * max(1. - smoothstep(.08, .64, uv.x), .76 - .76 * smoothstep(edge - .18, edge + .15, uv.x)),
    uVeil.y * max(smoothstep(.36, .92, uv.x), .76 * smoothstep(edge - .2, edge + .09, uv.x)));
  veil = max(veil, max(uVeil.z * smoothstep(uVeil2.y, 1.05, uv.y), uVeil.w * (1. - smoothstep(uVeil2.z - .44, uVeil2.z, uv.y))));
  c = mix(c, vec3(.024, .05, .115), max(veil, uVeil2.x));
  c = mix(c, uFade.rgb, uFade.a);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  color = vec4(c, 1.);
}
`
  const copyFragment = `
uniform sampler2D uImage;
in vec2 uv;
out vec4 color;
void main() { color = texture(uImage, uv); }
`
  const none = 'void main() {}'

  /** Small plates with a sign, always turned to the camera: who works here with which client. */
  const plateVertex = `
${frame}
layout(location = 0) in vec4 aAt;    // w: size
layout(location = 1) in vec4 aPlate; // sign, see through, turn
out vec2 vUv;
flat out vec4 vPlate;
void main() {
  int i = gl_VertexID;
  vec2 c = vec2(i == 1 || i == 2 || i == 4 ? 1. : -1., i == 2 || i == 4 || i == 5 ? 1. : -1.);
  vec4 p = uView * vec4(aAt.xyz, 1.);
  vec2 right = vec2(uView[0][0], uView[1][0]), up = vec2(uView[0][1], uView[1][1]);
  float sx = length(vec3(uView[0][0], uView[1][0], uView[2][0])), sy = length(vec3(uView[0][1], uView[1][1], uView[2][1]));
  float a = aPlate.z, s = sin(a), k = cos(a);
  vec2 o = vec2(c.x * k, c.y) * aAt.w;
  p.xy += o * vec2(sx, sy);
  p.z -= .6 * p.w / max(p.w, 1.);
  gl_Position = aAt.w > 0. ? p : vec4(2.);
  vUv = c * .5 + .5;
  vPlate = aPlate;
}
`
  const plateFragment = `
${keep}
uniform sampler2D uSigns;
uniform vec2 uGrid;
in vec2 vUv;
flat in vec4 vPlate;
out vec4 color;
void main() {
  float n = floor(vPlate.x + .5);
  vec2 cell = vec2(mod(n, uGrid.x), floor(n / uGrid.x));
  vec4 c = texture(uSigns, (cell + vec2(vUv.x, 1. - vUv.y)) / uGrid);
  if (c.a * vPlate.y < .02) discard;
  color = vec4(kept(pow(c.rgb / max(c.a, .001), vec3(2.2)) * 1.05), c.a * vPlate.y);
}
`

  return {
    boxVertex, boxFragment, spriteVertex, spriteFragment, spriteShade, cloudVertex, cloudFragment, cover, skyFragment, aoFragment,
    aoBlur, evenFragment, downFragment, upFragment, lensFragment, raysFragment, lastFragment, copyFragment, none, plateVertex,
    plateFragment,
  }
})()
