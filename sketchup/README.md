# TCE Cabinets for SketchUp

A SketchUp 2026 extension that builds cabinets the TCE way and exports the cutlist for the TCE optimiser.

- **Same maths as the website.** `ui/engine.js` is generated from the website cabinet builder
  (`vendor/page-cabinet-builder-v4.8.html`), so edging, rails, backs, uprights, drawer boxes, end panels and
  fillers come out exactly as on the website. `ui/place.js` only decides where each part sits in 3D.
- **Egger boards** as SketchUp materials, with the swatch images the website uses (grain runs along each part's length).
- **PWS check.** Pick a PWS range and any door or drawer front that isn't a standard PWS size is flagged.
- **Edit in place.** Click a cabinet and change it in the panel: the change goes straight onto it and the panel says "Updated ✓" (or why not).
- **Interact tool.** Doors swing open on their hinge side, flaps lift and drawers slide out (Dynamic Components onClick).
- **Snap together.** With a cabinet selected, *Add left* / *Add right* puts a new unit tight up against it (end panels and fillers allowed for).
- **Cutlist export.** Extensions > TCE Cabinets > Export cutlist (or the button in the panel) writes:
  - `<model> cutlist.csv` for the optimiser's *Import Spreadsheet* button (Label Description, Length, Width, Qty, Material, Thickness, Grain, L1, L2, W1, W2)
  - `<model> cutlist (cabinet job).json`, the `tce-cabinet-job` file the optimiser uses for fixings and CNC

## Install

1. Download `dist/tce_cabinets-<version>.rbz`.
2. SketchUp: **Extensions > Extension Manager > Install Extension**, pick the `.rbz`, allow it.
3. Open the panel with the TCE toolbar button or **Extensions > TCE Cabinets > TCE Cabinets**.

## Build

```
python3 build.py          # regenerate engine.js, download swatches, write dist/*.rbz
node test/test_place.js   # 3D placement checks against the real website engine
NODE_PATH=$(npm root -g) node test/test_panel.js   # panel in Chromium with a fake SketchUp
ruby test/test_ruby_stub.rb                         # main.rb against a fake SketchUp API
```

To pick up website builder changes: drop the newer `page-cabinet-builder-vX.Y.html` into `vendor/` and rebuild.

## What it draws (v0.3)

Base (door, 2 doors, drawers, sink, corner with blanking panel and L corner post, lift-up flap), wall, tall larder,
wardrobes (hanging, double hang, half shelves, internal drawer carcass with L packers, LED listed), Gola (base drawers,
wall, tall), handleless pulls, floor-to-ceiling ends/fillers with the top filler, robot garage shelf. Toolbar: panel,
new base / wall / tall / wardrobe, add left / right, export. Rooms and one-click dimensions come later.
Anything the panel can't draw yet is still in the cutlist and listed as "not drawn".
