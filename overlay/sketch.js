// Yawn Overlay (v1.7, 2026-12-07; v1 2026-12-06)
//
// Soft light projected onto the team's wooden piece: 14 flexible plywood
// strips that two servos bulge as the room gets sleepier and flatten as people
// move (Adin's arduino_room.ino: awake 100 = flat, awake 0 = fully bulged).
//
// What the light does:
//  1. Base light: a soft frosted gradient (or the lamp color, key C) that
//     follows the awake level.
//  2. Glow: the sleepier the room, the higher the hump and the more light
//     gathers along its crest.
//  3. Inhale: each time the hump grows (a yawn), soft bands run from the
//     moving end(s) to the crest.
//  4. Memory (key M, off at first): each yawn leaves one strip faintly lit;
//     the glow goes mostly to the kept strips, so past yawns light up together.
//  5. Exhale: while movement releases the hump (slowly, since the detector's
//     2026-12-07 tuning), rings of light keep leaving the crest, about one
//     every 2 s, spreading out past the plate's edge and fading.
//
// How high the hump is comes from the awake level, the same number the
// detector sends the Arduino, delayed the way the Arduino glides the servos
// (Servo lag slider). The overlay never talks to the Arduino: the detector
// holds its USB port.
//
// Why soft light only: the hump rises toward the projector, so the image lands
// a little off on the raised part. A soft glow hides that; a sharp line meant
// to sit on a strip edge would visibly slide off it.
//
// Two shapes (key P): "plate" = the real bending plate, measured from its
// laser-cut file (14 strips in a stepped oval; light falls only on the strips),
// and "rectangle" = any rectangle with N strips (the first version).
//
// Words used below: "across" = side to side over the strips;
// "along" = the length of a strip (v): 0 at the fixed end, 1 at the moving end.

// ---------------------------------------------------------------- settings
// The sliders in the panel. [name, label, min, max, step, default, unit]
const SLIDERS = [
  ["lag",    "Servo lag",      0,   2,   0.05, 0.45, " s"],
  ["strips", "Strips (rect)",  4,   16,  1,    10,   ""],
  ["crest",  "Crest position", 0.1, 0.9, 0.01, 0.5,  ""],
  ["glow",   "Glow strength",  0,   2,   0.05, 0.8,  ""],
  ["base",   "Tint on wood",   0,   1,   0.05, 0.35, ""],
  ["surround", "Light around",  0,   0.6, 0.01, 0.25, ""],
  ["drift",  "Color drift",    0,   1,   0.05, 0.6,  ""],
  ["frost",  "Frost (milky)",  0,   1,   0.05, 0.4,  ""],
  ["veins",  "Veins",          0,   1,   0.05, 0,    ""],
  ["master", "Overall",        0,   1.5, 0.05, 1,    ""],
];
const SETTINGS_KEY = "yawnoverlay.settings";
const CORNERS_KEY = "yawnoverlay.corners.v2";  // v2: inner corners of the squares (old saves were square centers)
const YAWN_STEP = 11;     // awake points per fake yawn, same as the detector's default (2026-12-07)
const BAND_TIME = 1.4;    // seconds for an inhale band to run from the end(s) to the crest
const RING_TIME = 2.0;    // seconds for an exhale ring to spread from the crest to the far corners
const MEM_FADE = 180;     // seconds for a remembered strip to fade to about a third
const MAX_STRIPS = 16;
const MOVING = ["right", "left", "both"];   // which end of the strips the servo moves (key E)
const MARGIN = 0.3;      // the page reaches this far beyond the corners (fraction), for the soft fade

// The "frosted" palette (key C), matched by eye to a reference photo of light
// through frosted glass: across the plate from amber to pale aqua. Edit freely
// (0-255 each); FROST is the milky color the edges fade into.
const PALETTE = [
  [248, 138, 52],    // amber
  [240, 88, 68],     // coral
  [228, 100, 138],   // rose
  [170, 120, 205],   // lilac
  [180, 222, 220],   // pale aqua
];
const FROST = [236, 234, 226];

// The bending plate, measured from its laser-cut file bending_plate.ai
// (2026-12-07; 30 x 18 inch artboard), in points: 72 points = 1 inch = 2.54 cm.
// 14 strips, each 2.69 cm wide, all centered on one line, 23.6 to 60.4 cm long.
const PLATE = {
  // Calibration points: the inner corners (the corner nearest the plate's
  // middle) of the four outer 2 cm squares, from the file's vector paths. They
  // line up with the top edge of the first strip and the bottom of the last.
  cal: [317.55, 113.39, 2063.62, 1182.54],
  squares: [289.20, 85.04, 2091.97, 1210.89],   // centers of those four squares (28.35 points = 1 cm to each side)
  centerX: 1190.35,                 // every strip is centered on this line
  top: 113.386,                     // top edge of the first strip
  stripWidth: 76.373,               // (1182.614 - 113.386) / 14
  lengths: [669.2, 1191.0, 1395.2, 1508.3, 1599.0, 1667.2, 1712.5,
            1712.5, 1667.2, 1599.0, 1508.3, 1395.2, 1191.0, 669.2],
  sheet: [221, 4, 2160, 1292],      // the whole laser-cut sheet (68.4 x 45.4 cm), for the preview
};

let S = defaults();       // current settings
let sh;                   // the light shader
let awake = 100, awakeTarget = 100;
let yawnAt = -Infinity;
let activity = 0, movementAt = -Infinity;
let visualAwake = 1, idleClock = 0, danceClock = 0;
let movementActive = false, danceDemo = false;
let danceMode = "auto", latestMovementAt = -Infinity;
let movementReadout = '';
let musicBeatAt = -Infinity, pendingBeatAt = null, lastWaveAt = -Infinity;
let waveIndex = 0;
const waveStarts = Array(4).fill(-Infinity);

