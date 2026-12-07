# Yawn Overlay: light for the wooden breathing piece (v1.7, 2026-12-07)

Soft light projected onto the team's piece: 14 plywood strips that two servos
bulge as the room gets sleepier and flatten as people move (Adin's
`arduino_room.ino`, 2026-12-07: awake 100 = flat, awake 0 = fully bulged; each
yawn lowers the awake level by 11). The overlay is light only; the real strips
do the shape.

- **Base light, two palettes (key C):**
  - **Frosted (default, v1.4):** one wide, slowly flowing gradient, like light
    through frosted glass (after a reference photo Xin chose): amber and peach
    at the left and bottom, coral and rose in the middle, lilac and pale aqua
    at the upper right; richest and brightest in the middle, milky toward the
    edges. The awake level still drives it: a sleepy room shows only the warm
    end, dimmer (embers); an awake room the whole range, paler.
  - **Lamp (v1.3):** drifting clouds in two tones of the detector's lamp color
    (deep red asleep, orange halfway, warm white awake; the same color stops
    as Adin's lamp) and a rosy companion tone.
  Either way: strongest on the strips, fainter on the frame and board around
  them, fading out with no edge.
- **Glow:** the sleepier the room, the higher the hump and the more light
  gathers along its crest.
- **Inhale:** each time the hump grows (a yawn), one soft band runs from the
  moving end(s) to the crest, as if air were drawn in, fading as it arrives.
- **Exhale:** while movement releases the hump, rings of light keep leaving
  the crest, about one every 2 s, and spread past the strip ends onto the
  frame, fading out. The release is slow on purpose (detector tuning,
  2026-12-07: at most 2.4 awake points a second, so a full release takes about
  40 s of movement); the rings are tuned to that pace.
- **Memory (M, off at first):** each yawn leaves one strip faintly lit. On the
  next yawn the breath glow goes mostly to the kept strips, so the room's past
  yawns light up together. Strips fade over a few minutes.

Why only soft light: the hump rises toward the projector, so the image lands a
little off on the raised part. A glow hides that; a sharp line would slide off.

## Translucent, with no black (v1.3)

A projector can only **add** light. Black on the page means "no light here":
the board simply looks like itself under the room light, so black is already
the most transparent a projector can be. Colored light on the wood is always
see-through, because the wood's own grain and color reflect it. The page only
looks opaque on the laptop, where there is no wood under it.

What v1.3 does so nothing dark shows on the board:
- The page reaches 30% beyond the four calibration corners on every side
  (`MARGIN`), and the light fades smoothly to nothing before the page edge. No
  hard edge or black corner sits anywhere near the piece.
- The strips get the most light (**Tint on wood**); the frame and board around
  them get a fainter glow (**Light around**), joined by a soft 1 cm edge.
- **W** shows a wood preview on the laptop: a drawn plywood plate under the
  light in a dim room, to judge strength and color before projecting. Press W
  again before projecting (the status line warns while it is on).

About the frosted colors on wood: the photo is light glowing through white
frosted glass. Here the light lands on tan plywood, which reflects mostly red
and yellow, so the cool end (lilac, aqua) comes out muted, closer to dusty rose
and gray, on the strips. It reads truly on the whiteboard around the plate.
The warm end (amber, coral, rose) carries the gradient on the wood. The colors
are the `PALETTE` list near the top of `sketch.js` (0-255 each), easy to change.

If a faint gray rectangle still shows over the whole projected area, that is
the projector's own black: cheap projectors leak some light even for black.
Lower the projector's brightness (eco mode), or light the room a little so the
leak disappears into it.

## The plate shape (default; P switches to a plain rectangle)

Measured from the laser-cut file `bending_plate.ai` (30 x 18 inch artboard):

- 14 strips, each 2.69 cm wide (37.7 cm across all of them), in a stepped oval.
- Strip lengths from the outside in: 23.6, 42.0, 49.2, 53.2, 56.4, 58.8 and
  60.4 cm, then the same in reverse. Every strip is centered on one line.
- Eight 2 cm squares (holes for the axles): four near the plate's corners and
  four along the long edges. **Calibration uses the inner corners of the four
  corner squares** (the corner nearest the plate's middle), 61.6 x 37.7 cm
  apart. They line up with the top edge of the first strip and the bottom edge
  of the last one. Exact values from the file's vector paths.
- The sheet is 68.4 x 45.4 cm.

If the corner squares are hidden on the built piece, calibrate on the sheet's
outer corners instead: in `sketch.js` change `PLATE.cal` to
`[221, 4, 2160, 1292]`.

The plate is symmetric, so the file does not say which end moves or where the
hump forms. Set those on the real piece: **E** cycles right end / left end /
both ends (default both, since the teammate actuated the second side on
2026-12-06), and the **Crest position** slider moves the crest (a fraction along
each strip; default 0.5, the middle, as in the motor video).

## Where the hump height comes from

From the awake level, the same number the detector sends the Arduino. The
overlay recomputes what the servos do: the Arduino glides 5% of the way to each
new level every loop (about every 20 ms), a lag of about 0.45 s, and maps awake
100 to 160 degrees (flat) and awake 0 to 20 degrees (bulged). The status line
shows the hump height and the servo angle it expects.

The overlay never talks to the Arduino: the detector holds its USB port (only
one program can). Under
heavy load the real servos can trail or stop short of the angle; the overlay
cannot see that, so if the light leads the strips, raise **Servo lag**.

Without the detector, the overlay keeps its own awake level: fake yawns (Y)
lower it by 11, Up/Down change it by 10.

## Run it

Serve the team repo's folder (`python3 -m http.server 8000`), then in Chrome:

1. `localhost:8000/`: the detector (Adin's page). Start the camera; press
   **Connect light & bubbles** for the Arduino. Keep it in front on the laptop
   screen.
2. `localhost:8000/overlay/` in a **new window**. Drag it onto the projector.
3. Press **F** (full screen) on the overlay. The first time on a laptop and
   screen, calibration starts by itself (otherwise press **K**). The hint at
   the top says which point to click next:
   - 1: the inner corner of one corner square (the corner nearest the plate's middle),
   - 2: the inner corner of the next corner square **along** the strips,
   - 3 and 4: the next ones, going around.
   Arrow keys nudge the last point by a pixel (Shift: 10); a numbered handle
   can also be dragged. Check the test pattern: pink rings on the inner
   corners, white outlines on the strip edges. Press **Enter** when done.
4. Click back on the detector. Open it before pressing F: while a page is full
   screen, new Chrome windows open on the projector and get stuck there.

Calibrate in full screen and with the strips flat (at rest). The calibration is
saved with the window size, so it comes back whenever the overlay is full
screen on that screen again; in a window of another size it is not used.

## Keys

| key | does |
|---|---|
| Y | fake a yawn |
| Up / Down | awake level (only when the detector is not running) |
| W | wood preview on the laptop (never project it) |
| C | colors: frosted gradient or lamp |
| T | test pattern: red = moving end (both red when both move), green = fixed end, yellow = crest, white = strip outlines, blue = corner squares, pink rings = calibration points |
| E | which end moves: right, left or both |
| O | turn a quarter (rectangle shape only) |
| P | plate shape or plain rectangle |
| M | memory on or off |
| K | calibrate: click the 4 inner corners (arrows nudge, Enter done); R resets |
| F | fullscreen |
| H | hide the panel |

## Matching the piece (do this at assembly)

With T on:

1. **E** until the red end(s) are the end(s) that move (default both: one servo
   at each end).
2. **Crest position** onto the top of the hump (the yellow line).

Then yawn once and watch: if the light runs ahead of the strips, raise **Servo
lag**; if it trails, lower it.

Then judge the light on the real wood: **Overall** scales everything, **Tint on
wood** and **Light around** set the resting light on and around the strips,
**Color drift** sets how much the colors flow (frosted) or how much the rosy tone
mixes in (lamp; 0 = mood color only), **Frost (milky)** how pale the edges get,
**Veins** adds faint wandering shadow lines like the branches in the photo
(off at first). Any slider can also be set in the address for a quick try, not
saved: `?frost=0.6&veins=0.4`.

Settings and corners are saved in this browser. **Reset sliders** restores the
defaults (servo lag 0.45 s, crest 0.5, glow 0.8, tint 0.35,
around 0.25, drift 0.6, frost 0.4, veins 0, overall 1).
**Strips (rect)** only matters in rectangle mode.

## Detector messages

From the detector (the repo's main page, `../index.html`) on channel `yawn-room`: `{ type: "yawn" }` per counted
yawn, and `{ type: "awake", value: 0-100 }` whenever the level changes and once a
second. Without the detector, fake yawns lower the awake level here by 11.
Clapping is dropped from the concept (team, 2026-12-06); the detector's room
movement is what raises the awake level.

## Known limits

- Checked only in headless Chrome: the test pattern against the laser file
  (outlines match to about a pixel), colors against the lamp, a full yawn
  (rise, hold, fall), memory, a fake detector page sending yawn and awake
  messages, and (v1.5) the hump following the awake level: two fake yawns
  step it up by 0.11 each with one inhale band each, and a wake-up of 32
  points flattens it with an exhale ring. Not yet on the projector, the real
  piece, or with the real Arduino.
- Purple was dropped for the lamp's warm colors, partly because tan wood dulls
  blue and purple light. Check the colors on the real wood.
- When the strips arch, their moving ends slide inward, so a little light lands
  on the base where the ends were. It is soft and dim.
- The detector needs WiFi (it loads its face models from the internet).
