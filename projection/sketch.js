// Yawn Wall, first version (2026-12-01).
//
// A wall of soft cushions that breathes. Each yawn makes the room sleepier:
// a slow inhale-exhale wave crosses the wall, the cushions puff up and slow
// down, and purple light spreads from the left. Claps push back with warm
// light from the right. That balance is the tug of war in the teammate's render.
//
// Two layers (see README.md):
//   SHAPE + LIGHT  drawn, lit cushions: the stand-in on the whiteboard until
//                  the real fabric wall exists.
//   LIGHT ONLY     just the colored light, to project onto the real fabric
//                  later. Real cushions shade themselves, so no drawn shading.

// ---------- settings ----------
const ROWS = 4;                    // rows of cushions
const COLS = 4;                    // cushions per row (staggered rows get one more)
const OVERLAP = 0.32;              // how far each row hangs over the row below (share of row height)
const GRID_U = 56, GRID_V = 32;    // mesh resolution of one cushion (across, down)
const PLEATS = 7;                  // fold lines per cushion
const DEPTH = 0.45;                // bulge height as a share of cushion height
const SAG = 0.16;                  // how far the lower edge droops in the middle (the scallop)
const LIP_TRAVEL = 0.14;           // how far the lip drops as a cushion fills (share of its height per unit of inflation)
const EDGE_GLOW = 0.4;             // light through the fabric at its edges, and the lit wall behind (share of full)
const OPACITY = 0.78;              // how much of the cushion behind a lip is hidden (1 = opaque fabric)
const SHEEN = 0.5;                 // strength of the room light on the outside of the fabric
const MIN_FILL = 0.6, MAX_FILL = 1.9; // limits on how deflated or inflated a cushion can get
const YAWN_STEP = 8;               // awake points lost per yawn (Adin's detector default)
const CLAP_STEP = 6;               // awake points gained per clap
const PURPLE = [140, 110, 255];    // sleepy light
const BRIGHTNESS = 1.0;            // overall brightness; raise or lower to taste
const SLEEPY_LEVEL = 0.5;          // brightness when fully asleep (share of awake brightness)
const WARM = [255, 190, 130];      // awake light

// ---------- state ----------
let cushionGeom;                   // one cushion mesh, built once and reused for every cushion
let skinTex;                       // how much light gets through each point of a cushion
let layout = [];                   // position and size of every cushion on the wall
let awake = 50, awakeTarget = 50;  // 0 = asleep, 100 = wide awake
let yawnTimes = [], clapTimes = []; // start times (seconds) of recent events
let yawnCount = 0;
let showShape = true;              // false = light-only layer
let lastSec = 0, lastMessage = "none yet";
let fpsShown = 0, fpsAt = 0;

function setup() {
  const stage = document.getElementById("stage");
  const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
  cnv.parent(stage);
  sizeStage();
  noStroke();

  textureMode(NORMAL);              // texture coordinates run 0 to 1
  cushionGeom = buildCushion();
  skinTex = buildSkinTexture();
  buildLayout();
  Calib.init(stage);
  listenToDetector();

  // Optional URL settings, handy for testing: ?mode=light  ?awake=30  ?yawn=3  ?help=0
  const q = new URLSearchParams(location.search);
  if (q.get("mode") === "light") setLayer(false);
  if (q.has("awake")) awake = awakeTarget = constrain(Number(q.get("awake")), 0, 100);
  for (let i = 0; i < (Number(q.get("yawn")) || 0); i++) yawn();   // ?yawn=20 tests a burst
  if (q.get("help") === "0") toggle("help");
}

function draw() {
  const t = millis() / 1000;
  const dt = Math.min(t - lastSec, 0.1);
  lastSec = t;

  // Ease the awake level toward its target, so changes glide instead of jump.
  awake += (awakeTarget - awake) * (1 - Math.exp(-dt / 1.5));
  yawnTimes = yawnTimes.filter((t0) => t - t0 < 10);
  clapTimes = clapTimes.filter((t0) => t - t0 < 4);

  background(0);
  // Orthographic camera: we look straight at the wall, with no perspective,
  // so the wall fills the canvas exactly.
  camera(0, 0, 4 * height, 0, 0, 0, 0, 1, 0);   // far back, so no cushion can come closer than the camera
  ortho(-width / 2, width / 2, -height / 2, height / 2, 0, 10 * height);

  if (showShape) drawShapeLayer(t);
  else drawLightLayer(t);

  updateBar();
  updateStatus(t);
}

