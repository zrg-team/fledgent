/** Everything that runs on the graphics card. */
Fl.shaders = (() => {
  // What all programs know about the current picture. engine/render.js fills it in the same order.
  const frame = `
layout(std140) uniform Frame {
  mat4 uView;        // world to screen
  mat4 uBack;        // screen to world
  vec4 uEye;         // w: seconds
  vec4 uSky;         // how bright the stars are, how warm it is, size of a pixel one unit away from the eye
  vec4 uStar;        // the sun in the middle of everything, w: how far its light reaches what flies around
  vec4 uStarColor;
  vec4 uHaze;        // what is far away gets this color, w: how much for each unit
  vec4 uAbove;       // light from above, w: where the haze begins
  vec4 uBelow;       // light from below
  vec4 uVolume;      // corner of the light around a planet, counted from its middle, w: size of a cell
  vec4 uVolumeSize;
  vec4 uPoint[4];    // lights that move, w: how far they reach
  vec4 uPointColor[4];
};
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
float hash3(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  vec2 e = vec2(0, 1);
  return mix(
    mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y),
    mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + 1.), f.x), f.y), f.z);
}
vec3 turned(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`
  // What a program knows about the planet on which something stands. Everything there is counted from its middle, and as
  // if it was not turned.
  const planet = `
uniform vec4 uHere;     // middle of the planet, w: how bright its lamps are
uniform vec4 uRoll;     // how it is turned
uniform vec4 uSun;      // the way to its light, w: how big the planet is
uniform vec4 uSunColor; // w: size of a pixel in the picture of its shadows, or 0 where nothing has a shadow
uniform mat4 uShade;    // world to this picture
uniform vec4 uTile;     // its part of the whole picture: corner and size
uniform vec4 uWave;     // where order spreads from, w: how far it has come
uniform vec4 uTone;     // brightness of the edge of the wave, how much it is pointed at, how pale it is before, its air
uniform vec4 uAir;      // color of its air, w: radius
/** 1 where everything has its place already. */
float ordered(vec3 own) { return 1. - smoothstep(uWave.w - 1.5, uWave.w + .5, length(own - uWave.xyz)); }
vec3 placed(vec3 own) { return turned(uRoll, own) * uSun.w + uHere.xyz; }
vec3 home(vec3 at) { return turned(vec4(-uRoll.xyz, uRoll.w), at - uHere.xyz) / uSun.w; }
`
  // Several samples become one pixel. A very bright one would win over all others there and leave steps at the edges,
  // so until then light is kept between 0 and 1, and as a root so that ten bits are enough.
  const keep = `
vec3 kept(vec3 c) { c = max(c, 0.); return sqrt(c / (1. + max(c.r, max(c.g, c.b)))); }
`

  const light = `
uniform sampler2DShadow uShadow;
uniform sampler3D uLight, uMess;     // the light when everything has its place, and before
const vec2 around[12] = vec2[](
  vec2(-.326, -.406), vec2(-.840, -.074), vec2(-.696, .457), vec2(-.203, .621),
  vec2(.962, -.195), vec2(.473, -.480), vec2(.519, .767), vec2(.185, -.893),
  vec2(.507, .064), vec2(.896, .412), vec2(-.322, -.933), vec2(-.792, -.598));
float sunlight(vec3 at, vec3 n) {
  if (uSunColor.w <= 0.) return 1.;
  float wide = clamp(.12 * uSun.w / uSunColor.w, 1.9, 5.);
  vec3 p = (uShade * vec4(at + n * uSunColor.w * (.6 + wide * .6), 1.)).xyz;
  // The next part of the picture belongs to another planet.
  if (any(lessThan(p, vec3(.008))) || any(greaterThan(p, vec3(.992)))) return 1.;
  vec2 r = wide / vec2(textureSize(uShadow, 0));
  p.xy = uTile.xy + p.xy * uTile.zw;
  float s = 0.;
  for (int i = 0; i < 12; i++) s += texture(uShadow, vec3(p.xy + around[i] * r, p.z - .0016));
  return s / 12.;
}
vec3 haze(vec3 c, vec3 at) {
  float far = length(at - uEye.xyz);
  return mix(c, uHaze.rgb, 1. - exp(-max(far - uAbove.w, 0.) * uHaze.w));
}
/** How much is open around this place, and the light of the lamps there. */
vec4 nearby(vec3 own, vec3 side, float life) {
  vec3 uvw = (own + side * uVolume.w * .85 - uVolume.xyz) / uVolumeSize.xyz;
  vec3 inside = smoothstep(vec3(0.), vec3(.05), uvw) * smoothstep(vec3(1.), vec3(.95), uvw);
  vec4 c = mix(textureLod(uMess, clamp(uvw, 0., 1.), 0.), textureLod(uLight, clamp(uvw, 0., 1.), 0.), life);
  float in3 = inside.x * inside.y * inside.z;
  return vec4(c.rgb * c.rgb * 5. * mix(1., uHere.w, life) * in3, mix(1., c.a, in3));
}
/** The light of the sun with its shadows, lamps, and a little shine. The side is the one of the brick, not rounded. */
vec3 lit(vec3 at, vec3 n, vec3 side, vec3 base, float shine, vec3 glow) {
  vec3 own = home(at), v = normalize(uEye.xyz - at);
  float life = ordered(own);
  float d = max(dot(n, uSun.xyz), 0.);
  float s = d > 0. ? sunlight(at, side) : 0.;
  vec4 near = nearby(own, turned(vec4(-uRoll.xyz, uRoll.w), side), life);
  vec3 soft = mix(uBelow.rgb, uAbove.rgb, n.y * .5 + .5) * near.a;
  soft += uSunColor.rgb * near.a * .05 * (1.2 - n.y);
  vec3 sum = soft + uSunColor.rgb * d * s + near.rgb;
  float gleam = pow(max(dot(n, normalize(v + uSun.xyz)), 0.), 36.) * s;
  vec3 more = uSunColor.rgb * gleam * .35;
  // Where the sun really is. Planets get most of their light from there already, so for them it only draws the edge.
  vec3 to = uStar.xyz - at;
  float r = length(to), k = max(1. - r / uStar.w, 0.);
  to /= max(r, .01);
  if (uTone.w > 0.) {
    float back = pow(1. - max(dot(n, v), 0.), 2.2) * max(dot(n, to) + .25, 0.);
    sum += uStarColor.rgb * back * (.3 + .7 * near.a) * .62;
  } else {
    sum += uStarColor.rgb * k * (max(dot(n, to), 0.) * .9 + .1) * (.35 + .65 * near.a);
    more += uStarColor.rgb * k * pow(max(dot(n, normalize(v + to)), 0.), 24.) * .3;
  }
  for (int i = 0; i < 4; i++) {
    if (uPoint[i].w <= 0.) continue;
    vec3 way = uPoint[i].xyz - at;
    float l = length(way), q = max(1. - l / uPoint[i].w, 0.);
    sum += uPointColor[i].rgb * q * q * (.35 + .65 * max(dot(n, way / l), 0.));
  }
  float rim = pow(1. - max(dot(n, v), 0.), 4.);
  more += soft * rim * .5;
  // The air of a planet: seen along its edge there is more of it, and most where the sun is.
  if (uTone.w > 0.) {
    vec3 out_ = normalize(own), up_ = turned(uRoll, out_);
    float up = length(own) / uAir.w, low = smoothstep(.84, .97, up) * (1. - smoothstep(1.03, 1.15, up));
    float air = pow(1. - max(dot(up_, v), 0.), 2.6) * low * (.16 + .9 * max(dot(up_, to) + .2, 0.));
    more += uAir.rgb * air * uTone.w * mix(.45, 1., life) / max(shine, .001);
  }
  return haze(base * sum + more * shine + glow, at);
}
/** Before somebody brings order everything is a bit pale, and the edge of the wave is light. */
vec3 pale(vec3 base, vec3 own) {
  float g = dot(base, vec3(.3, .55, .15));
  return mix(mix(base, vec3(g) * vec3(.84, .9, 1.12), uTone.z), base, ordered(own));
}
vec3 edgeOf(vec3 own) {
  float d = length(own - uWave.xyz) - uWave.w;
  return vec3(.62, 1., .3) * (exp(-d * d * .9) * 1.5 + (d < 0. ? exp(d * .45) * .35 : 0.)) * uTone.x;
}
`

  const globeVertex = `
${frame}
${planet}
layout(std140) uniform Groups { vec4 uGroup[768]; };
layout(location = 0) in vec3 aPoint;
layout(location = 1) in vec3 aNormal;
uniform vec4 uBody; // center in the planet's coordinates, w is the moving group
#ifndef DEPTH
out vec3 vAt, vPoint, vNormal;
#endif
void main() {
  int g = int(uBody.w) * 3;
  vec4 move = uGroup[g], roll = uGroup[g + 1];
  vec3 pivot = uGroup[g + 2].xyz;
  vec3 world = placed(pivot + move.xyz + turned(roll, (aPoint + uBody.xyz - pivot) * move.w));
#ifdef DEPTH
  gl_Position = uShade * vec4(world, 1.);
  gl_Position.xyz = gl_Position.xyz * 2. - 1.;
#else
  gl_Position = uView * vec4(world, 1.);
  vAt = world;
  vPoint = aPoint;
  vNormal = turned(uRoll, turned(roll, aNormal));
#endif
}
`
  const globeFragment = `
${frame}
${planet}
${keep}
${light}
uniform float uPattern;
uniform vec3 uLow, uMid, uHigh, uAccent, uCrown;
uniform vec3 uHot, uGlow;
in vec3 vAt, vPoint, vNormal;
out vec4 color;
// The board wraps around sixteen meridians. Each cell routes its traces back to the
// same points on the opposite sides, including where longitude wraps at the back.
float ink(float d, float width, float aa) {
  return 1. - smoothstep(width - aa, width + aa, d);
}
vec3 circuit(vec3 p, float front, out vec3 emission) {
  vec3 dir = normalize(p);
  vec2 grid = vec2(atan(dir.x, dir.z), asin(clamp(dir.y, -1., 1.))) * (16. / 6.2831853);
  vec2 id = floor(grid + .5), q = grid - id;
  id.x = mod(id.x, 16.);
  // Filter in surface units. Differentiating the wrapped coordinates would leave a seam.
  float px = max(.001, length(fwidth(p)) * .14);
  float fade = (1. - smoothstep(.018, .065, px)) * (1. - smoothstep(.82, .98, abs(dir.y)));
  float a = hash(id + 17.), b = hash(id + 54.);
  vec2 d = abs(q);
  float rim = .5 - max(d.x, d.y);
  vec3 board = mix(uLow, uMid, .3 + .38 * a + .22 * front);
  board *= 1. - .35 * ink(rim, .004, px);
  board += vec3(.012, .026, .047) * ink(abs(rim - .014), .003, px);
  // Paired copper and cyan paths, with 45 degree bends on their way to the next socket.
  vec2 bend = clamp(.21 - abs(d.yx - .255), 0., .116);
  vec2 route = q - bend * sign(vec2(a, b) - .5);
  vec2 path = abs(route);
  float mainLine = min(path.x, path.y);
  float rail = min(abs(path.x - .053), abs(path.y - .053));
  float pad = length(q);
  float trace = ink(mainLine, .009, px);
  float pair = ink(rail, .004, px) * fade;
  float ring = ink(abs(pad - .087), .01, px);
  float core = ink(pad, .034, px);
  vec3 metal = mix(uHigh, uAccent, 1. - smoothstep(.22, .77, abs(grid.y)));
  board = mix(board, uHigh * .34, pair);
  board = mix(board, metal * .74, trace);
  board = mix(board, uLow * .45, ink(pad, .09, px));
  trace *= 1. - ink(pad, .087, px);
  board = mix(board, uAccent, ring);
  // Smaller traces end at plated through-holes inside each quadrant.
  vec2 v = d - .24;
  float wire = abs(v.x + clamp(v.y, -.085, .085));
  float line = ink(wire, .005, px) * ink(abs(v.y), .119, px);
  float hole = length(vec2(wire, abs(v.y) - .119));
  float via = ink(abs(hole - .018), .006, px);
  float dots = ink(length(fract(q * 16. + .5) - .5), .085, px * 16.);
  board += fade * (uHigh * (.16 * line + .18 * via) + vec3(.06) * dots);
  emission = metal * (trace * .51 + pair * .09 + core * 1.6) + uAccent * (ring * .33 + via * fade * .45);
  emission *= smoothstep(.02, .3, front) * (1. - smoothstep(.82, .99, abs(dir.y)));
  return board;
}
void main() {
  vec3 n = normalize(vNormal), view = normalize(uEye.xyz - vAt);
  float front = clamp(dot(n, view), 0., 1.);
  if (uPattern < 0.) {
    // Flowing layers of hot gas, sampled on the sphere so the texture has no seam.
    float t = uEye.w;
    vec3 p = vPoint + .55 * sin(vPoint.zxy * .53 + t * .22);
    float a = noise3(p * .28 + vec3(.12, -.08, .06) * t);
    float b = noise3(p * .77 - vec3(.18, .12, -.15) * t + a);
    float fine = noise3(p * 1.95 + vec3(-.34, .26, .30) * t + b);
    float heat = smoothstep(.22, .78, .48 * a + .32 * b + .2 * fine);
    vec3 fire = mix(uGlow, uHot, .04 + .68 * heat + .16 * front);
    fire *= .83 + .55 * heat + uHere.w * .15;
    fire += uGlow * pow(1. - front, 2.) * 1.6;
    color = vec4(kept(fire), 1.);
    return;
  }
  vec3 own = home(vAt);
  if (uPattern == 7.) {
    float rim = ink(abs(vPoint.y), .029, max(.004, fwidth(vPoint.y) * .65));
    vec3 glow = edgeOf(own) + uAccent * rim * .58;
    color = vec4(kept(lit(vAt, n, n, pale(uLow, own), .45, glow)), 1.);
    return;
  }
  if (uPattern == 5.) {
    vec3 emissive;
    vec3 board = circuit(vPoint, front, emissive);
    vec3 glow = edgeOf(own) * (.35 + board) + emissive * mix(.52, 1., ordered(own));
    glow += uAir.rgb * pow(1. - front, 3.) * .22;
    color = vec4(kept(lit(vAt, n, n, board, .42, glow)), 1.);
    return;
  }
  // Paint at the pixel, independent of the number of triangles in a phone or desktop mesh.
  vec3 p = vPoint;
  float detail = noise3(p * 1.2);
  float h = noise3(p * .16 + 7.) * .67 + noise3(p * .45) * .26 + detail * .07;
  // Small ridges become visible on approach and disappear before they can shimmer in orbit.
  float pixel = length(fwidth(p));
  float near = 1. - smoothstep(.08, .32, pixel);
  float grain = 0.;
  if (near > 0.) {
    grain = (noise3(p * 3.6 + detail) - .5) * .64 + (noise3(p * 8.3) - .5) * .36;
    h += grain * .056 * near;
  }
  float flow = p.y * .87 + h * 6. + p.x * .12;
  float band = sin(flow + .17 * sin(3. * flow + p.z * .61));
  float cap = smoothstep(6.9, 8.4, p.y + h * 1.4);
  vec3 base = mix(uLow, uMid, smoothstep(.27, .52, h));
  base = mix(base, uHigh, smoothstep(.5, .68, h));
  if (uPattern == 0.) {
    // Contour the mineral and grass colors, with a narrow vein between adjacent layers.
    float level = h * 6. + .16 * detail;
    float vein = abs(fract(level + .5) - .5);
    float terrace = floor(level) + smoothstep(.83, 1., fract(level));
    float value = mix(h, (terrace + .45) / 6., .42 * near);
    base = mix(uLow, uMid, smoothstep(.24, .52, value));
    base = mix(base, uHigh, smoothstep(.51, .73, value));
    base += .24 * near * uAccent * ink(vein, .015, max(.009, fwidth(level) * .5));
  } else if (uPattern == 1.) {
    // Sandstone strata and green banks above the canyon.
    float layers = p.y * 2.35 + h * 6.5 + .25 * detail;
    float rock = sin(layers);
    base = mix(uLow, uMid, smoothstep(-.88, -.4, rock));
    base = mix(base, uHigh, smoothstep(.5, .8, rock));
    float bank = smoothstep(3.4, 4.6, abs(p.x - .9 * sin(p.z * .28)));
    base *= 1. + near * (.07 * sin(layers * 4.5) + .05 * sin(layers * 9.));
    base = mix(base, mix(uAccent, uCrown, h), max(cap * bank, smoothstep(.544, .57, h)));
  } else if (uPattern >= 2. && uPattern <= 4.) {
    // Sand dunes or moving bands of cloud.
    base = mix(uLow, uMid, smoothstep(-.8, .05, band));
    base = mix(base, uHigh, smoothstep(.18, .94, band));
    base *= 1. + near * .09 * sin(flow * 9. + .35 * detail);
    if (uPattern == 3. && p.z > 0.) {
      float r = length((p.xy - vec2(3.4, -3.1)) / vec2(3.3, 1.7)) + .25 * (h - .5);
      base = mix(base, mix(uAccent, uHigh, .6 * r), 1. - smoothstep(.84, 1.04, r));
    } else base = mix(base, uAccent, smoothstep(.63, .71, h));
  } else if (uPattern == 6.) {
    base = mix(base, uAccent, smoothstep(.48, .50, h));
    base = mix(base, uCrown, smoothstep(.50, .525, h));
    base = mix(base, vec3(.9, .95, 1.), 1. - smoothstep(-10.8, -9.6, p.y + h));
  }
  base = mix(base, uCrown, cap * .8);
  base = pale(base, own) * (.84 + .32 * detail + .23 * near * grain + uTone.y * .35);
  vec3 glow = edgeOf(own) * (.35 + base);
  glow += uAir.rgb * pow(1. - front, 3.) * .16;
  color = vec4(kept(lit(vAt, n, n, base, .28, glow)), 1.);
}
`

  /** Boxes are most of the world. Only the three sides that the camera can see are drawn. */
  const boxVertex = `
${frame}
${planet}
layout(location = 0) in vec4 aAt;    // middle, w: when it comes
layout(location = 1) in vec4 aHalf;  // half of its size, w: group
layout(location = 2) in vec4 aColor; // w: sides where it goes on, and how it lies before
layout(location = 3) in vec4 aKind;  // glow, pattern, shine, wind
layout(location = 4) in vec4 aTurn;
layout(location = 5) in vec4 aFrom;  // where it comes from, w: how long it needs
layout(std140) uniform Groups { vec4 uGroup[768]; };
uniform vec4 uClock;                 // x: time of this batch, y: height of the flight, z: turns, w: 1 it leaves, 2 it waits
uniform float uRoom;                 // closer to the eye than this, boxes get smaller and vanish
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
  int code = int(aColor.a * 255. + .5), lies = code >> 4;
  float flash = 0., t = uClock.x - aAt.w;
  if (uClock.w > .5 && uClock.w < 1.5) {
    // An old brick stays until the new one is there.
    float gone = clamp((t - aFrom.w * .4) / 1.6, 0., 1.);
    if (gone >= 1.) return;
    h *= 1. - gone * gone;
    at += normalize(at + vec3(0., .001, 0.)) * gone * gone * 2.2;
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
      float e = p * p * (3. - 2. * p), far = length(aAt.xyz - aFrom.xyz), a = hash(aAt.xz + aAt.y * 3.1);
      vec3 up = normalize(mix(aFrom.xyz, at, .5) + vec3(0., 3., 0.));
      at = mix(aFrom.xyz, at, e) + up * (uClock.y + far * .1) * 4. * p * (1. - p);
      if (lies == 2) {
        // It floats in space and turns slowly.
        vec3 way = normalize(vec3(hash(aAt.xy + 3.), hash(aAt.yz + 9.), hash(aAt.zx + 5.)) - .5 + vec3(.01));
        float b = (1. - e) * (a * 6.28 + uEye.w * (.25 + a * .35));
        at += (1. - e) * .45 * sin(uEye.w * (.4 + a * .5) + a * 40. + vec3(0., 2., 4.));
        q = joined(vec4(way * sin(b), cos(b)), q);
      } else if (lies == 1) {
        float b = (a - .5) * 4.6 * (1. - e), c = (hash(aAt.zy + 2.) - .5) * .5 * (1. - e);
        q = joined(joined(vec4(0., sin(b), 0., cos(b)), vec4(sin(c), 0., 0., cos(c))), q);
      } else if (far > .1) {
        float b = (a - .5) * uClock.z * (1. - e) * p * 4.;
        q = joined(vec4(0., sin(b), 0., cos(b)), q);
      }
    }
    if (aFrom.w != 0. && p >= 1.) flash = exp((abs(aFrom.w) - t) * .5) * .3;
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
  at = placed(pivot.xyz + move.xyz + turned(roll, (at - pivot.xyz) * move.w));
  h *= move.w * uSun.w;
  if (uRoom > 0.) h *= smoothstep(uRoom * .55, uRoom, length(at - uEye.xyz));
  q = joined(uRoll, joined(roll, q));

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
  vHome = aAt.xyz + inside / uSun.w;
  vHalf = h;
  vColor = vec4(pow(aColor.rgb, vec3(2.2)), float(code & 15));
  vKind = aKind;
  // Windows and lamps with more than half of the scale glow only when somebody has turned them on.
  float life = ordered(aAt.xyz);
  vKind.x = (aKind.x > .5 ? (aKind.x - .5) * 2. * (.06 + 1.5 * uHere.w * life) : aKind.x * 2.) * pivot.w;
  vTurn = q;
  vSide = vec4(n, flash);
#endif
}
`

  const boxFragment = `
${frame}
${planet}
${keep}
${light}
in vec3 vAt, vIn, vHome;
flat in vec3 vHalf;
flat in vec4 vColor, vKind, vTurn, vSide;
out vec4 color;
void main() {
  vec3 n = vSide.xyz, edge = vHalf - abs(vIn), m = n, own = home(vAt);
  vec3 base = pale(vColor.rgb, own);
  float unit = length(fwidth(vIn)) * .7;                       // how much of the world one pixel shows
  int kind = int(vKind.y * 255. + .5);
  vec2 uv = abs(n.y) > .5 ? vHome.xz : abs(n.x) > .5 ? vHome.zy : vHome.xy;
  float near = clamp(1.55 - unit * 13. / uSun.w, 0., 1.);
  float shine = vKind.z;
  vec3 glow = edgeOf(own) * (.35 + base);

  if (kind == 9) {
    // Water and foam at the shore.
    vec2 cell = vHome.xz;
    float t = uEye.w;
    float a = noise(cell * 1.3 + vec2(t * .32, t * .21)), b = noise(cell * 2.9 - vec2(t * .27, -t * .36));
    float wave = a * .6 + b * .4;
    base = mix(base * .82, base * 1.2, smoothstep(.25, .8, wave));
    base += smoothstep(.045, .0, abs(wave - .52)) * vec3(.10, .17, .17);
    float foam = smoothstep(.62, .95, vKind.z + (b - .5) * .7 + sin(t * .9 + cell.x * 1.7 + cell.y) * .07);
    m = normalize(vec3((a - .5) * .5, 1., (b - .5) * .5));
    vec3 v = normalize(uEye.xyz - vAt), r = reflect(-v, m);
    float f = .05 + .5 * pow(1. - max(dot(v, m), 0.), 3.);
    vec3 c = lit(vAt, vec3(0, 1, 0), vec3(0, 1, 0), mix(base, vec3(.86, .97, .95), foam * .75), 0., glow);
    c += (uAir.rgb * .25 + uHaze.rgb) * f * (1. - foam);
    c += uSunColor.rgb * pow(max(dot(r, uSun.xyz), 0.), 90.) * step(.5, b) * sunlight(vAt, vec3(0, 1, 0)) * 1.6;
    color = vec4(kept(c), 1.);
    return;
  }
  if (kind == 10) {
    // A waterfall.
    vec2 cell = vec2(abs(n.x) > .5 ? vHome.z : vHome.x, vHome.y);
    float t = uEye.w, w = noise(vec2(cell.x * 5., cell.y * .75 + t * 3.1)) * .6 + noise(vec2(cell.x * 11., cell.y * 1.7 + t * 4.7)) * .4;
    base = mix(base, vec3(.88, .98, 1.), smoothstep(.42, .74, w));
    color = vec4(kept(lit(vAt, normalize(n + vec3(0, .6, 0)), n, base, .5, base * .12 + glow)), 1.);
    return;
  }
  if (kind == 1) {
    // Ground with something that grows on it, and hangs a little over the soil.
    float h = hash(floor(uv * 5.));
    if (n.y > .5) base *= 1. + near * (h > .86 ? .08 : h < .14 ? -.06 : 0.);
    else {
      float drop = .16 + .2 * hash(vec2(floor(uv.x * 4.), 3.));
      float soil = step(drop, vHalf.y - vIn.y);
      float layer = hash(floor(uv * vec2(3., 4.)));
      base = mix(base * .92, base * vec3(.6, .5, .56) * (.92 + .16 * layer), soil);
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
    // Roof tiles.
    vec2 s = uv * vec2(2.7, 3.);
    s.x += .5 * mod(floor(s.y), 2.);
    base *= 1. + near * ((hash(floor(s)) - .5) * .1 - smoothstep(.36, .5, abs(fract(s.x) - .5)) * .1);
  } else if (kind == 6) {
    // Rock.
    float h = hash(floor(uv * vec2(1.6, 2.1))), f = hash(floor(uv * 5.));
    base *= 1. + (h - .5) * .14 + near * (f - .5) * .05;
  } else if (kind == 7) {
    // Snow.
    base *= 1. + near * step(.97, hash(floor(uv * 8.))) * .25;
  } else if (kind == 8) {
    // A screen: lines that run over it.
    float row = floor(uv.y * 8.);
    glow += base * (.55 + .45 * step(.4, noise(vec2(uv.x * 3. + uEye.w * (hash(vec2(row, 1.)) + .4) * 3., row * 7.)))) * .8;
  }
  // A little lighter at the top of each side, as if the light came around the corner.
  if (kind < 12 && abs(n.y) < .5) base *= 1. + .07 * vIn.y / max(vHalf.y, .2);

  // Round edges, as long as they are wider than a pixel.
  float w = min(.09 * uSun.w, .34 * min(vHalf.x, min(vHalf.y, vHalf.z)));
  int seam = int(vColor.a + .5);
  if ((seam & (vIn.x < 0. ? 1 : 2)) != 0) edge.x = 9.;
  if ((seam & (vIn.z < 0. ? 4 : 8)) != 0) edge.z = 9.;
  vec3 k = clamp(1. - edge / w, 0., 1.) * (1. - abs(n)) * sign(vIn);
  float round_ = clamp(w / unit - .3, 0., 1.);
  m = normalize(n + k * k * sign(k) * .95 * round_);
  base *= 1. + .13 * max(max(abs(k.x), abs(k.y)), abs(k.z)) * round_;
  n = turned(vTurn, n);
  m = turned(vTurn, m);
  base *= 1. + uTone.y * .35;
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
${planet}
#ifndef DEPTH
${light}
#endif
layout(location = 0) in vec4 aAt;    // where the feet are, counted from the middle of the planet, w: size of one pixel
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
  p = vec2(k * p.x + s * p.y, k * p.y - s * p.x) * aAt.w * uSun.w;
  vec3 stands = aAt.xyz + vec3(0., aMore.x, 0.), right = vec3(uFace.x, 0., uFace.y), feet = placed(stands);
  vec3 world = feet + right * p.x + uUp * p.y * uFace.w;
#ifdef DEPTH
  gl_Position = uShade * vec4(world, 1.);
  gl_Position.xyz = gl_Position.xyz * 2. - 1.;
#else
  gl_Position = uView * vec4(world, 1.);
  // One light for the whole figure, a little darker at the feet.
  vec3 own = stands + vec3(0., aAt.w * (c.y > .5 ? 17. : 5.), 0.), at = placed(own);
  vec3 v = uEye.xyz - at;
  float sun = sunlight(at + uSun.xyz * .3 * uSun.w, vec3(0.));
  vec4 near = nearby(own, vec3(0., .5, 0.), ordered(own));
  float facing = dot(normalize(v.xz + .0001), normalize(uSun.xz + .0001));
  vec3 sum = mix(uBelow.rgb, uAbove.rgb, .8) * (.45 + .85 * near.a)
    + uSunColor.rgb * sun * (.62 + .26 * facing)
    + near.rgb * 1.1;
  vec3 to = uStar.xyz - at;
  float l = length(to);
  sum += uStarColor.rgb * .1 * (1.2 - dot(normalize(v), to / l));
  for (int j = 0; j < 4; j++) {
    if (uPoint[j].w <= 0.) continue;
    float n = max(1. - length(uPoint[j].xyz - at) / uPoint[j].w, 0.);
    sum += uPointColor[j].rgb * n * n * .85;
  }
  vLight = sum * (c.y > .5 ? 1.04 : .8) * (1. + uTone.y * .35);
  // The edge that looks at the light gets a line of it, more of it when the light is behind.
  vec2 way = vec2(dot(uSun.xyz, right), dot(uSun.xyz, uUp));
  way /= max(length(way), .001);
  vWay = vec3(way.x * (aLook.y < 0. ? -1. : 1.), -way.y, aMore.y);
  vRim = uSunColor.rgb * sun * (.15 - .1 * facing) + uAbove.rgb * .05;
  vHaze = vec4(uHaze.rgb, 1. - exp(-max(length(v) - uAbove.w, 0.) * uHaze.w));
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

  const cover = `
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1., .99999, 1.);
}
`
  /** The clouds between the stars, painted once all around. Later every picture takes its part from it. */
  const spaceFragment = `
