// Four-corner calibration for the projector.
//
// Why: the projector and the whiteboard both stay still, so we do not need
// tracking (as phone AR does). We only need to know, once, where the four
// corners of the board fall in the projected image. Then we warp the whole
// page so its corners land on the board's corners.
//
// How: a perspective warp of a rectangle onto any four-sided shape is a
// "homography" (a 3x3 matrix). CSS can apply one to a page element through
// transform: matrix3d(...), so the browser does the warping for free.

const Calib = (() => {
  let KEY = "yawnwall.corners";   // each page can pass its own key to init()
  let MARGIN = 0;                  // extra stage around the four corners, as a fraction (init option)
  let stage, handles = [], corners = null, active = false, dragging = -1;

  // Default corners: the window's own corners (no warp), or, with a margin,
  // set in so that the margin around them just fills the window.
  // Order: top-left, top-right, bottom-right, bottom-left.
  function windowCorners() {
    const w = innerWidth, h = innerHeight, f = MARGIN / (1 + 2 * MARGIN);
    return [[f * w, f * h], [(1 - f) * w, f * h], [(1 - f) * w, (1 - f) * h], [f * w, (1 - f) * h]];
  }

  // With a margin, the handles still mark the four corners, but the page is
  // warped onto a bigger four-sided shape around them: the same perspective,
  // carried MARGIN further out on every side.
  function withMargin(q) {
    if (!MARGIN) return q;
    const m = squareToQuad(q), out = [];
    for (const [u, v] of [[-MARGIN, -MARGIN], [1 + MARGIN, -MARGIN], [1 + MARGIN, 1 + MARGIN], [-MARGIN, 1 + MARGIN]]) {
      const w = m.g * u + m.h * v + 1;
      if (w < 0.05) return q;          // too steep a perspective to extend; fall back to no margin
      out.push([(m.a * u + m.b * v + m.c) / w, (m.d * u + m.e * v + m.f) / w]);
    }
    return out;
  }

  // Homography from the unit square to the four corners (Heckbert 1989,
  // "Fundamentals of Texture Mapping and Image Warping", section 2.2.3).
  // Returns a, b, c, d, e, f, g, h such that a point (u, v) in the unit square goes to
  //   x = (a u + b v + c) / (g u + h v + 1),  y = (d u + e v + f) / (g u + h v + 1).
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    let g = 0, h = 0;
    if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {     // not a parallelogram
      const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
      const det = dx1 * dy2 - dx2 * dy1;
      g = (sx * dy2 - dx2 * sy) / det;
      h = (dx1 * sy - sx * dy1) / det;
    }
    return {
      a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0,
      d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h,
    };
  }

  // The element is W x H pixels. First scale it to the unit square, then apply
  // the homography. CSS matrix3d is a 4x4 matrix listed column by column.
  function cssMatrix(W, H, q) {
    const m = squareToQuad(q);
    const A = m.a / W, B = m.b / H, D = m.d / W, E = m.e / H, G = m.g / W, Hh = m.h / H;
    return `matrix3d(${A},${D},0,${G}, ${B},${E},0,${Hh}, 0,0,1,0, ${m.c},${m.f},0,1)`;
  }

  function apply() {
    stage.style.transform = cssMatrix(stage.offsetWidth, stage.offsetHeight, withMargin(corners));
    handles.forEach((el, i) => { el.style.left = corners[i][0] + "px"; el.style.top = corners[i][1] + "px"; });
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(corners)); } catch (err) { /* private window: skip */ }
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(saved) && saved.length === 4) return saved;
    } catch (err) { /* nothing saved, or storage blocked */ }
    return null;
  }

  function init(stageEl, opts = {}) {
    stage = stageEl;
    if (opts.key) KEY = opts.key;
    if (opts.margin) MARGIN = opts.margin;
    corners = load() || windowCorners();
    for (let i = 0; i < 4; i++) {
      const el = document.createElement("div");
      el.className = "handle hidden";
      el.dataset.n = i + 1;             // 1 to 4: top-left, top-right, bottom-right, bottom-left
      el.addEventListener("pointerdown", (ev) => { dragging = i; el.setPointerCapture(ev.pointerId); });
      el.addEventListener("pointermove", (ev) => {
        if (dragging !== i) return;
        corners[i] = [ev.clientX, ev.clientY];
        apply();
      });
      el.addEventListener("pointerup", () => { dragging = -1; save(); });
      document.body.appendChild(el);
      handles.push(el);
    }
    apply();
  }

  function toggle() {
    active = !active;
    handles.forEach((el) => el.classList.toggle("hidden", !active));
    return active;
  }

  function reset() {
    corners = windowCorners();
    try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
    apply();
  }

  // Called when the window changes size (for example, entering fullscreen).
  // Uncalibrated corners follow the window; calibrated ones stay put.
  function resized() {
    if (!load()) corners = windowCorners();
    apply();
  }

  return { init, toggle, reset, resized, apply, isActive: () => active, _squareToQuad: squareToQuad };
})();