function launchWave(t) {
  waveStarts[waveIndex] = danceClock - Math.max(0, millis() / 1000 - t);
  waveIndex = (waveIndex + 1) % waveStarts.length;
  lastWaveAt = t;
}
let detectorAwakeAt = -1e9;
let servo = 100;          // the awake level as the servos have reached it (lagged)
let rise = 0, prevRise = 0, inhaleAmp = 0, exhaleAmp = 0;
let inPhase = 0, outPhase = 0;   // 0 to 1: where the current inhale band / exhale ring is
const mem = new Array(MAX_STRIPS).fill(0);
let nextStrip = 0;
let preview = false;      // wood preview on the laptop (key W); never saved, never for the projector
let testView = false, yawnCount = 0, lastYawn = "none", noChannel = false;
let lastT = 0, statusAt = 0;
const sliderInputs = {};

// ---------------------------------------------------------------- shaders
const VERT = `
attribute vec3 aPosition;
void main() {
  // p5 draws rect() from a 0-to-1 square; stretch it over the whole canvas.
  vec4 p = vec4(aPosition, 1.0);
  p.xy = p.xy * 2.0 - 1.0;
  gl_Position = p;
}`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uRot, uStrips, uCrest, uRise, uGlow, uBase, uTest, uMemOn;
uniform vec3 uMood;
uniform float uMem[${MAX_STRIPS}];
uniform float uPlate, uMoving, uCenterX, uTop, uStripW, uInhale, uExhale, uRingMax;
uniform vec2 uRingC;
uniform vec4 uCal, uSheet, uSq;
uniform float uHalf[14];
uniform float uMargin, uSurround, uDrift, uMaster, uTime, uPreview;
uniform float uPalette, uFrost, uVeins, uAwake, uInPhase, uOutPhase;
uniform float uYawnPhase, uDance, uDanceTime;
uniform vec4 uWaveAges;
uniform vec3 uPal[5];
uniform vec3 uFrostCol;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// Smooth random hills (value noise), summed at four sizes (fbm): the soft,
// cloudy shapes that make the color borders flow instead of running straight.
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int k = 0; k < 4; k++) { sum += amp * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); amp *= 0.5; }
  return sum;
}
// The frosted palette: t = 0 amber, 0.25 coral, 0.5 rose, 0.75 lilac, 1 pale aqua.
vec3 palette(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  vec3 c = uPal[0];
  for (int k = 0; k < 4; k++) c = mix(c, uPal[k + 1], smoothstep(float(k), float(k + 1), t));
  return c;
}

// What the wood looks like, for the laptop preview only (key W): plywood strips
// with rows of laser-cut slits, the plywood frame, and a whiteboard around it.
vec3 woodLook(float X, float Y, float within, float onStrip, float onSheet) {
  float grain = 0.05 * sin(Y * 0.8 + 3.0 * sin(X * 0.011)) + 0.03 * sin(Y * 0.21 + X * 0.005);
  vec3 wood = vec3(0.84, 0.70, 0.52) * (1.0 + grain);
  // Living-hinge slits: a short cut every 11 points along each strip, rows staggered.
  float slitCol = floor(X / 11.0);
  float slitLine = 1.0 - smoothstep(0.5, 1.3, abs(mod(X, 11.0) - 5.5));
  float rowA = step(0.06, within) * (1.0 - step(0.44, within)) + step(0.56, within) * (1.0 - step(0.94, within));
  float rowB = step(0.25, within) * (1.0 - step(0.75, within));
  float cut = slitLine * (mod(slitCol, 2.0) < 0.5 ? rowA : rowB);
  float gap = 1.0 - smoothstep(0.0, 0.025, min(within, 1.0 - within));   // thin gaps between strips
  vec3 strips = mix(wood, vec3(0.22, 0.17, 0.12), max(cut * 0.85, gap * 0.7));
  vec3 frame = vec3(0.78, 0.65, 0.48) * (1.0 + 0.6 * grain);
  vec3 board = vec3(0.90, 0.90, 0.88);
  return mix(mix(board, frame, onSheet), strips, onStrip);
}

// An elongated crest with a trough and a following crest. The distortion
// bends each wave front as it crosses the already-moving color field.
float danceWave(vec2 p, vec2 origin, float age) {
  vec2 offset = (p - origin) * vec2(1.25, 0.84);
  offset.y += 0.075 * sin(offset.x * 10.0 - 4.5 * age);
  float distance = length(offset);
  float phase = (distance - age * 0.73) * 19.0;
  float width = mix(0.13, 0.21, uAwake);
  float front = exp(-pow((distance - age * 0.73 + 0.095) / width, 2.0));
  return front * sin(phase) * smoothstep(0.0, 0.09, age)
       * (1.0 - smoothstep(1.0, 1.6, age));
}