${frame}
in vec2 uv;
out vec4 color;
float cloud(vec3 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) {
    s += a * noise3(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= .5;
  }
  return s / .97;
}
void main() {
  float az = (uv.x - .5) * 6.2831853, el = (uv.y - .5) * 3.1415927;
  vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
  float w = cloud(d * 2.1 + 3.), v = cloud(d * 2.6 - 7.);
  // A river of light goes across the sky.
  float h = dot(d, normalize(vec3(-.42, .8, .3))) + .18 + (w - .5) * .62;
  float band = exp(-h * h * 9.), wide = exp(-h * h * 2.6);
  float a = cloud(d * 3.2 + w * 1.7), b = cloud(d * 6.1 + a * 1.9 + 11.), dust = cloud(d * 5.2 + v * 1.4 + 23.);
  vec3 c = vec3(.0052, .0088, .0265);
  c += vec3(.010, .017, .052) * wide * (.4 + a);
  c += vec3(.085, .032, .190) * smoothstep(.40, .86, a) * wide;
  c += vec3(.012, .120, .150) * smoothstep(.46, .90, b) * band * 1.25;
  c += vec3(.300, .075, .110) * smoothstep(.56, .88, a * .55 + v * .5) * band * .62;
  c += vec3(.28, .24, .34) * pow(smoothstep(.48, .92, b * .6 + a * .42), 2.) * band * .55;
  c *= 1. - smoothstep(.46, .74, dust) * .72 * wide;
  color = vec4(sqrt(c), 1.);
}
`
  const skyFragment = `
