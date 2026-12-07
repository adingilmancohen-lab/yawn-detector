# Yawn Wall: projection layer (v1, 2026-12-01)

A p5.js page that shows a wall of breathing cushions, after the teammate's
render. Each yawn sends a slow inhale-exhale wave across the wall, puffs the
cushions up and turns the light more purple. Claps push back with warm light.
It was the projector part of an earlier concept (the fabric wall). The current
piece uses the overlay (`../overlay/`), which loads two files from this folder:
`calib.js` (the four-corner warp) and `libs/p5.min.js`.

## Run it

The page must be served, not opened by double-clicking (the detector's camera
needs it, and both pages must share one address to talk to each other).

```
cd yawn-detector      # the team repo
python3 -m http.server 8000
```

Then open `http://localhost:8000/projection/` in Chrome. Plug the projector in
with the HDMI cable, drag the window onto the projector's screen, press **F**,
then **K** and click the board's four corners in order (top-left, top-right,
bottom-right, bottom-left), arrows to nudge, **Enter** when done.

If the Mac asks what to show on the projector, choose **Extended Display**, not
Entire Screen. Mirroring puts the laptop screen on the wall (camera view, help
box, notifications), and a fullscreen wall would cover the detector window,
which Chrome can then pause.

## Keys

| key | does |
|---|---|
| Y | fake a yawn |
| C | fake a clap |
| L | switch layer: shape + light, or light only |
| B | show or hide the tug-of-war bar |
| K | calibrate: drag the 4 pink corners onto the whiteboard's corners. Saved in the browser |
| R | (while calibrating) reset the corners |
| F | fullscreen |
| H | hide the help box |

The help box also shows the frame rate and the last message from the detector.

## The two layers

- **Shape + light**: drawn, lit cushions. Use it on the whiteboard while the
  real fabric wall does not exist.
- **Light only**: just the purple-to-warm light, pulsing with the breathing.
  Use it when projecting onto the real fabric. The real cushions shade
  themselves, so drawn shading on top would fight them.

## Connect Adin's detector

The detector (the repo's main page, `../index.html`) talks on the browser
channel `yawn-room`: `recordYawn()` (which every counted yawn passes through,
open mouth or hand over mouth) sends `{ type: "yawn" }`, and `applyAwake()`
sends the awake level, `{ type: "awake", value }`, on each change and once a
second. The same messages drive the overlay (`../overlay/`).

1. Serve the repo folder (see Run it above).
2. In Chrome, open `localhost:8000/` and allow the camera.
3. Open `localhost:8000/projection/` in a **separate window**, not a tab.
4. Keep both windows visible (detector on the laptop screen, wall on the
   projector). Chrome pauses pages in background tabs, and a paused detector
   detects nothing.
5. Yawn. The wall's help box shows "detector: yawn at <time>".

Order matters: place both windows first, and press **F** on the wall last.
While the wall is full screen, a new Chrome window opened on the projector and
could not be moved to the laptop (Xin's MacBook, 2026-12-03). If that happens,
press Esc on the wall, move the detector window to the laptop, then press F.

The wall also accepts `{ type: "clap" }` and `{ type: "awake", value: 0-100 }`.
The detector loads its face models from the internet, so it needs WiFi.

## Tuning

All settings are constants at the top of `sketch.js`: rows and columns, overlap,
droop of the scallop (`SAG`), bulge depth, number of folds, awake points per
yawn and per clap, and the two light colors.

## How the shading works (short)

One cushion mesh is built once with a normal per vertex (which way the surface
faces), then reused for every cushion, stretched to size. Breathing only
stretches its depth; p5 corrects the normals for any stretch, so the lamps stay
right. Shadows under the lips and in the creases are faked with a gray level
per vertex, since the layout never changes. No light baking: the cushions move.

Inflation shows straight on (where depth itself is invisible) because each
cushion stays pinned at its top edge and its lip drops lower over the row below
as it fills (`LIP_TRAVEL`). Inflation is capped (`MIN_FILL`, `MAX_FILL`), and
overlapping yawns combine like probabilities, so a burst of yawns fills the
wall but cannot break it.

**Translucent fabric (v3).** p5 has no translucent material, so it is faked in
two passes per cushion:
1. Colored light coming through the fabric from lamps behind the wall: bright
   where the fabric is stretched thin and faces you, dark in folds, creases and
   at the edges. Drawn partly see-through (`OPACITY`), so the cushion behind
   each lip shows faintly through it. Fuller cushions glow brighter.
2. A soft sheen from the room light on the outside, added on top (`SHEEN`).
   Diffuse only: p5 adds a specular highlight on top of the edge fade, so it
   showed each cushion's border as a hard line through the lip above.

**No black (v4).** A softly lit wall sits behind the cushions, in the lamp
color, and the fabric's edges fade only down to that same brightness
(`EDGE_GLOW`), not to black. So the gaps read as soft colored valleys, and
hidden edges blend away. Lower `EDGE_GLOW` for more contrast.

**Brightness (v5).** The tug of war sets only the color at each spot (which
lamp wins there); one brightness level covers the whole wall, full when awake
and down to `SLEEPY_LEVEL` (half) when fully asleep. `BRIGHTNESS` scales it all.
Before this, each lamp faded with distance, so the middle of the wall was dim
and muddy.

## Known limits

- 60 fps on Xin's MacBook (2026-12-01, v2).
- No true shadows (fake creases only).
- No sound; clapping is a key only (no microphone yet).
- Keys tested live by Xin (v1, v2). The translucent version (v3) is checked by
  headless Chrome screenshots only; calibration dragging and the detector link
  are not yet tested live.
- It is a picture: from any seat it reads as glowing cushions, but it does not
  make the whiteboard itself bumpy. Real depth needs real shapes under the
  light-only layer.