void main() {
  // s: position on the projected page, 0 to 1, y running down. The page reaches
  // uMargin beyond the four calibration corners on every side, so light can
  // fade out softly around the piece instead of stopping at a black edge.
  vec2 s = gl_FragCoord.xy / uRes;
  s.y = 1.0 - s.y;
  vec2 si = s * (1.0 + 2.0 * uMargin) - uMargin;   // 0 to 1 between the calibration corners
  // X, Y: the same spot in the plate file's points.
  float X = mix(uCal.x, uCal.z, si.x);
  float Y = mix(uCal.y, uCal.w, si.y);
  // strip = which strip (0 = first), within = 0 to 1 across it, v = 0 to 1
  // along it, inside = 1 on a strip and 0 off it (soft), edgeDist = how far in.
  float strip, within, v, inside, edgeDist, ringD, onSheet;
  if (uPlate > 0.5) {
    // The real plate: each strip's position comes from the laser-cut file.
    float fi = (Y - uTop) / uStripW;
    strip = clamp(floor(fi), 0.0, 13.0);
    within = clamp(fi - strip, 0.0, 1.0);
    float halfLen = 0.0;
    for (int k = 0; k < 14; k++) { if (float(k) == strip) halfLen = uHalf[k]; }
    float dx = X - uCenterX;
    v = (dx + halfLen) / (2.0 * halfLen);
    if (uMoving > 0.5 && uMoving < 1.5) v = 1.0 - v;   // the left end moves: count from the right
    edgeDist = min(halfLen - abs(dx), min(Y - uTop, uTop + 14.0 * uStripW - Y));  // points, + inside
    inside = smoothstep(-28.0, 28.0, edgeDist);     // soft edge, about 1 cm each way
    ringD = length(vec2(X, Y) - uRingC) / uRingMax;  // 0 at the crest, 1 at the farthest corner
    onSheet = step(uSheet.x, X) * step(X, uSheet.z) * step(uSheet.y, Y) * step(Y, uSheet.w);
  } else {
    // A plain rectangle: turn by quarter turns (key O) so "along" matches the strips.
    vec2 uv = si;
    if (uRot > 0.5 && uRot < 1.5) uv = vec2(si.y, 1.0 - si.x);
    else if (uRot > 1.5 && uRot < 2.5) uv = vec2(1.0 - si.x, 1.0 - si.y);
    else if (uRot > 2.5) uv = vec2(1.0 - si.y, si.x);
    float fs = uv.x * uStrips;
    strip = clamp(floor(fs), 0.0, uStrips - 1.0);
    within = clamp(fs - strip, 0.0, 1.0);
    v = uv.y;
    if (uMoving > 0.5 && uMoving < 1.5) v = 1.0 - v;
    ringD = length(vec2(uv.x - 0.5, v - uCrest)) / 0.8;
    edgeDist = min(min(si.x, 1.0 - si.x), min(si.y, 1.0 - si.y));
    inside = smoothstep(-0.02, 0.02, edgeDist);
    onSheet = step(0.0, edgeDist);
  }

  vec3 hue = uMood / max(max(uMood.r, uMood.g), max(uMood.b, 0.001));  // mood color at full strength

  if (uTest > 0.5) {
    // Test pattern for calibration: green = fixed end, red = moving end,
    // yellow line = crest, thin lines = strip edges, white = outline.
    vec3 c = vec3(0.12);
    vec3 startEnd = uMoving > 1.5 ? vec3(0.7, 0.05, 0.05) : vec3(0.0, 0.6, 0.15);  // both ends move: both red
    c += startEnd * (1.0 - smoothstep(0.07, 0.09, v));
    c += vec3(0.7, 0.05, 0.05) * smoothstep(0.91, 0.93, v);
    c = mix(c, vec3(1.0, 0.85, 0.1), 1.0 - smoothstep(0.003, 0.006, abs(v - uCrest)));
    if (uPlate > 0.5) {
      float dw = min(within, 1.0 - within) * uStripW;           // points to the nearest strip edge
      c = mix(c, vec3(0.75), 1.0 - smoothstep(1.5, 3.0, dw));
      c = mix(vec3(0.04), c, step(0.0, edgeDist));              // dark off the strips
      c = mix(c, vec3(1.0), 1.0 - smoothstep(1.5, 3.0, abs(edgeDist)));
      // The four outer corner squares (2 cm), and a pink ring with a dot on
      // each calibration point: the square's inner corner.
      float sq = 1e9;
      sq = min(sq, abs(max(abs(X - uSq.x), abs(Y - uSq.y)) - 28.35));
      sq = min(sq, abs(max(abs(X - uSq.z), abs(Y - uSq.y)) - 28.35));
      sq = min(sq, abs(max(abs(X - uSq.z), abs(Y - uSq.w)) - 28.35));
      sq = min(sq, abs(max(abs(X - uSq.x), abs(Y - uSq.w)) - 28.35));
      c = mix(c, vec3(0.3, 0.8, 1.0), 1.0 - smoothstep(2.0, 4.0, sq));
      float mk = min(min(length(vec2(X, Y) - uCal.xy), length(vec2(X, Y) - uCal.zy)),
                     min(length(vec2(X, Y) - uCal.zw), length(vec2(X, Y) - uCal.xw)));
      c = mix(c, vec3(1.0, 0.25, 0.8), 1.0 - smoothstep(1.5, 3.0, abs(mk - 14.0)));
      c = mix(c, vec3(1.0, 0.25, 0.8), 1.0 - smoothstep(2.5, 4.0, mk));
    } else {
      float du = min(within, 1.0 - within) / uStrips;
      c = mix(c, vec3(0.75), 1.0 - smoothstep(0.0015, 0.003, du));
      c = mix(vec3(0.04), c, step(0.0, edgeDist));
      c = mix(c, vec3(1.0), 1.0 - smoothstep(0.003, 0.006, abs(edgeDist)));
    }
    gl_FragColor = vec4(c, 1.0);
    return;
  }

  // Everything fades out smoothly well before the edge of the projected page,
  // so no edge and no dark shape shows on the board.
  float halo = 1.0 - smoothstep(0.75, 1.0, length((s - 0.5) * 2.0));

  // 1. Base light, in one of two palettes (key C). Strong on the strips, faint
  //    on the frame and board around them, never a hard edge in between.
  vec2 q = uPlate > 0.5 ? vec2(X, Y) / 700.0 : si * 2.5;
  float n = 0.5 + 0.22 * sin(q.x * 2.3 + uTime * 0.21 + 1.7 * sin(q.y * 1.9 - uTime * 0.13))
                + 0.18 * sin(q.y * 2.9 - uTime * 0.17 + 1.3 * sin(q.x * 1.6 + uTime * 0.09));
  n = clamp(n, 0.0, 1.0);
  float moodLevel = max(max(uMood.r, uMood.g), uMood.b);        // dimmer when the room is sleepy
  vec3 pal;              // the color at this spot, at full strength
  float veins = 0.0, lift = 1.0;
  if (uPalette > 0.5) {
    // Frosted: one wide gradient across the plate, like light through frosted
    // glass: amber, coral, rose, lilac, pale aqua. Its borders flow slowly
    // (fbm), it is richest in the middle and milky toward the edges. A sleepy
    // room shows only the warm end; an awake room the whole range, paler.
    vec2 uw = uPlate > 0.5 ? vec2((X - uSheet.x) / (uSheet.z - uSheet.x), (Y - uSheet.y) / (uSheet.w - uSheet.y)) : si;
    vec2 P = uw * vec2(2.4, 1.6);
    vec2 warp = vec2(fbm(P + vec2(0.0, uTime * 0.025)), fbm(P + vec2(5.2, 1.3) - vec2(uTime * 0.02, 0.0))) - 0.5;
    // Left and lower parts warmer (amber, peach), upper right cooler (lilac, aqua).
    float tt = 0.85 * uw.x - 0.35 * (uw.y - 0.5) + 0.1 + 0.5 * uDrift * warp.x;
    tt *= mix(0.45, 1.0, uAwake);
    pal = palette(tt);
    vec2 e = (uw - 0.5) * 2.0 + 0.6 * uDrift * warp;
    float edge = smoothstep(0.25, 1.3, length(e * vec2(0.7, 1.15)));
    pal = mix(pal, uFrostCol, uFrost * mix(0.5, 1.0, uAwake) * clamp(0.2 + 0.9 * edge, 0.0, 1.0));
    lift = mix(0.8, 1.5, 1.0 - edge);              // glowing from the middle, as in the photo
    // Veins (slider, off at first): faint wandering shadow lines, like the
    // branches in the reference photo.
    if (uVeins > 0.001) veins = pow(1.0 - abs(2.0 * fbm(P * 1.3 + 2.0 * warp + vec2(uTime * 0.01, 0.0)) - 1.0), 6.0);
  } else {
    // Lamp: the detector's lamp color in two soft tones, drifting (v1.3).
    pal = mix(mix(hue, vec3(1.0), 0.35), mix(hue, vec3(1.0, 0.62, 0.86), 0.6), n * uDrift);
  }
  // At full Awake, use the original frosted palette. Lower levels
  // gradually take on a muted plum tint.
  float tonePosition = 0.5 + 0.5 * sin(si.x * 3.2 - si.y * 2.4 + 2.0 * n);
  float warming = smoothstep(0.08, 0.55, uAwake);
  float vivid = smoothstep(0.48, 0.96, uAwake);
  vec3 ember = mix(vec3(0.24, 0.08, 0.46), vec3(0.66, 0.16, 0.24), tonePosition);
  vec3 rose = mix(vec3(0.62, 0.26, 0.46), vec3(0.91, 0.40, 0.38), tonePosition);
  pal = mix(pal, mix(ember, rose, warming), 0.68 * (1.0 - vivid));

  vec3 col = pal * moodLevel * lift * mix(uSurround, uBase, inside) * halo * (0.85 + 0.3 * (n - 0.5));
  col *= 1.0 - 0.5 * uVeins * veins;

  // Memory (key M): how much this strip is remembered, 0 to 1, soft across it.
  float kept = 0.0;
  if (uMemOn > 0.5) {
    float m = 0.0;
    for (int k = 0; k < ${MAX_STRIPS}; k++) { if (float(k) == strip) m = uMem[k]; }
    kept = m * sin(3.14159 * within);           // brightest mid-strip, dark at its edges
  }

  // 2. Breath glow: some light everywhere, most along the crest. With memory on,
  //    the glow goes mostly to the kept strips: the room's yawns light up together.
  float crest = exp(-pow((v - uCrest) / 0.2, 2.0));
  float share = uMemOn > 0.5 ? mix(0.3, 1.0, kept) : 1.0;
  vec3 fx = mix(pal, vec3(1.0), 0.3) * uGlow * uRise * (0.25 + 0.75 * crest) * share;

  // 3. Inhale: bands run from the moving end(s) to the crest as the strips
  //    rise, arriving when the hump is full, fading as they arrive.
  float breathWidth = mix(0.058, 0.105, uAwake);
  float wave = exp(-pow((v - (uCrest + (1.0 - uCrest) * (1.0 - uInPhase))) / breathWidth, 2.0));
  if (uMoving > 1.5) wave = max(wave, exp(-pow((v - uCrest * uInPhase) / breathWidth, 2.0)));
  fx += mix(pal, vec3(1.0), 0.6) * 0.6 * uInhale * wave * sin(3.14159 * uInPhase);  // fades in and out

  // 4. Memory at rest: kept strips keep a faint warm glow between yawns.
  fx += vec3(1.0, 0.86, 0.62) * 0.25 * kept;
  col += fx * inside;

  // 5. Exhale: a ring leaves the crest as the strips fall and spreads past the
  //    strip ends onto the frame and board, fading as it goes.
  float spread = uOutPhase;                        // 0 at the crest, 1 at the far corners
  float ring = exp(-pow((ringD - spread) / (0.06 + 0.12 * spread), 2.0));
  col += (1.0 - uDance) * mix(pal, vec3(1.0), 0.5) * 0.5 * uExhale * smoothstep(0.0, 0.15, spread) * (1.0 - smoothstep(0.6, 1.0, spread)) * ring * mix(0.5, 1.0, inside) * halo;

  // Each counted yawn sends a violet wave inward, followed by an amber crest.
  float yawnWave = exp(-pow((ringD - (1.0 - uYawnPhase) * 1.15) / 0.15, 2.0));
  float yawnFade = smoothstep(0.0, 0.07, uYawnPhase) * (1.0 - smoothstep(0.62, 1.0, uYawnPhase));
  vec3 sleepy = vec3(0.32, 0.12, 0.68);
  col = mix(col, sleepy * (0.25 + 0.9 * yawnWave) * inside, yawnFade * 0.68);
  col += vec3(1.0, 0.35, 0.57) * yawnWave * yawnFade * 0.65 * halo;
  col += vec3(1.0, 0.57, 0.19) * crest * inside * yawnFade * uYawnPhase * 0.55;

  // Four offset sources send interleaving waves across the panel.
  vec4 waves = vec4(
    danceWave(si, vec2(0.20, 0.18), uWaveAges.x),
    danceWave(si, vec2(0.80, 0.78), uWaveAges.y),
    danceWave(si, vec2(0.77, 0.24), uWaveAges.z),
    danceWave(si, vec2(0.22, 0.75), uWaveAges.w)
  );
  float surge = dot(waves, vec4(0.95));
  float bend = 1.2 * sin(si.y * 9.0 + uDanceTime * 4.0) + 2.4 * surge;
  float rollingX = sin(si.x * 16.0 + bend - uDanceTime * 7.0);
  float rollingY = sin(si.y * 12.0 - si.x * 5.0 + surge * 2.0 + uDanceTime * 6.0);
  float roll = 0.62 * rollingX + 0.38 * rollingY;
  vec3 water = mix(vec3(0.035, 0.055, 0.48), vec3(0.02, 0.92, 0.68),
                   smoothstep(-0.48, 0.56, roll));
  vec3 crests = max(waves.x, 0.0) * vec3(0.12, 0.92, 1.00)
               + max(waves.y, 0.0) * vec3(1.00, 0.08, 0.53)
               + max(waves.z, 0.0) * vec3(1.00, 0.64, 0.08)
               + max(waves.w, 0.0) * vec3(0.12, 0.94, 0.40);
  float rollingLight = smoothstep(-0.55, 0.85, roll + surge * 0.7);
  float trough = mix(0.19, 0.64, vivid) + mix(0.81, 0.36, vivid) * rollingLight;
  water = mix(water * vec3(0.48, 0.5, 1.0) + ember * 0.38, water, warming);
  vec3 brightWave = mix(vec3(1.0, 0.36, 0.43), vec3(1.0, 0.76, 0.78), rollingLight);
  water = mix(water, brightWave, vivid);
  crests = mix(crests * vec3(0.67, 0.5, 0.91), crests, warming);
  float crestEnergy = dot(max(waves, vec4(0.0)), vec4(0.55));
  crests = mix(crests, crestEnergy * mix(vec3(1.0, 0.47, 0.59), vec3(1.0, 0.88, 0.88), rollingLight), vivid);
  vec3 danceLight = water * trough * mix(0.18, 1.0, inside)
                  + crests * mix(0.21, 0.94, inside);
  col = mix(col, danceLight * halo * mix(0.70, 1.30, uAwake), uDance);

  col *= uMaster;

  // Laptop preview (key W): the light as it would fall on the wood in a dim
  // room. Never project this: on the real piece the wood does this itself.
  if (uPreview > 0.5) col = woodLook(X, Y, within, step(0.0, edgeDist), onSheet) * (0.3 + 1.4 * col);

  // A touch of noise hides banding in the dark gradients.
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------- setup
function setup() {
  loadSettings();
  const q = new URLSearchParams(location.search);
  danceDemo = q.get("dance") === "1";
  pixelDensity(1);
  const stage = document.getElementById("stage");
  const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
  cnv.parent(stage);
  sizeStage();
  noStroke();
  sh = createShader(VERT, FRAG);
  Calib.init(stage, {
    key: CORNERS_KEY, margin: MARGIN,
    names: ["the inner corner of one corner square",
            "the inner corner of the next corner square ALONG the strips",
            "the next one, going around",
            "the last one"],
  });
  buildSliders();
  listenToDetector();

  // URL settings for testing (not saved):
  //   ?shape=plate|rect ?moving=right|left|both ?awake=30 ?yawn=1 ?test=1 ?rot=1 ?mem=4 ?help=0
  if (q.has("shape")) S.shape = q.get("shape") === "rect" ? "rect" : "plate";
  if (MOVING.includes(q.get("moving"))) S.moving = q.get("moving");
  if (q.has("awake")) servo = awake = awakeTarget = constrain(Number(q.get("awake")), 0, 100);
  visualAwake = awake / 100;
  prevRise = rise = constrain(1 - servo / 100, 0, 1);   // start still, at that height
  if (q.has("rot")) S.rot = Number(q.get("rot")) % 4;
  if (q.has("test")) testView = q.get("test") === "1";
  if (q.get("preview") === "1") preview = true;
  if (q.has("palette")) S.palette = q.get("palette") === "lamp" ? "lamp" : "frosted";
  for (const [name] of SLIDERS) if (q.has(name)) S[name] = Number(q.get(name));   // e.g. ?frost=0.6&veins=0.5
  if (q.has("mem")) { S.memory = true; for (let i = 0; i < Number(q.get("mem")); i++) remember(); }
  if (q.has("yawn")) for (let i = 0; i < Number(q.get("yawn")); i++) yawn("url");
  if (q.get("help") === "0") toggle("help");
}

// ---------------------------------------------------------------- each frame
function draw() {
  const t = millis() / 1000;
  const dt = constrain(t - lastT, 0, 0.1);
  lastT = t;

  // Awake level: follow the detector when it is talking, else ease toward the
  // local target (fake yawns and Up/Down) at the detector's own 20 points a second.
  if (detectorLive(t)) awake = awakeTarget;
  else awake += constrain(awakeTarget - awake, -20 * dt, 20 * dt);

  // Integrate the speed change so the drifting colors and wave fronts
  // keep their position when Awake changes.
  visualAwake += (awake / 100 - visualAwake) * (1 - Math.exp(-dt / 0.35));
  const idlePace = 0.55 + 1.05 * visualAwake;
  const dancePace = 0.72 + 0.76 * visualAwake;
  idleClock += dt * idlePace;
  danceClock += dt * dancePace;

  // How far up the hump is, 0 (flat) to 1 (fully bulged): the awake level as
  // the servos follow it. The Arduino glides 5% of the way to each new level
  // every loop (about 20 ms), a lag of about 0.45 s; the Servo lag slider
  // matches it (raise it if the real strips trail the light).
  servo += (awake - servo) * (S.lag > 0 ? 1 - Math.exp(-dt / S.lag) : 1);
  rise = constrain(1 - servo / 100, 0, 1);

  // Inhale and exhale follow how fast the hump moves. A yawn drops the awake
  // level by 11 at up to 20 points a second, so the inhale is at full strength
  // at a speed of 0.15 a second (allowing for the lag). Movement releases it
  // far more slowly (detector main 99d8067: "How fast movement raises it" 0.03,
  // at most 2.4 points a second), so the exhale is at full strength at 0.02 a
  // second. The exhale ring fades slowly.
  if (dt > 0) {
    const speed = (rise - prevRise) / dt;
    const upAmp = Math.sqrt(constrain(speed / 0.15, 0, 1));
    const downAmp = Math.sqrt(constrain(-speed / 0.02, 0, 1));
    inhaleAmp += (upAmp - inhaleAmp) * (1 - Math.exp(-dt / 0.15));
    exhaleAmp += (downAmp - exhaleAmp) * (1 - Math.exp(-dt / (downAmp > exhaleAmp ? 0.15 : 0.4)));
    // Each movement sends its own band or ring: the phase runs 0 to 1 while
    // the hump moves, then waits at 1 (dark) until it is still and resets.
    // Only a strong, continuing movement starts another band or ring.
    inPhase = advance(inPhase, inhaleAmp, dt * idlePace / BAND_TIME);
    outPhase = advance(outPhase, exhaleAmp, dt * idlePace / RING_TIME);
  }
  prevRise = rise;

  const fade = Math.exp(-dt / MEM_FADE);
  for (let i = 0; i < MAX_STRIPS; i++) mem[i] *= fade;

  const yawning = t - yawnAt < 2;
  const dancing = !yawning && (danceDemo || (movementActive && t - movementAt < 1.2));
  const intensity = dancing ? 1 : 0;
  activity += (intensity - activity) * (1 - Math.exp(-dt / (dancing ? 0.075 : 0.37)));
  const wallNow = Date.now();
  if (pendingBeatAt !== null && wallNow >= pendingBeatAt) {
    musicBeatAt = pendingBeatAt;
    pendingBeatAt = null;
    if (dancing && t - lastWaveAt > 0.17) launchWave(t);
  }
  if (dancing && wallNow - musicBeatAt > 650 && t - lastWaveAt > 60 / (92 + 52 * visualAwake)) launchWave(t);

  shader(sh);
  sh.setUniform("uYawnPhase", constrain((t - yawnAt) / 2, 0, 1));
  sh.setUniform("uDance", yawning ? 0 : activity);
  sh.setUniform("uWaveAges", waveStarts.map((start) => constrain(danceClock - start, 0, 1.6)));
  sh.setUniform("uRes", [width * pixelDensity(), height * pixelDensity()]);
  sh.setUniform("uRot", S.rot);
  sh.setUniform("uStrips", S.strips);
  sh.setUniform("uCrest", S.crest);
  sh.setUniform("uRise", rise);
  const breathStrength = 0.68 + 0.48 * visualAwake;
  sh.setUniform("uInhale", inhaleAmp * breathStrength);
  sh.setUniform("uExhale", exhaleAmp * breathStrength);
  sh.setUniform("uInPhase", inPhase);
  sh.setUniform("uOutPhase", outPhase);
  sh.setUniform("uGlow", S.glow);
  sh.setUniform("uBase", S.base);
  sh.setUniform("uTest", testView || Calib.isActive() ? 1 : 0);
  sh.setUniform("uMemOn", S.memory ? 1 : 0);
  sh.setUniform("uMood", lampColor(awake));
  sh.setUniform("uMem", mem);
  sh.setUniform("uPlate", S.shape === "plate" ? 1 : 0);
  sh.setUniform("uMoving", MOVING.indexOf(S.moving));
  const ring = ringCenter();
  sh.setUniform("uRingC", ring.c);
  sh.setUniform("uRingMax", ring.max);
  sh.setUniform("uSheet", PLATE.sheet);
  sh.setUniform("uMargin", MARGIN);
  sh.setUniform("uSurround", S.surround);
  sh.setUniform("uDrift", S.drift);
  sh.setUniform("uMaster", S.master);
  sh.setUniform("uTime", idleClock);
  sh.setUniform("uDanceTime", danceClock);
  sh.setUniform("uPalette", S.palette === "frosted" ? 1 : 0);
  sh.setUniform("uPal", PALETTE.flat().map((x) => x / 255));
  sh.setUniform("uFrostCol", FROST.map((x) => x / 255));
  sh.setUniform("uFrost", S.frost);
  sh.setUniform("uVeins", S.veins);
  sh.setUniform("uAwake", visualAwake);
  sh.setUniform("uPreview", preview ? 1 : 0);
  sh.setUniform("uCal", PLATE.cal);
  sh.setUniform("uSq", PLATE.squares);
  sh.setUniform("uCenterX", PLATE.centerX);
  sh.setUniform("uTop", PLATE.top);
  sh.setUniform("uStripW", PLATE.stripWidth);
  sh.setUniform("uHalf", PLATE.lengths.map((len) => len / 2));
  rect(0, 0, width, height);

  updateStatus(t);
}

function advance(phase, amp, step) {
  if (amp < 0.03) return 0;
  phase += step;
  return phase < 1 ? phase : amp > 0.5 ? phase - 1 : 1;
}

// Where the exhale ring starts (the crest on the middle strips, in plate
// points) and how far it travels (to the farthest calibration corner).
function ringCenter() {
  const len = Math.max(...PLATE.lengths);
  const c = S.moving === "left" ? 1 - S.crest : S.crest;     // crest counted from the left end
  const cx = PLATE.centerX + (c - 0.5) * len;
  const cy = PLATE.top + PLATE.stripWidth * PLATE.lengths.length / 2;
  const [x0, y0, x1, y1] = PLATE.cal;
  const max = Math.max(...[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => Math.hypot(x - cx, y - cy)));
  return { c: [cx, cy], max };
}

// Same color stops as the detector's lamp (Adin's applyAwake), so the light on
// the piece and the lamp on the detector page always agree.
function lampColor(level) {
  const t = level / 100;
  const red = [120, 6, 4], orange = [255, 110, 40], white = [255, 244, 214];
  const [a, b, k] = t < 0.5 ? [red, orange, t * 2] : [orange, white, (t - 0.5) * 2];
  return a.map((x, i) => (x + (b[i] - x) * k) / 255);
}

// ---------------------------------------------------------------- events
function yawn(source) {
  const t = millis() / 1000;
  yawnAt = t;
  activity = 0;
  waveStarts.fill(-Infinity);
  lastWaveAt = -Infinity;
  yawnCount += 1;
  remember();
  // With the detector running, it owns the awake level; without it, lower it here.
  if (!detectorLive(t)) awakeTarget = constrain(awakeTarget - YAWN_STEP, 0, 100);
  lastYawn = `${new Date().toLocaleTimeString()} (${source})`;
}

function remember() {
  mem[nextStrip % stripCount()] = 1;
  nextStrip += 1;
}

function stripCount() {
  return S.shape === "plate" ? PLATE.lengths.length : S.strips;
}

function detectorLive(t) {
  return t - detectorAwakeAt < 5;   // the detector repeats its awake level every second
}

// The detector page talks on a BroadcastChannel. Both pages must be open in the
// same browser and served from the same address (see README.md).
//   { type: "yawn" }                  a counted yawn
//   { type: "awake", value: 0-100 }   the detector's awake level
function listenToDetector() {
  const received = new Set();
  function receive(m) {
    if (!m) return;
    if (m.id) {
      if (received.has(m.id)) return;
      received.add(m.id);
      if (received.size > 256) received.delete(received.values().next().value);
    }
    const t = millis() / 1000;
    if (m.type === "yawn") yawn("detector");
    else if (m.type === "movement" && Number.isFinite(m.value)) {
      if (Number.isFinite(m.at)) {
        if (m.at < latestMovementAt) return;
        latestMovementAt = m.at;
      }
      danceMode = m.danceMode ?? "auto";
      const active = m.active ?? m.value > 0;
      if (active && (!movementActive || t - movementAt > 1.2)) {
        launchWave(t - 0.11);
        launchWave(t);
      }
      movementActive = active;
      movementAt = t;
      if (Number.isFinite(m.awake)) {
        awakeTarget = constrain(m.awake, 0, 100);
        detectorAwakeAt = t;
      }
      if (Number.isFinite(m.score) && Number.isFinite(m.threshold)) {
        movementReadout = ` (${Math.round(m.score)}% / ${m.threshold}% threshold)`;
      }
    } else if (m.type === "beat" && danceMode !== "stop" && Number.isFinite(m.at) && m.at >= Date.now() - 250) {
      // The music only sends beats from its dance arrangement. Treat a live
      // beat as activity too, so a playing dance track always has waves.
      movementActive = true;
      movementAt = t;
      pendingBeatAt = m.at;
    } else if (m.type === "awake" && typeof m.value === "number") {
      awakeTarget = constrain(m.value, 0, 100);
      detectorAwakeAt = t;
    }
  }
  try {
    const channel = new BroadcastChannel("yawn-room");
    channel.onmessage = (ev) => receive(ev.data);
  } catch (err) {
    noChannel = true;
  }

  // The local server also relays events across localhost/127.0.0.1,
  // different browser profiles and windows that cannot share the channel.
  let cursor = 0;
  async function poll() {
    let interval = 120;
    try {
      const response = await fetch(`/room-events?after=${cursor}`, { cache: "no-store" });
      if (response.ok) {
        const batch = await response.json();
        cursor = batch.cursor;
        batch.events.forEach(receive);
      } else {
        interval = 1500;
      }
    } catch {
      interval = 1500;
    }
    setTimeout(poll, interval);
  }
  poll();
}

function keyPressed() {
  // Arrow keys belong to a slider while it has focus.
  if (document.activeElement && document.activeElement.tagName === "INPUT" && (keyCode === UP_ARROW || keyCode === DOWN_ARROW)) return;
  const k = key.toLowerCase();
  if (k === "y") yawn("key");
  else if (k === "t") testView = !testView;
  else if (k === "w") preview = !preview;
  else if (k === "c") { S.palette = S.palette === "frosted" ? "lamp" : "frosted"; saveSettings(); }
  else if (k === "e") { S.moving = MOVING[(MOVING.indexOf(S.moving) + 1) % MOVING.length]; saveSettings(); }
  else if (k === "o") { S.rot = (S.rot + 1) % 4; saveSettings(); }   // rectangle shape only
  else if (k === "p") { S.shape = S.shape === "plate" ? "rect" : "plate"; saveSettings(); }
  else if (k === "m") { S.memory = !S.memory; saveSettings(); }
  else if (keyCode === UP_ARROW) awakeTarget = constrain(awakeTarget + 10, 0, 100);
  else if (keyCode === DOWN_ARROW) awakeTarget = constrain(awakeTarget - 10, 0, 100);
  else if (k === "h") toggle("help");
  else if (k === "f") fullscreen(!fullscreen());
  else if (k === "k") Calib.toggle();
  else if (k === "r" && Calib.isActive()) Calib.reset();
}

// ---------------------------------------------------------------- panel
function defaults() {
  const d = { shape: "plate", moving: "both", rot: 0, memory: false, palette: "frosted" };
  for (const [name, , , , , def] of SLIDERS) d[name] = def;
  return d;
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (saved && typeof saved === "object") for (const k of Object.keys(S)) if (typeof saved[k] === typeof S[k]) S[k] = saved[k];
  } catch (err) { /* nothing saved, or storage blocked */ }
}

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(S)); } catch (err) { /* private window: skip */ }
}