${frame}
${keep}
uniform sampler2D uSpace;
uniform vec4 uGalaxy;    // where a far galaxy is, w: its size
uniform vec4 uDisc;      // what is above it, w: brightness
in vec2 uv;
out vec4 color;
/** Small round stars with a soft edge, even when smaller than a pixel. */
vec3 stars(vec2 s, float few, float size, float px) {
  vec2 cell = floor(s), f = s - cell;
  float h = hash(cell + 40.);
  if (h < few) return vec3(0.);
  vec2 at = vec2(hash(cell + 7.), hash(cell + 13.)) * .6 + .2;
  float big = size * (.5 + 1.1 * pow(hash(cell + 3.), 3.)), real = max(big, px * .62);
  float r = length(f - at);
  float b = (1. - smoothstep(real - px * .5, real + px * .5, r)) * min(1., big * big / (real * real));
  float k = hash(cell + 21.);
  vec3 tone = k < .55 ? vec3(.82, .9, 1.15) : k < .82 ? vec3(1.1, 1., .86) : k < .93 ? vec3(1.1, .74, .6) : vec3(.62, 1.1, .96);
  return tone * b * (.62 + .38 * sin(uEye.w * (.7 + h * 2.6) + h * 90.));
}
/** A distant spiral galaxy. */
vec3 galaxy(vec3 d) {
  float side = dot(d, uDisc.xyz), k = dot(uGalaxy.xyz, uDisc.xyz) / side;
  if (dot(d, uGalaxy.xyz) < .8 || k <= 0. || k > 6.) return vec3(0.);
  vec3 p = d * k - uGalaxy.xyz, e = normalize(cross(uDisc.xyz, vec3(.31, .2, .93)));
  vec2 g = vec2(dot(p, e), dot(p, cross(uDisc.xyz, e))) / uGalaxy.w;
  float r = length(g);
  if (r > 1.3) return vec3(0.);
  float a = uEye.w * .012, s = sin(a), q = cos(a);
  g = vec2(q * g.x - s * g.y, s * g.x + q * g.y);
  vec2 mid = g;
  float l = length(mid), arm = .5 + .5 * cos(2. * atan(mid.y, mid.x) + 8.5 * log(l + .09));
  float body = exp(-l * 3.1) * (.22 + .78 * arm * arm) * smoothstep(1.2, .45, l);
  float soft = exp(-r * 3.4) * smoothstep(1.3, .2, r);
  vec3 tone = mix(mix(vec3(.22, .5, 1.1), vec3(.9, .42, .95), smoothstep(.2, .8, arm)), vec3(1.2, .82, .5), exp(-l * 6.));
  float h = noise(g * 78. + 71.);
  vec3 c = tone * (soft * .26 + body * (.35 + 1.5 * h * h));
  c += tone * step(.93, h) * body * 2.4 * (.6 + .4 * sin(uEye.w * (1. + h * 3.) + h * 50.));
  return c + vec3(1.3, .98, .66) * (exp(-r * r * 150.) * 1.5 + exp(-r * 15.) * .5);
}
void main() {
  vec4 a = uBack * vec4(uv * 2. - 1., 1., 1.);
  vec3 d = normalize(a.xyz / a.w - uEye.xyz);
  vec2 way = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1., 1.)));
  vec3 c = textureLod(uSpace, way / vec2(6.2831853, 3.1415927) + .5, 0.).rgb;
  c *= c * mix(vec3(.86, .94, 1.08), vec3(1.16, 1.06, 1.1), uSky.y);
  float px = length(fwidth(d)) * .72;
  c += stars(way * 216. + 21., .963, .089, px * 216.) * .55 * uSky.x;
  c += stars(way * 118., .955, .085, px * 118.) * .8 * uSky.x;
  c += stars(way * 47. + 9., .965, .06, px * 47.) * 1.5 * uSky.x;
  if (uDisc.w > 0.) c += galaxy(d) * uDisc.w;
  color = vec4(kept(c), 1.);
}
`

  /** Soft light around round things: the air of a planet, the project in the middle, and lamps of a ship. */
  const haloVertex = `