// ======================================================================
// The cushion shape
// ======================================================================

// Height of one cushion at (u, v), both from 0 to 1 (u across, v down).
// Returns the bulge z (0 at the edges, about 1 at the belly) and the pleat
// value (1 inside a fold groove, 0 on a ridge).
function cushionAt(u, v) {
  u = constrain(u, 0, 1);
  v = constrain(v, 0, 1);
  const across = Math.pow(Math.sin(Math.PI * u), 0.6);              // full shoulders, tucked sides
  const down = Math.pow(Math.sin(Math.PI * Math.pow(v, 1.4)), 0.7); // tucked top, low belly, round lip
  const spread = 0.35 + 0.65 * v;                                   // folds fan out toward the bottom
  const pleat = 0.5 + 0.5 * Math.cos(2 * Math.PI * PLEATS * (u - 0.5) * spread);
  return { z: across * down * (1 - 0.015 * pleat), pleat };
}

function smoothstep(a, b, x) {
  const k = constrain((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
}

// How much light reaches each point, apart from the lamps: darker under the
// lip of the row above, in the crease between neighbors, and in the folds.
// This fakes shadows. The layout never changes, so a formula is enough.
function occlusion(u, v, pleat) {
  // Both fall all the way to zero at the edge, so where a translucent lip lies
  // over this cushion, its hidden edge fades out instead of showing as a line.
  const underLip = smoothstep(0.0, 0.4, v);
  const sideCrease = smoothstep(0.0, 0.08, Math.min(u, 1 - u));
  const fold = 1 - 0.05 * pleat;
  return underLip * sideCrease * fold;
}

// Where the point (u, v) of a cushion sits in space, unit size: x from -0.5
// to 0.5, y from -0.5 down to 0.5 + SAG, z from 0 to about 1. The lower part
// droops in the middle, so each cushion's bottom edge is an arc (a scallop).
function cushionPoint(u, v) {
  u = constrain(u, 0, 1);
  v = constrain(v, 0, 1);
  const { z, pleat } = cushionAt(u, v);
  return { x: u - 0.5, y: v - 0.5 + SAG * v * Math.sin(Math.PI * u), z, pleat };
}

// Build one cushion as a triangle mesh. Each vertex gets
//   a normal (which way the surface faces), so the lamps can shade it, and
//   a gray level (the fake shadow above).
// Every cushion on the wall reuses this mesh, stretched to its size. Breathing
// only stretches z, and p5 corrects the normals for any stretch (it uses the
// inverse transpose of the model-view matrix), so shading stays right.
function buildCushion() {
  const pts = [];
  const e = 0.25 / GRID_U;  // small step for measuring slopes
  for (let j = 0; j <= GRID_V; j++) {
    const row = [];
    for (let i = 0; i <= GRID_U; i++) {
      const u = i / GRID_U, v = j / GRID_V;
      const p = cushionPoint(u, v);
      // The surface's two tangent directions: how the point moves when u
      // changes and when v changes (central differences; one-sided at edges).
      const u0 = Math.max(u - e, 0), u1 = Math.min(u + e, 1);
      const v0 = Math.max(v - e, 0), v1 = Math.min(v + e, 1);
      const pu0 = cushionPoint(u0, v), pu1 = cushionPoint(u1, v);
      const pv0 = cushionPoint(u, v0), pv1 = cushionPoint(u, v1);
      const tu = createVector(pu1.x - pu0.x, pu1.y - pu0.y, pu1.z - pu0.z);
      const tv = createVector(pv1.x - pv0.x, pv1.y - pv0.y, pv1.z - pv0.z);
      // The normal is perpendicular to both tangents. Flip it if needed so it
      // points out of the wall (+z, toward the viewer).
      const n = p5.Vector.cross(tu, tv).normalize();
      if (n.z < 0) n.mult(-1);
      row.push({ x: p.x, y: p.y, z: p.z, u, v, n, g: 255 * occlusion(u, v, p.pleat) });
    }
    pts.push(row);
  }

  return buildGeometry(() => {
    noStroke();
    beginShape(TRIANGLES);
    const put = (p) => { fill(p.g); normal(p.n.x, p.n.y, p.n.z); vertex(p.x, p.y, p.z, p.u, p.v); };
    for (let j = 0; j < GRID_V; j++) {
      for (let i = 0; i < GRID_U; i++) {
        const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i + 1], d = pts[j + 1][i];
        put(a); put(b); put(c);
        put(a); put(c); put(d);
      }
    }
    endShape();
  });
}

// Place the cushions: ROWS rows, each hanging OVERLAP over the row below,
// every other row shifted by half a cushion (like roof shingles or fish scales).
function buildLayout() {
  layout = [];
  const rowStep = height / ROWS;
  const ch = rowStep * (1 + OVERLAP);
  const cw = width / COLS;
  for (let r = 0; r < ROWS; r++) {
    const staggered = r % 2 === 1;
    const n = staggered ? COLS + 1 : COLS;
    // The top row starts above the canvas, as if tucked under an unseen row.
    const top = -height / 2 + r * rowStep - (ch - rowStep);
    for (let i = 0; i < n; i++) {
      const cx = -width / 2 + (i + (staggered ? 0 : 0.5)) * cw;
      layout.push({ x: cx, y: top + ch / 2, w: cw * 1.02, h: ch, r, pos: (cx + width / 2) / width });
    }
  }
}

// ======================================================================
// Breathing
// ======================================================================

// One yawn as a shape over time: inhale 2.2 s, hold 0.6 s, exhale 3 s.
function yawnEnvelope(tau) {
  if (tau <= 0) return 0;
  if (tau < 2.2) return smoothstep(0, 1, tau / 2.2);
  if (tau < 2.8) return 1;
  if (tau < 5.8) return 1 - smoothstep(0, 1, (tau - 2.8) / 3);
  return 0;
}

// How puffed up one cushion is right now (1 = normal).
function inflation(c, t) {
  const sleepy = 1 - awake / 100;
  const period = 4 + 3 * sleepy;          // a calm breath; slower when the room is sleepy
  let s = 0.8 + 0.5 * sleepy;             // the sleepier the room, the puffier the wall
  // Idle breathing, as a wave rippling left to right, so the wall does not pump as one block.
  s += 0.12 * Math.sin(TWO_PI * (t / period - 0.6 * c.pos - 0.15 * c.r));
  // Yawns: each is a big slow inhale-exhale that spreads from the left (sleepy)
  // side. Overlapping yawns combine like probabilities (1 - (1-a)(1-b)...), so
  // a burst of yawns fills the wall completely but never past "full".
  let notYawning = 1;
  for (const t0 of yawnTimes) notYawning *= 1 - yawnEnvelope(t - t0 - (1.4 * c.pos + 0.2 * c.r));
  s += 0.55 * (1 - notYawning);
  // Each clap: a quick shiver that spreads from the right (awake) side.
  for (const t0 of clapTimes) {
    const tau = t - t0 - 0.5 * (1 - c.pos);
    if (tau > 0) s += 0.1 * Math.exp(-tau / 0.4) * Math.sin(TWO_PI * 5 * tau);
  }
  // Hard limits, so nothing (a stuck key, a room of yawners) can break the wall.
  return constrain(s, MIN_FILL, MAX_FILL);
}

// ======================================================================
// Light
// ======================================================================

// The two colored lamps. Their brightness ratio is the tug of war:
// a sleepier room means a stronger purple lamp and a weaker warm one.
function lampStrengths() {
  const a = awake / 100;
  return {
    purple: 0.3 + 0.9 * (1 - a),       // how hard each lamp pulls in the tug of war
    warm: 0.3 + 0.9 * a,
    // One brightness for the whole wall: full when awake, dimmer as it gets sleepier.
    level: BRIGHTNESS * (SLEEPY_LEVEL + (1 - SLEEPY_LEVEL) * a),
  };
}

function drawShapeLayer(t) {
  const L = lampStrengths();
  // Turn off the depth test and draw the bottom row first: each upper row is
  // then laid over the top of the row below, like real overlapping fabric.
  // (Seen straight on, one cushion never hides part of itself, so this is safe.)
  drawingContext.disable(drawingContext.DEPTH_TEST);

  // The wall behind the cushions, lit by the same lamps, so the gaps between
  // cushions glow softly instead of showing black.
  drawColorField(L, EDGE_GLOW * 1.15, () => 1);

  for (let r = ROWS - 1; r >= 0; r--) {
    for (const c of layout) {
      if (c.r !== r) continue;
      const s = inflation(c, t);
      // Seen straight on, depth is invisible, so inflation must also show in
      // the outline: the cushion stays pinned at its top edge and its lip
      // drops lower over the row below as it fills, and pulls in slightly at
      // the sides (the fabric is used up by the bulge).
      const h = c.h * (1 + LIP_TRAVEL * (s - 1));
      const w = c.w * (1 - 0.02 * (s - 1));
      push();
      translate(c.x, c.y - c.h / 2 + h / 2, 0);
      scale(w, h, DEPTH * c.h * s);

      // Pass 1, the main look: colored light coming THROUGH the fabric from
      // the lamps behind the wall. Bright where the fabric faces you and is
      // stretched thin, dark in folds, creases and at the tucked edges.
      // Drawn partly see-through (OPACITY), so the cushion underneath shows
      // faintly through each overlapping lip: the cue that says "translucent".
      noLights();
      texture(skinTex);
      const k = 1.0 + 0.8 * (s - MIN_FILL);   // fuller = thinner fabric = brighter
      const col = lampColorAt(c.pos, L).map((v) => Math.min(255, v * k));
      tint(col[0], col[1], col[2], 255 * OPACITY);
      model(cushionGeom);
      tint(255);   // back to neutral (noTint() would leave p5's 3D tint empty and crash the next draw)

      // Pass 2: a soft sheen from the room light on the outside, added on top.
      blendMode(ADD);
      setSheenLights(L);
      // Diffuse only. A specular highlight would be brighter, but p5 adds it on
      // top of the per-vertex edge fade, so each cushion's border would show
      // as a hard line through the translucent lip above it.
      fill(255);
      model(cushionGeom);
      blendMode(BLEND);
      pop();
    }
  }
  drawingContext.enable(drawingContext.DEPTH_TEST);
}

// Room light on the outside of the fabric: weak and neutral, only for form
// and a moving highlight. (The color comes through the fabric, in pass 1.)
function setSheenLights(L) {
  const k = SHEEN * (0.6 + 0.4 * L.level / BRIGHTNESS);
  ambientLight(0);
  directionalLight(70 * k, 68 * k, 80 * k, 0.1, 0.45, -1);
  pointLight(120 * k, 118 * k, 130 * k, 0, -0.6 * height, 0.5 * width);
}

// Mixed lamp color at a place p across the wall (0 = left edge, 1 = right),
// falling off from each side like the point lamps.
function lampColorAt(p, L) {
  // Which lamp wins at this spot: each lamp's pull, weakened with distance.
  const wp = L.purple / (1 + sq((p + 0.12) / 0.5));
  const ww = L.warm / (1 + sq((1.12 - p) / 0.5));
  const share = ww / (wp + ww);           // 0 = all purple, 1 = all warm
  // The tug of war sets only the color; brightness is the same everywhere
  // (L.level), so the middle of the wall is not starved of light or muddy.
  return [0, 1, 2].map((ch) => (PURPLE[ch] + (WARM[ch] - PURPLE[ch]) * share) * L.level);
}

// How much light gets through each point of one cushion, as a small grayscale
// image: most at the belly (fabric stretched thin, facing you), less at the
// tucked edges, under the lip above and in the folds. Made once from the shape.
function buildSkinTexture() {
  const N = 128;
  const g = createGraphics(N, N);
  g.pixelDensity(1);
  g.loadPixels();
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), v = j / (N - 1);
      const { z, pleat } = cushionAt(u, v);
      // Full light at the stretched belly; at the edges, folds and creases it
      // falls only to EDGE_GLOW, the same brightness as the lit wall behind, so
      // edges look like soft valleys (not black) and hidden edges blend away.
      const core = Math.pow(z, 1.3) * (1 - 0.25 * pleat) * occlusion(u, v, pleat);
      const through = EDGE_GLOW + (1 - EDGE_GLOW) * core;
      const k = 4 * (j * N + i);
      g.pixels[k] = g.pixels[k + 1] = g.pixels[k + 2] = 255 * through;
      g.pixels[k + 3] = 255;
    }
  }
  g.updatePixels();
  return g;
}

