# Kitchen Builder (website) — paste files

Latest: **v0.16** (Dec 2026)

| File | Where it goes on the Squarespace page |
|---|---|
| `kitchen-builder-v0.16-PAGE-HEADER-INJECTION.txt` | Page settings → Advanced → Page Header Code Injection (replace all of the old v0.15 text) |
| `kitchen-builder-v0.16-CODE-BLOCK.txt` | The Code block on the page (replace all of the old v0.15 text) |

Both files must be from the same version.

## v0.16 — more realistic views
- **3D view** is now a real 3D room you can turn and zoom (drag, pinch/scroll, double-tap to reset), built with three.js (loaded from cdn.jsdelivr.net when the 3D tab is opened). Shows the chosen board decor or paint colour, shaker or slab doors, the actual handle type and finish (bar, knob, cup, Gola, J-pull, finger notch), plinths, the worktop (colour + veining/grain), sink and tap, oven glass, dishwasher, walls, windows and a wood floor, with soft lighting and shadows. Where the board/worktop swatch photos load they are used as the texture.
- If a device can't do 3D, the old drawn 3D view is shown instead.
- **Elevation**: decor fills (woodgrain / swatch), full-overlay doors with 3 mm gaps, shaker panels with depth, real-size handles, worktop in the chosen colour, shaded plinth, shadows under wall units and worktop, steel/glass oven, window frame and sill.
- **Plan**: base units show the worktop colour, tall units the door colour, door fronts marked, soft shadows, wood floor.
- No change to the cutlist / order sent to TCE (checked: identical output).

Readable source of the new 3D + finishes code: `src/kitchen-builder-3d-and-finishes.js` (it is minified into the header file).