${frame}
layout(location = 0) in vec4 aAt;    // w: radius
layout(location = 1) in vec4 aTint;  // w: 0 air, 1 the project, 2 a small light
out vec2 vQ;
out vec3 vPlace;
flat out vec4 vTint;
flat out vec3 vSun;
void main() {
  int i = gl_VertexID;
  vec2 c = vec2(i == 1 || i == 2 || i == 4 ? 1. : -1., i == 2 || i == 4 || i == 5 ? 1. : -1.);
  vec4 p = uView * vec4(aAt.xyz, 1.);
  vec3 x = vec3(uView[0][0], uView[1][0], uView[2][0]), y = vec3(uView[0][1], uView[1][1], uView[2][1]);
  float size = aAt.w * (aTint.w < .5 ? 1.62 : 1.);
  p.xy += c * size * vec2(length(x), length(y));
  gl_Position = p;
  vQ = c * (aTint.w < .5 ? 1.62 : 1.);
  vPlace = vec3(p.xy / p.w * .5 + .5, p.w);
  vTint = aTint;
  // The air of a planet is bright where the sun is.
  vec3 to = aTint.w < .5 ? normalize(uStar.xyz - aAt.xyz + vec3(0., .01, 0.)) : vec3(0., uEye.w, 1.);
  vSun = aTint.w < .5 ? vec3(dot(normalize(x), to), dot(normalize(y), to), aAt.w) : vec3(uEye.w, 0., aAt.w);
}
`
  const haloFragment = `