function buildSliders() {
  const box = document.getElementById("sliders");
  for (const [name, label, min, max, step, , unit] of SLIDERS) {
    const row = document.createElement("label");
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><span class="val"></span>`;
    const input = row.querySelector("input"), val = row.querySelector(".val");
    const show = () => { val.textContent = (step >= 1 ? S[name].toFixed(0) : S[name].toFixed(2)) + unit; };
    input.value = S[name];
    input.addEventListener("input", () => { S[name] = Number(input.value); show(); saveSettings(); });
    input.addEventListener("change", () => input.blur());   // give the keys back to the page
    show();
    box.appendChild(row);
    sliderInputs[name] = { input, show };
  }
  document.getElementById("defaults").addEventListener("click", (ev) => {
    const keep = { shape: S.shape, moving: S.moving, rot: S.rot, memory: S.memory, palette: S.palette };
    S = Object.assign(defaults(), keep);
    for (const name of Object.keys(sliderInputs)) { sliderInputs[name].input.value = S[name]; sliderInputs[name].show(); }
    saveSettings();
    ev.target.blur();
  });
}

function updateStatus(t) {
  if (t - statusAt < 0.5) return;  // refresh twice a second
  statusAt = t;
  const detector = noChannel ? "this browser has no BroadcastChannel" : detectorLive(t) ? "live" : "not heard yet";
  const motion = t - yawnAt < 2 ? "yawn animation"
    : danceDemo ? "waves (preview)" : danceMode === "stop" ? "dance stopped" : t - movementAt >= 1.2
    ? "waiting for detector" : movementActive ? "waves active" : "below threshold";
  const ends = { right: "right end moves", left: "left end moves", both: "both ends move" }[S.moving];
  document.getElementById("status").textContent =
    `awake ${Math.round(awake)}${detectorLive(t) ? " (detector)" : " (local)"} · hump ${Math.round(rise * 100)}% ` +
    `(servos about ${Math.trunc(servo * 1.4) + 20}°) · ${yawnCount} yawn${yawnCount === 1 ? "" : "s"}, last ${lastYawn} · detector: ${detector} · movement: ${motion}${movementReadout} · ` +
    (S.shape === "plate" ? `plate, ${ends}` : `rectangle, turned ${S.rot}/4, ${ends}`) +
    ` · ${S.palette} colors · memory ${S.memory ? "on" : "off"} · ${Math.round(frameRate())} fps` +
    (Calib.isActive() ? " · CALIBRATING" : "") + (preview ? " · WOOD PREVIEW (laptop only; press W before projecting)" : "");
}

function toggle(id) {
  document.getElementById(id).classList.toggle("hidden");
}

function sizeStage() {
  const stage = document.getElementById("stage");
  stage.style.width = width + "px";
  stage.style.height = height + "px";
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  sizeStage();
  Calib.resized();
}