// A flat field of colored light across the wall: the lamp color at each
// place, times a brightness. Used for the lit wall behind the cushions and for
// the light-only layer.
function drawColorField(L, level, brightnessAt) {
  noLights();
  const N = 160;
  beginShape(TRIANGLE_STRIP);
  for (let i = 0; i <= N; i++) {
    const p = i / N;
    const k = level * brightnessAt(p);
    const col = lampColorAt(p, L).map((v) => Math.min(255, v * k));
    fill(col[0], col[1], col[2]);
    const x = -width / 2 + p * width;
    vertex(x, -height / 2, 0);
    vertex(x, height / 2, 0);
  }
  endShape();
}

// Light only: the same purple-to-warm balance as a flat field of colored
// light, brightening as the cushions underneath would breathe.
function drawLightLayer(t) {
  const L = lampStrengths();
  drawColorField(L, 1, (p) => 0.9 + 0.4 * (inflation({ pos: p, r: 1.5 }, t) - 1));
}

// ======================================================================
// Events: keys and the yawn detector
// ======================================================================

function yawn() {
  yawnTimes.push(millis() / 1000);
  awakeTarget = Math.max(0, awakeTarget - YAWN_STEP);
  yawnCount += 1;
}

function clap() {
  clapTimes.push(millis() / 1000);
  awakeTarget = Math.min(100, awakeTarget + CLAP_STEP);
}