uniform sampler2D uDepth;
uniform vec4 uLens;
uniform vec2 uSize;
in vec2 vQ;
in vec3 vPlace;
flat in vec4 vTint;
flat in vec3 vSun;
out vec4 color;
float away(float d) { return 2. * uLens.z * uLens.w / (uLens.w + uLens.z - (2. * d - 1.) * (uLens.w - uLens.z)); }
float dice(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float flow(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  vec2 e = vec2(0, 1);
  return mix(
    mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y),
    mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + 1.), f.x), f.y), f.z);
}
void main() {
  float r = length(vQ), a = 0., far = away(texture(uDepth, gl_FragCoord.xy / uSize).r), z = vPlace.z;
  if (vTint.w < .5) {
    float side = .5 + .5 * dot(vQ / max(r, .01), normalize(vSun.xy + .0001));
    a = (r > .985 ? exp(-(r - .985) * 8.5) * smoothstep(1.6, 1.25, r) : smoothstep(.55, .985, r) * .5) * (.16 + .84 * side * side);
    // Only what is behind the planet gets this light, and the planet itself not at all.
    // Feather the depth boundary over one display pixel. A single depth sample leaves
    // a dotted fringe when the color buffer has several samples per pixel.
    vec2 o = vec2(.5, .5) / uSize, uv = gl_FragCoord.xy / uSize;
    vec4 depth = vec4(texture(uDepth, uv - o).r, texture(uDepth, uv + o).r,
                      texture(uDepth, uv + vec2(o.x, -o.y)).r, texture(uDepth, uv + vec2(-o.x, o.y)).r);
    a *= .25 * dot(smoothstep(z - .2 * vSun.z, z + .9 * vSun.z,
                   vec4(away(depth.x), away(depth.y), away(depth.z), away(depth.w))), vec4(1.));
  } else if (vTint.w < 1.5) {
    // The sun: soft light, and long and short flames all around it that move slowly.
    float l = max(1. - r, 0.), t = vSun.x, way = atan(vQ.y, vQ.x);
    vec2 d = vQ / max(r, .01);
    float f = flow(vec3(d * 3.1, r * 2.2 - t * .22)) * .62 + flow(vec3(d * 8.3, r * 5. - t * .5 + 7.)) * .38;
    a = l * l * l * .3 + exp(-r * 8.5) * .55 + pow(l, 2.6) * smoothstep(.34, .8, f) * .42;
    // It shines around the sun. What stands in front of it, and the sun itself, stay clear.
    a *= smoothstep(z - 16., z + 20., far) * .88 + .12;
  } else {
    float l = max(1. - r, 0.);
    a = l * l * l;
    a *= smoothstep(z - 1.2, z + .2, far);
  }
  color = vec4(vTint.rgb * a, 1.);
}
`

  /**
   * The way of a planet around the sun: a thin line that is as wide on the screen everywhere. Behind the planet it is
   * bright, like the trail of a ship, and gets weaker once around. Before there is order, pieces of it are missing.
   */
  const orbitVertex = `
