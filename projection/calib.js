// Four-corner calibration for the projector.
//
// Why: the projector and the piece both stay still, so we do not need
// tracking (as phone AR does). We only need to know, once, where four known
// points of the piece fall in the projected image. Then we warp the whole
// page so those points land on them.
//
// How: a perspective warp of a rectangle onto any four-sided shape is a
// "homography" (a 3x3 matrix). CSS can apply one to a page element through
// transform: matrix3d(...), so the browser does the warping for free.
//
// Using it (v2, 2026-12-07): K starts. Click the four points in order, 1 to 4
// (the hint at the top says which). Arrow keys nudge the last point by 1 pixel
// (Shift: 10). A numbered handle can also be dragged. Enter (or K) finishes.
// Calibrate in full screen: the corners are saved with the window size, so a
// calibration made in full screen comes back whenever the page is full screen
// again on the same screen, and a different window size does not use it.

const Calib = (() => {
  let KEY = "yawnwall.corners";   // each page can pass its own key to init()
  let MARGIN = 0;                  // extra stage around the four corners, as a fraction (init option)
  let NAMES = ["the top-left corner", "the top-right corner", "the bottom-right corner", "the bottom-left corner"];
  let AUTO = false;                // start by itself in full screen when nothing is saved for this size
  let stage, hint, handles = [], corners = null, active = false, dragging = -1;
  let next = 0, selected = 0, placed = 0;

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
    handles.forEach((el, i) => {
      el.style.left = corners[i][0] + "px";
      el.style.top = corners[i][1] + "px";
      el.style.outline = active && i === selected ? "3px solid #ffe14d" : "none";
    });
    if (hint) {
      hint.textContent = placed < 4
        ? `Calibrating: click point ${next + 1} of 4, ${NAMES[next]}.`
        : `All 4 points set. Arrows nudge point ${selected + 1} (Shift = 10 px), or drag a number. Enter when done.`;
      if (!isFullscreen()) hint.textContent += "  Tip: press F first and calibrate in full screen.";
    }
  }

  function isFullscreen() {
    return !!document.fullscreenElement ||
      (Math.abs(innerWidth - screen.width) < 2 && Math.abs(innerHeight - screen.height) < 2);
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ corners, w: innerWidth, h: innerHeight })); } catch (err) { /* private window: skip */ }
  }

  // The saved corners, if they were made at this window size (an older save
  // without a size is accepted as it is).
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(saved) && saved.length === 4) return saved;
      if (saved && Array.isArray(saved.corners) && saved.corners.length === 4 &&
          Math.abs(saved.w - innerWidth) <= 2 && Math.abs(saved.h - innerHeight) <= 2) return saved.corners;
    } catch (err) { /* nothing saved, or storage blocked */ }
    return null;
  }

  function show(on) {
    active = on;
    handles.forEach((el) => el.classList.toggle("hidden", !on));
    hint.style.display = on ? "block" : "none";
    apply();
  }

  function start() {
    next = 0; selected = 0; placed = 0;
    show(true);
  }

  // Clicks, drags and nudges save as they happen; just looking (K, then K)
  // saves nothing, so it does not count as a calibration for this size.
  function stop() {
    show(false);
  }

  function maybeAutoStart() {
    if (AUTO && !active && isFullscreen() && !load()) start();
  }

  function init(stageEl, opts = {}) {
    stage = stageEl;
    if (opts.key) KEY = opts.key;
    if (opts.margin) MARGIN = opts.margin;
    if (opts.names) NAMES = opts.names;
    AUTO = !!opts.autoStart;
    corners = load() || windowCorners();

    for (let i = 0; i < 4; i++) {
      const el = document.createElement("div");
      el.className = "handle hidden";
      el.dataset.n = i + 1;             // 1 to 4, in the order the points are clicked
      el.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();           // a drag, not a new click-to-place
        dragging = i; selected = i;
        el.setPointerCapture(ev.pointerId);
        apply();
      });
      el.addEventListener("pointermove", (ev) => {
        if (dragging !== i) return;
        corners[i] = [ev.clientX, ev.clientY];
        apply();
      });
      el.addEventListener("pointerup", () => { dragging = -1; save(); });
      document.body.appendChild(el);
      handles.push(el);
    }

    hint = document.createElement("div");
    hint.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);display:none;" +
      "background:rgba(0,0,0,0.78);color:#fff;font:15px/1.4 system-ui,sans-serif;padding:6px 12px;" +
      "border-radius:6px;z-index:11;pointer-events:none;white-space:nowrap;";
    document.body.appendChild(hint);

    // Click-to-place: each click puts the next point (1, 2, 3, 4, then 1 again).
    // Clicks on the page's own panel (#help), buttons and sliders do not count.
    document.addEventListener("pointerdown", (ev) => {
      if (!active || ev.button !== 0) return;
      if (ev.target.closest && ev.target.closest("#help, .handle, button, input, label")) return;
      corners[next] = [ev.clientX, ev.clientY];
      selected = next;
      next = (next + 1) % 4;
      placed += 1;
      save();
      apply();
    });

    // While calibrating, arrows nudge the selected point and Enter finishes.
    // Handled here first, so the page's own arrow keys do not also react.
    document.addEventListener("keydown", (ev) => {
      if (!active) return;
      const step = ev.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
      if (d) {
        corners[selected] = [corners[selected][0] + d[0], corners[selected][1] + d[1]];
        save();
        apply();
      } else if (ev.key === "Enter") {
        stop();
      } else return;
      ev.preventDefault();
      ev.stopPropagation();
    });

    apply();
    maybeAutoStart();
  }

  function toggle() {
    if (active) stop(); else start();
    return active;
  }

  function reset() {
    corners = windowCorners();
    try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
    next = 0; selected = 0; placed = 0;
    apply();
  }

  // Called when the window changes size (for example, entering fullscreen):
  // use the calibration saved for this size, or none.
  function resized() {
    corners = load() || windowCorners();
    apply();
    maybeAutoStart();
  }

  return { init, toggle, reset, resized, apply, isActive: () => active, hasSaved: () => !!load(), _squareToQuad: squareToQuad };
})();