// The detector page sends messages on a BroadcastChannel. Both pages must be
// open in the same browser and served from the same address (see README.md).
function listenToDetector() {
  try {
    const channel = new BroadcastChannel("yawn-room");
    channel.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.type === "yawn") yawn();
      else if (m.type === "clap") clap();
      else if (m.type === "awake" && typeof m.value === "number") awakeTarget = constrain(m.value, 0, 100);
      // The awake level arrives every frame; keep the readout for yawns and claps.
      if (m.type !== "awake") lastMessage = `${m.type} at ${new Date().toLocaleTimeString()}`;
    };
  } catch (err) {
    lastMessage = "this browser has no BroadcastChannel";
  }
}

function setLayer(shape) {
  showShape = shape;
  // The bar belongs to the whiteboard stand-in; hide it when lighting real fabric.
  document.getElementById("bar").classList.toggle("hidden", !shape);
}

function toggle(id) {
  document.getElementById(id).classList.toggle("hidden");
}

function keyPressed() {
  const k = key.toLowerCase();
  if (k === "y") yawn();
  else if (k === "c") clap();
  else if (k === "l") setLayer(!showShape);
  else if (k === "b") toggle("bar");
  else if (k === "h") toggle("help");
  else if (k === "f") fullscreen(!fullscreen());
  else if (k === "k") Calib.toggle();
  else if (k === "r" && Calib.isActive()) Calib.reset();
}

// ======================================================================
// Readouts
// ======================================================================

function updateBar() {
  document.getElementById("marker").style.left = `${awake}%`;
  document.getElementById("count").textContent = `${yawnCount} yawn${yawnCount === 1 ? "" : "s"}`;
}

function updateStatus(t) {
  if (t - fpsAt < 0.5) return;  // refresh twice a second
  fpsAt = t;
  fpsShown = Math.round(frameRate());
  document.getElementById("status").textContent =
    `${showShape ? "shape + light" : "light only"} · awake ${Math.round(awake)} · ` +
    `${fpsShown} fps · detector: ${lastMessage}` + (Calib.isActive() ? " · CALIBRATING" : "");
}

function sizeStage() {
  const stage = document.getElementById("stage");
  stage.style.width = width + "px";
  stage.style.height = height + "px";
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  sizeStage();
  buildLayout();
  Calib.resized();
}