${frame}
uniform vec3 uMiddle, uOut, uAlong;  // the middle, and both directions of the circle with their length
uniform vec4 uRun;                   // where the planet is, how whole the line is, how wide in pixels, and its own number
out vec3 vRun;                       // how far behind the planet, across the line, how far along
out float vFar;
const float N = 220.;
void main() {
  float a = float(gl_VertexID >> 1) / N * 6.2831853, s = float(gl_VertexID & 1) * 2. - 1.;
  vec3 at = uMiddle + uOut * cos(a) + uAlong * sin(a), way = uAlong * cos(a) - uOut * sin(a), v = at - uEye.xyz;
  float far = length(v), wide = uRun.z * .5 + 1.;
  vec3 side = normalize(cross(way, v));
  gl_Position = uView * vec4(at + side * s * wide * far * uSky.z, 1.);
  vRun = vec3(a, s * wide, a * length(uOut));
  vFar = far;
}
`
  const orbitFragment = `
${frame}
${keep}
uniform vec4 uRun, uTint;            // color, and how strong it is without the trail
in vec3 vRun;
in float vFar;
out vec4 color;
void main() {
  float behind = fract((uRun.x - vRun.x) / 6.2831853 + 1.), edge = clamp(uRun.z * .5 + .5 - abs(vRun.y), 0., 1.);
  float trail = pow(1. - behind, 5.) + .55 * pow(1. - behind, 1.6);
  float cut = vRun.z * .16 + uRun.w * 17., hole = smoothstep(.30, .36, noise(vec2(cut, uRun.w)) * .7 + noise(vec2(cut * 3.1, uRun.w + 4.)) * .3);
  float a = mix(hole, 1., uRun.y) * (uTint.w + (1. - uTint.w) * trail) * edge * smoothstep(14., 60., vFar);
  if (a < .003) discard;
  color = vec4(kept(uTint.rgb * (.75 + 1.6 * trail)), min(a, 1.));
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
// What is closer than the focus gets hardly softer: the ship of the visitor flies there.
float blur(float z) { return clamp((z < uFocus.x ? (1. - z / uFocus.x) * .5 : 1. - uFocus.x / z) * uFocus.y + uFocus.w, 0., uFocus.z); }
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

  /** Rays from the project: what is bright there, drawn out away from it. */
  const raysFragment = `
uniform sampler2D uImage;
uniform vec4 uSource;    // where on the screen, strength, and how wide the screen is
in vec2 uv;
out vec4 color;
void main() {
  vec2 d = (uSource.xy - uv) / 30.;
  vec2 p = uv + d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec3 c = vec3(0.);
  float w = 1.;
  for (int i = 0; i < 30; i++) {
    p += d;
    c += min(max(texture(uImage, p).rgb - .9, 0.), 3.) * w;
    w *= .962;
  }
  color = vec4(c / 30. * uSource.z * smoothstep(.85, .05, length((uSource.xy - uv) * vec2(uSource.w, 1.)) * .8), 1.);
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
    float b = clamp((z < uFocus.x ? (1. - z / uFocus.x) * .5 : 1. - uFocus.x / z) * uFocus.y + uFocus.w, 0., uFocus.z);
    c = mix(c, texture(uSoft, uv).rgb, smoothstep(.35, 1.5, b));
  }
  c += texture(uBloom, uv).rgb * uGrade.z;
  if (uUse.z > 0.) {
    // Each pixel of the rays looked at other places. Together they are even.
    vec2 px = 1. / vec2(textureSize(uRays, 0));
    vec3 r = vec3(0.);
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) r += texture(uRays, uv + (vec2(x, y) + .5) * px).rgb;
    c += r / 16.;
  }
  c = film(c * uGrade.x);
  float grey = dot(c, vec3(.2126, .7152, .0722));
  c = max(mix(vec3(grey), c, uGrade.y), 0.);
  c = pow(c, vec3(1. / 2.2));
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
  if (c.a < .5) discard;
  color = vec4(kept(pow(c.rgb / max(c.a, .001), vec3(2.2)) * 1.05), c.a * vPlate.y);
}
`

  return {
    globeVertex, globeFragment, boxVertex, boxFragment, spriteVertex, spriteFragment, spriteShade, cover, spaceFragment, skyFragment, haloVertex, haloFragment,
    aoFragment, aoBlur, evenFragment, downFragment, upFragment, lensFragment, raysFragment, lastFragment, none, plateVertex, plateFragment,
    orbitVertex, orbitFragment,
  }
})()
