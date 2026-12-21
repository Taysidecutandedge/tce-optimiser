# TCE Cabinets for SketchUp

A SketchUp 2026 extension that builds cabinets the TCE way and exports the cutlist for the TCE optimiser.

- **Same maths as the website.** `ui/engine.js` is generated from the website cabinet builder
  (`vendor/page-cabinet-builder-v4.8.html`), so edging, rails, backs, uprights, drawer boxes, end panels and
  fillers come out exactly as on the website. `ui/place.js` only decides where each part sits in 3D.
- **Egger boards** as SketchUp materials, with the swatch images the website uses (grain runs along each part's length).
- **PWS check.** Pick a PWS range and any door or drawer front that isn't a standard PWS size is flagged.
- **Edit in place.** Click a cabinet and change it in the panel: the change goes straight onto it and the panel says "Updated ✓" (or why not).
- **Interact tool.** Doors swing open on their hinge side, flaps lift and drawers slide out (Dynamic Components onClick).
- **Walls first, like Cabinet Sense (v0.5).** *Draw walls*: click a corner, type each length (locked to the red/green
  axes), Enter, next wall; Ctrl flips which side the 100mm thickness goes. Select a wall to add windows, doors, pipe boxes
  and bulkheads. Walls are locked groups with `tce_wall` attributes.
- **Placing tool (v0.5).** New units follow the mouse; near a wall they turn so the back sits on the wall, click into wall
  ends, tight to units on the same wall, and stop the corner gap past the run on the other wall. Type a number to leave
  that gap. *Move unit* picks a placed unit up the same way.
- **Floor and dimensions (v0.6).** Closing a room adds a floor. *Dimension the room* puts plan chains on every wall
  (overall length and windows/doors behind the wall; floor units and wall units in front, with gaps) and a height chain up
  each wall (legs, carcass, worktop, wall units, ceiling) on tags *TCE plan dimensions* / *TCE heights*. Click again to redo.
- **Drawings (v0.7).** One button makes flat (parallel projection) scenes ready for LayOut: *Plan* (walls, units, plan
  dimensions), *Elevation A, B…* per wall with units (that wall and its units only; widths along the top and bottom,
  overall, heights up the side) and *Side A, B…* (carcass/door/worktop depths and heights). Walls, floor and units sit on
  tags per wall; *Walls on/off* hides all walls and the floor.
- **v0.11.1:** kicker in the front colour by default (Kicker colour: Same as fronts / Carcass board); after Change
  boards the unit form reloads so the two board boxes don't fight; an emptied board box is refused; editing a unit
  while opened inside it (e.g. clicked the kicker) steps out first instead of redrawing under the open edit.
- **v0.11:** drawers: up to 6, your own front heights top first ("139 283 283", or "139 139 *" where * takes what's
  left; they must add up to H-5 with 5mm gaps), runner length, soft close / push to open, Legrabox height and colour,
  who supplies. Paste all but size keeps each unit's own front heights.
- **v0.10.2:** new board picker for every board box: type any part of the code or name (h3131, davos, white),
  arrows + Enter or click; colour swatch per board; boards already used in the model listed first.
- **v0.10.1:** walls get their room side right even when the room is drawn clockwise and not closed (Esc after a
  U or L) or the last length is typed a little short (within 100mm closes it). Right-click a wall (or the wall panel):
  *Swap room side*, skirting on/off and coving on/off per wall. Coving is a curved hollow, off by default (size in
  Room settings). Typing in a size box only changes the preview; Enter/Tab or the new *Update unit* button applies it,
  and an empty or 0 width/height/depth is refused instead of emptying the unit.
- **v0.10:** right-click a unit or wall for a *TCE Cabinets* menu (edit, move, add left/right, fill gap, copy unit
  settings, paste boards & finish or everything but the size, swap hinge side, hide wall / show all walls). Copy, Paste
  and Swap hinge are also Extensions-menu commands, so they can have keyboard shortcuts (Window > Preferences > Shortcuts,
  filter "TCE"). Elevations number and name every unit. *Send to LayOut* saves the model and writes
  `<model> drawings.layout` next to it: an A3 landscape page per scene at 1:10/20/25/50/100 (smallest that fits) with a
  TCE title block (job, sheet, scale, date, approval line). Needs SketchUp Pro/Studio.
- **v0.9:** *Fill gap* (click a unit on a wall: equal units fill the space beside it up to the next unit or wall end)
  and *Worktops* (drawn over every run of touching base units, thickness/overhang from Room settings, tag *TCE worktops*).
- **v0.8:** skirting (120×18) and coving (100) on every wall (Room settings, 0 = none); Walls on/off hides the selected
  walls (all if none selected); Dimensions on/off; *Change boards on many units* (carcass board, front board, front style,
  handles) for the selected units or all units.
- **Project settings (v0.5)** saved in the model: default heights/depths per unit type, legs, kicker set back from the door
  face, ceiling, wall thickness, corner gap. Wall units sit at legs + tall height - wall height so their tops line up with the talls.
- **Snap together.** With a cabinet selected, *Add left* / *Add right* puts a new unit tight up against it (end panels and fillers allowed for).
- **Cutlist export.** Extensions > TCE Cabinets > Export cutlist (or the button in the panel) writes:
  - `<model> cutlist.csv` for the optimiser's *Import Spreadsheet* button (Label Description, Length, Width, Qty, Material, Thickness, Grain, L1, L2, W1, W2)
  - `<model> cutlist (cabinet job).json`, the `tce-cabinet-job` file the optimiser uses for fixings and CNC

## Install

Updating (v0.6.1+): panel header *Update…* (or Extensions > TCE Cabinets > Update from .rbz file) and pick the new
.rbz: it installs over the old one and reloads, no restart. New toolbar buttons appear after the next restart.


1. Download `dist/tce_cabinets-<version>.rbz`.
2. SketchUp: **Extensions > Extension Manager > Install Extension**, pick the `.rbz`, allow it.
3. Open the panel with the TCE toolbar button or **Extensions > TCE Cabinets > TCE Cabinets**.

## Build

```
python3 build.py          # regenerate engine.js, download swatches, write dist/*.rbz
node test/test_place.js   # 3D placement checks against the real website engine
NODE_PATH=$(npm root -g) node test/test_panel.js   # panel in Chromium with a fake SketchUp
ruby test/test_ruby_stub.rb                         # main.rb against a fake SketchUp API
ruby test/test_tools_stub.rb                        # walls, openings, floor, dimensions, placing/move snapping
```

To pick up website builder changes: drop the newer `page-cabinet-builder-vX.Y.html` into `vendor/` and rebuild.

## What it draws (v0.3)

Base (door, 2 doors, drawers, sink, corner with blanking panel and L corner post, lift-up flap), wall, tall larder,
wardrobes (hanging, double hang, half shelves, internal drawer carcass with L packers, LED listed), Gola (base drawers,
wall, tall), handleless pulls, floor-to-ceiling ends/fillers with the top filler, robot garage shelf. Toolbar: panel,
draw walls, new base / wall / tall / wardrobe, move unit, add left / right, export. Fill/runs, worktops and one-click dimensions come later.
Anything the panel can't draw yet is still in the cutlist and listed as "not drawn".
